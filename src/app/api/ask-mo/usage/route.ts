import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, hasBusinessAccess } from '@/lib/api-auth';
import { getBusinessEntitlement, getUserEntitlement } from '@/lib/subscription/entitlement-server';
import { getAskMoUsage } from '@/lib/ask-mo/metering';
import { getSupabaseAdmin } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Owner-visible MO credit usage. Display source of truth — replaces the
 * old client-written users.metadata.moCreditsRemaining.
 * GET /api/ask-mo/usage?businessId=...
 */
export async function GET(req: NextRequest) {
  const caller = await getRequestUser(req);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  let businessId = req.nextUrl.searchParams.get('businessId') || '';
  if (businessId && !(await hasBusinessAccess(caller.id, businessId))) {
    return NextResponse.json({ error: 'Not allowed for this business' }, { status: 403 });
  }
  if (!businessId) {
    const sb = getSupabaseAdmin();
    const { data: profile } = await sb
      .from('users')
      .select('business_id')
      .eq('id', caller.id)
      .maybeSingle();
    businessId = (profile as any)?.business_id || '';
  }

  try {
    if (!businessId) {
      const entitlement = await getUserEntitlement(caller.id);
      return NextResponse.json({
        ok: true,
        usage: {
          plan: entitlement.effectivePlan,
          entitled: entitlement.entitled,
          allowance: entitlement.askMoAllowance,
          allowanceUsed: 0,
          allowanceRemaining: entitlement.askMoAllowance === -1 ? null : entitlement.askMoAllowance,
          purchasedRemaining: 0,
          trialRemaining: 0,
          balance: entitlement.askMoAllowance === -1 ? null : entitlement.askMoAllowance,
          period: null,
        },
      });
    }
    const { entitlement } = await getBusinessEntitlement(businessId);
    const usage = await getAskMoUsage(businessId, entitlement);
    return NextResponse.json({ ok: true, usage });
  } catch (e) {
    console.error('[ask-mo/usage]', e);
    return NextResponse.json({ error: 'Could not load MO usage' }, { status: 500 });
  }
}
