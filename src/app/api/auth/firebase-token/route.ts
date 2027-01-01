import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { getAdminAuth, isAdminInitialized } from '@/lib/firebase-admin';
import { getBusinessMembership } from '@/lib/api-auth';
import { canonicalStaffRole } from '@/lib/staff-membership';

/**
 * Exchange a valid Supabase access token for a Firebase custom token
 * so the client can use Firestore under security rules (request.auth).
 *
 * POST { accessToken?: string }  — or Authorization: Bearer <supabase_jwt>
 *
 * Identity and claims come from DB rows only (audit critical #3):
 * auth user_metadata is self-editable, so a metadata firebase_uid /
 * role / businessId must never mint a token for someone else or with
 * elevated claims. The Firebase uid is the DB-recorded
 * public.users.firebase_uid (guard-trigger protected) or, failing
 * that, the authenticated Supabase user id. Role/businessId claims
 * are set only when DB membership (businesses.owner_id,
 * users.business_id, active staff row) confirms them; removed staff
 * get a bare token with no business claims.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isAdminInitialized()) {
      return NextResponse.json(
        { error: 'Firebase Admin is not configured on the server' },
        { status: 503 }
      );
    }

    let accessToken =
      request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';

    try {
      const body = await request.json();
      if (body?.accessToken) accessToken = String(body.accessToken);
    } catch {
      /* no body */
    }

    if (!accessToken) {
      return NextResponse.json(
        { error: 'Missing Supabase access token' },
        { status: 401 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error || !data?.user) {
      return NextResponse.json(
        { error: error?.message || 'Invalid Supabase session' },
        { status: 401 }
      );
    }

    const user = data.user;
    const auth = getAdminAuth();

    // DB profile: firebase_uid / business link / role live here, not in
    // self-editable user_metadata.
    const { data: profile } = await supabase
      .from('users')
      .select('firebase_uid, business_id, role, status, full_name')
      .eq('id', user.id)
      .maybeSingle();

    const dbFirebaseUid = String(
      (profile as any)?.firebase_uid || ''
    ).trim();
    const firebaseUid =
      dbFirebaseUid && dbFirebaseUid.length <= 128 ? dbFirebaseUid : user.id;

    // Resolve the caller's business from DB rows only.
    let businessId = String((profile as any)?.business_id || '').trim();
    if (!businessId) {
      const { data: owned } = await supabase
        .from('businesses')
        .select('id')
        .eq('owner_id', user.id)
        .limit(1)
        .maybeSingle();
      if (owned?.id) businessId = String(owned.id);
    }

    const claims: Record<string, string> = {};
    if (businessId) {
      const membership = await getBusinessMembership(user.id, businessId);
      if (membership.allowed) {
        claims.businessId = businessId;
        if (membership.via === 'platform_admin') {
          claims.role = String((profile as any)?.role || 'admin')
            .trim()
            .toLowerCase();
        } else if (membership.role === 'owner') {
          claims.role = 'owner';
        } else {
          const staffRole = membership.staffRows.find(
            (r) => r.role
          )?.role;
          claims.role =
            canonicalStaffRole(staffRole) ||
            canonicalStaffRole((profile as any)?.role) ||
            'Staff';
        }
      }
      // Not a DB member (incl. removed staff with a stale
      // users.business_id): mint a bare token, no business claims.
    }

    // Ensure a Firebase Auth user exists with the resolved UID
    try {
      await auth.getUser(firebaseUid);
    } catch {
      try {
        await auth.createUser({
          uid: firebaseUid,
          email: user.email || undefined,
          emailVerified: !!user.email_confirmed_at,
          displayName:
            String((profile as any)?.full_name || '').trim() || undefined,
        });
      } catch (createErr: any) {
        if (createErr?.code !== 'auth/uid-already-exists') {
          console.error('[firebase-token] createUser failed', createErr);
          return NextResponse.json(
            { error: createErr?.message || 'Failed to provision Firebase user' },
            { status: 500 }
          );
        }
      }
    }

    const firebaseToken = await auth.createCustomToken(firebaseUid, claims);

    return NextResponse.json({ firebaseToken, uid: firebaseUid });
  } catch (err: any) {
    console.error('[firebase-token]', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to mint Firebase token' },
      { status: 500 }
    );
  }
}
