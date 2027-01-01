import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { getNativeAdminFirestore, isAdminInitialized } from '@/lib/firebase-admin';
import { getRequestUser, getBusinessMembership } from '@/lib/api-auth';
import { canBanRemovedStaff, isInactiveStatus } from '@/lib/staff-membership';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/staff/remove  { businessId, staffId?, userId?, email? }
 *
 * Server-side staff removal (audit critical #5). The old client-side
 * removal only set staff.status='removed' and tried (and failed, RLS)
 * to clear the other user's row, so removed staff kept full access.
 *
 * Only the business owner (DB: businesses.owner_id / owner profile /
 * platform admin) may remove staff, and only someone who actually
 * belongs to that business (staff row or users.business_id) can be
 * removed — this endpoint cannot be used to ban arbitrary accounts.
 *
 * Revocation, in order:
 *   1. staff rows for the business -> status 'removed', active=false,
 *      permissions cleared.
 *   2. staff_permissions rows for (business, user) deleted.
 *   3. users.business_id cleared and role reset (only if the profile
 *      still points at this business; a profile pointing elsewhere is
 *      left alone).
 *   4. Auth user_metadata/app_metadata business claims stripped
 *      (businessId, staffId, role, firebase_uid).
 *   5. Sessions revoked (admin signOut, best effort) and the auth user
 *      banned ONLY if it is a pure staff account: never ban someone
 *      who owns a business, is a platform admin, or is still active
 *      staff of another business (see canBanRemovedStaff). Re-hiring
 *      via /api/staff/create unbans. Even without a ban, DB membership
 *      checks deny access immediately; a ban additionally stops
 *      sign-in/token refresh for accounts with no other business.
 *   6. Firestore staff/user docs marked removed (dual-write mirror,
 *      best effort) so legacy Firestore readers agree.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CLAIM_KEYS = [
  'businessId',
  'business_id',
  'staffId',
  'staff_id',
  'role',
  'firebase_uid',
  'permissions',
];

function stripClaims(
  meta: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(meta || {}) };
  // Explicit nulls delete the keys server-side even if the admin API
  // merges metadata instead of replacing it.
  for (const k of CLAIM_KEYS) out[k] = null;
  return out;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const businessId = String(body.businessId || '').trim();
    const staffId = String(body.staffId || '').trim();
    const suppliedUserId = String(body.userId || '').trim();
    const email = String(body.email || '').trim().toLowerCase();

    if (!businessId || (!staffId && !suppliedUserId && !email)) {
      return NextResponse.json(
        { error: 'businessId and one of staffId/userId/email are required' },
        { status: 400 }
      );
    }

    const caller = await getRequestUser(request);
    if (!caller) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }
    const callerMembership = await getBusinessMembership(caller.id, businessId);
    if (!callerMembership.allowed || callerMembership.role !== 'owner') {
      return NextResponse.json(
        { error: 'Only the business owner can remove staff' },
        { status: 403 }
      );
    }

    const supabase = getSupabaseAdmin();
    const warnings: string[] = [];

    // ── Resolve the target from DB rows for THIS business ────────────
    const { data: bizStaff } = await supabase
      .from('staff')
      .select('id, user_id, email, status, role, name')
      .eq('business_id', businessId)
      .limit(500);
    const matchedRows = (bizStaff || []).filter((r: any) => {
      const ids = [r.id, r.user_id].filter(Boolean).map(String);
      return (
        (staffId && ids.includes(staffId)) ||
        (suppliedUserId && ids.includes(suppliedUserId)) ||
        (email && String(r.email || '').toLowerCase() === email)
      );
    });

    let targetUserId: string | null = null;
    for (const r of matchedRows as any[]) {
      if (r.user_id && UUID_RE.test(String(r.user_id))) {
        targetUserId = String(r.user_id);
        break;
      }
      if (r.id && UUID_RE.test(String(r.id))) {
        targetUserId = String(r.id);
        break;
      }
    }
    if (!targetUserId && suppliedUserId && UUID_RE.test(suppliedUserId)) {
      targetUserId = suppliedUserId;
    }
    if (!targetUserId && email) {
      const { data: byEmail } = await supabase
        .from('users')
        .select('id, business_id')
        .eq('email', email)
        .maybeSingle();
      if (byEmail?.id) targetUserId = String(byEmail.id);
    }

    // Evidence the target belongs to this business is required.
    let targetProfile: any = null;
    if (targetUserId) {
      const { data } = await supabase
        .from('users')
        .select('id, business_id, role, status, email')
        .eq('id', targetUserId)
        .maybeSingle();
      targetProfile = data;
    }
    const profilePointsHere =
      targetProfile &&
      String(targetProfile.business_id || '') === businessId;
    if (!matchedRows.length && !profilePointsHere) {
      return NextResponse.json(
        { error: 'Staff member not found for this business' },
        { status: 404 }
      );
    }

    if (targetUserId && targetUserId === caller.id) {
      return NextResponse.json(
        { error: 'You cannot remove yourself' },
        { status: 400 }
      );
    }

    // Never remove/demote the business owner or a platform admin here.
    const { data: business } = await supabase
      .from('businesses')
      .select('id, owner_id')
      .eq('id', businessId)
      .maybeSingle();
    const targetRole = String(targetProfile?.role || '').toLowerCase();
    if (
      targetUserId &&
      (String((business as any)?.owner_id || '') === targetUserId ||
        businessId === targetUserId ||
        ['admin', 'superadmin'].includes(targetRole))
    ) {
      return NextResponse.json(
        { error: 'The business owner/admin cannot be removed as staff' },
        { status: 403 }
      );
    }

    const now = new Date().toISOString();
    let coreFailures = 0;

    // ── 1) Staff rows -> removed ─────────────────────────────────────
    const matchedIds = matchedRows.map((r: any) => String(r.id));
    {
      const patch = {
        status: 'removed',
        active: false,
        permissions: {},
        updated_at: now,
      };
      const updates: any[] = [];
      if (targetUserId && UUID_RE.test(targetUserId)) {
        updates.push(
          supabase
            .from('staff')
            .update(patch)
            .eq('business_id', businessId)
            .eq('user_id', targetUserId)
        );
      }
      if (matchedIds.length) {
        updates.push(
          supabase
            .from('staff')
            .update(patch)
            .eq('business_id', businessId)
            .in('id', matchedIds)
        );
      }
      for (const u of updates) {
        const { error } = await u;
        if (error) {
          coreFailures += 1;
          warnings.push(`staff update: ${error.message}`);
        }
      }
    }

    // ── 2) staff_permissions rows deleted ────────────────────────────
    if (targetUserId) {
      const { error } = await supabase
        .from('staff_permissions')
        .delete()
        .eq('business_id', businessId)
        .eq('user_id', targetUserId);
      if (error) warnings.push(`staff_permissions delete: ${error.message}`);
    }

    // ── 3) Clear users.business_id / role / permissions ──────────────
    if (targetUserId && profilePointsHere) {
      const patch: Record<string, unknown> = {
        business_id: null,
        role: 'user',
        updated_at: now,
      };
      let { error } = await supabase
        .from('users')
        .update({ ...patch, permissions: {} })
        .eq('id', targetUserId)
        .eq('business_id', businessId);
      if (error) {
        // public.users may have no permissions column (schema drift).
        const retry = await supabase
          .from('users')
          .update(patch)
          .eq('id', targetUserId)
          .eq('business_id', businessId);
        error = retry.error;
      }
      if (error) {
        coreFailures += 1;
        warnings.push(`users update: ${error.message}`);
      }
    }

    if (coreFailures >= 2) {
      return NextResponse.json(
        { error: 'Failed to revoke staff access', warnings },
        { status: 500 }
      );
    }

    // ── 4/5) Auth claims, session revocation, conditional ban ────────
    let banned = false;
    if (targetUserId) {
      try {
        const { data: authData } =
          await supabase.auth.admin.getUserById(targetUserId);
        const authUser: any = authData?.user;

        const [{ data: ownedBiz }, { data: staffElsewhere }] =
          await Promise.all([
            supabase
              .from('businesses')
              .select('id')
              .or(`owner_id.eq.${targetUserId},id.eq.${targetUserId}`)
              .limit(5),
            supabase
              .from('staff')
              .select('business_id, status, active')
              .eq('user_id', targetUserId)
              .neq('business_id', businessId)
              .limit(50),
          ]);
        const activeStaffBusinessIds = (staffElsewhere || [])
          .filter(
            (r: any) => !isInactiveStatus(r.status) && r.active !== false
          )
          .map((r: any) => String(r.business_id));

        banned = canBanRemovedStaff({
          userId: targetUserId,
          profileRole: targetProfile?.role,
          ownsBusinessIds: (ownedBiz || []).map((b: any) => String(b.id)),
          activeStaffBusinessIds,
          removedFromBusinessId: businessId,
        });

        const { error: metaErr } = await supabase.auth.admin.updateUserById(
          targetUserId,
          {
            user_metadata: stripClaims(authUser?.user_metadata),
            app_metadata: stripClaims(authUser?.app_metadata),
            ...(banned ? { ban_duration: '876000h' } : {}),
          } as any
        );
        if (metaErr) {
          warnings.push(`auth metadata/ban: ${metaErr.message}`);
          banned = false;
        }
      } catch (e: any) {
        warnings.push(`auth cleanup: ${e?.message || 'failed'}`);
        banned = false;
      }

      // Revoke refresh tokens/sessions where the admin API supports it.
      try {
        const adminAuth: any = supabase.auth.admin as any;
        if (typeof adminAuth.signOut === 'function') {
          await adminAuth.signOut(targetUserId, 'global');
        }
      } catch (e: any) {
        warnings.push(`session revoke: ${e?.message || 'failed'}`);
      }
    }

    // ── 6) Firestore mirror (best effort) ────────────────────────────
    try {
      const docIds = Array.from(
        new Set([targetUserId, staffId, ...matchedIds].filter(Boolean))
      ) as string[];
      // Native Firestore only: getAdminDb() is a Supabase-backed facade
      // and writing through it could undo the Postgres revocation above.
      const dbs: any[] = isAdminInitialized()
        ? [getNativeAdminFirestore()]
        : [];
      for (const db of dbs) {
        for (const docId of docIds) {
          await db
            .collection('businesses')
            .doc(businessId)
            .collection('staff')
            .doc(docId)
            .set(
              { status: 'removed', removedAt: now, permissions: {} },
              { merge: true }
            );
        }
        if (targetUserId && profilePointsHere) {
          await db
            .collection('users')
            .doc(targetUserId)
            .set(
              {
                role: 'Removed',
                businessId: null,
                staffId: null,
                permissions: {},
                status: 'removed',
                updatedAt: now,
              },
              { merge: true }
            );
        }
      }
    } catch (e: any) {
      warnings.push(`firestore mirror: ${e?.message || 'failed'}`);
    }

    return NextResponse.json({
      ok: true,
      removedUserId: targetUserId,
      banned,
      warnings,
    });
  } catch (error: any) {
    console.error('[staff/remove]', error);
    return NextResponse.json(
      { error: error?.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
