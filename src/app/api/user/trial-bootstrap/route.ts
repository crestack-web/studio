import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase-server';

/**
 * POST /api/user/trial-bootstrap
 *
 * Server-side replacement for TrialGuard's old client-side upsert,
 * which let any signed-in user write their own trial dates / plan /
 * role on public.users (migration 0047 now reverts those columns
 * for non-admins). Idempotent and one-shot:
 *   - row already has trial dates  -> returns them, changes nothing
 *   - paid/expired/pending account -> changes nothing
 *   - no row / no trial yet        -> starts the 14-day trial once
 */
const TRIAL_DAYS = 14;

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anon) {
      return NextResponse.json({ ok: false, error: 'Service unavailable' }, { status: 500 });
    }

    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user?.id) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const userId = authData.user.id;
    const email = authData.user.email || null;
    const admin = getSupabaseAdmin();

    const { data: existing, error: readErr } = await admin
      .from('users')
      .select(
        'id, role, plan, business_id, subscription_status, trial_start_date, trial_end_date, metadata'
      )
      .eq('id', userId)
      .maybeSingle();

    if (readErr) {
      console.warn('[trial-bootstrap] read failed:', readErr.message);
      return NextResponse.json({ ok: false, error: readErr.message }, { status: 500 });
    }

    if (existing?.trial_end_date) {
      return NextResponse.json({
        ok: true,
        bootstrapped: false,
        trial_start_date: existing.trial_start_date,
        trial_end_date: existing.trial_end_date,
      });
    }

    const status = String(existing?.subscription_status || '').toLowerCase();
    if (status === 'active' || status === 'expired' || status === 'pending_payment') {
      return NextResponse.json({ ok: true, bootstrapped: false, subscription_status: status });
    }

    const now = new Date();
    const trialEnd = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
    const nowIso = now.toISOString();
    const trialEndIso = trialEnd.toISOString();
    const prevMeta =
      existing?.metadata && typeof existing.metadata === 'object'
        ? (existing.metadata as Record<string, unknown>)
        : {};
    const metadata = {
      ...prevMeta,
      plan: 'standard',
      subscriptionStatus: 'trial',
      trialStartDate: nowIso,
      trialEndDate: trialEndIso,
      source: 'trial_bootstrap_api',
    };

    if (!existing) {
      const { error } = await admin.from('users').insert({
        id: userId,
        email,
        role: 'Owner',
        plan: 'standard',
        subscription_status: 'trial',
        trial_start_date: nowIso,
        trial_end_date: trialEndIso,
        business_id: userId,
        metadata,
        created_at: nowIso,
        updated_at: nowIso,
      });
      if (error) {
        console.warn('[trial-bootstrap] insert failed:', error.message);
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }
    } else {
      // Guarded update: only wins while trial_end_date is still null,
      // so concurrent first visits cannot extend the trial.
      const patch: Record<string, unknown> = {
        subscription_status: 'trial',
        trial_start_date: nowIso,
        trial_end_date: trialEndIso,
        metadata,
        updated_at: nowIso,
      };
      if (!existing.plan) patch.plan = 'standard';
      if (!existing.business_id) patch.business_id = userId;
      if (!existing.role || existing.role === 'user') patch.role = 'Owner';

      const { data: updated, error } = await admin
        .from('users')
        .update(patch)
        .eq('id', userId)
        .is('trial_end_date', null)
        .select('trial_start_date, trial_end_date')
        .maybeSingle();

      if (error) {
        console.warn('[trial-bootstrap] update failed:', error.message);
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }
      if (!updated) {
        // Another request bootstrapped first; report its dates.
        const { data: row } = await admin
          .from('users')
          .select('trial_start_date, trial_end_date')
          .eq('id', userId)
          .maybeSingle();
        return NextResponse.json({
          ok: true,
          bootstrapped: false,
          trial_start_date: row?.trial_start_date ?? null,
          trial_end_date: row?.trial_end_date ?? null,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      bootstrapped: true,
      trial_start_date: nowIso,
      trial_end_date: trialEndIso,
    });
  } catch (e: any) {
    console.error('[trial-bootstrap]', e);
    return NextResponse.json({ ok: false, error: e?.message || 'Failed' }, { status: 500 });
  }
}
