import 'server-only';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  resolveEntitlement,
  canAccess,
  PLAN_PUBLIC_NAME,
  type Entitlement,
  type PlanId,
} from './entitlement-core';
import { USER_ACCESS_SELECT } from './resolve-access';

/**
 * Server-side entitlement enforcement.
 *
 * Fail-mode policy (documented per surface at each call site):
 *  - Money / provider-cost surfaces (Ask MO, industries MO, transcribe,
 *    payroll payout, builder AI, email relays): FAIL CLOSED on a clear
 *    "not entitled / plan too low" answer (402). Infrastructure errors
 *    (DB unreachable, row missing) fail OPEN with a loud log — locking a
 *    paying owner out of payroll because of a transient read error is
 *    worse than one unmetered call, and the rate limits from PR #28 still
 *    bound abuse. Set ENTITLEMENT_STRICT=1 to fail closed on infra errors
 *    too, once the migration + data cleanup are confirmed in prod.
 *  - Read-only core loop: not guarded here at all (TrialGuard + RLS own
 *    that surface); entitlement never blocks recording a sale.
 */

export type EntitlementCheck =
  | { ok: true; entitlement: Entitlement; ownerUserId: string | null }
  | {
      ok: false;
      status: 402;
      body: {
        error: string;
        code: 'entitlement_required' | 'plan_upgrade_required';
        requiredPlan: PlanId;
        currentPlan: PlanId | null;
        upgradeUrl: string;
      };
      entitlement: Entitlement | null;
    };

const strict = () => process.env.ENTITLEMENT_STRICT === '1';

async function fetchUserRow(userId: string): Promise<Record<string, any> | null> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from('users')
    .select(USER_ACCESS_SELECT)
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(`users select failed: ${error.message}`);
  return (data as Record<string, any>) || null;
}

/**
 * Resolve the entitlement that governs a business: the OWNER's row.
 * Staff inherit the owner's plan; a staff row's own (usually empty) plan
 * must never downgrade the business. Legacy shape: businessId == owner
 * user id. Falls back to any member row with an owner-ish role.
 */
export async function getBusinessEntitlement(
  businessId: string
): Promise<{ entitlement: Entitlement; ownerUserId: string | null }> {
  const sb = getSupabaseAdmin();
  let ownerUserId: string | null = null;

  // businesses.plan/subscription_status are written by
  // record-subscription-payment too; they grandfather a payer whose
  // user row went stale. Columns may not exist in every environment —
  // fall back to the basic select.
  let biz: any = null;
  {
    const withPlan = await sb
      .from('businesses')
      .select('id, owner_id, plan, subscription_status')
      .eq('id', businessId)
      .maybeSingle();
    if (!withPlan.error) {
      biz = withPlan.data;
    } else {
      const basic = await sb
        .from('businesses')
        .select('id, owner_id')
        .eq('id', businessId)
        .maybeSingle();
      biz = basic.data;
    }
  }
  if (biz && biz.owner_id) ownerUserId = String(biz.owner_id);
  if (!ownerUserId) {
    // Legacy: business id is the owner's user id.
    const legacy = await fetchUserRow(businessId).catch(() => null);
    if (legacy) return { entitlement: resolveEntitlement(legacy), ownerUserId: businessId };
    const { data: members } = await sb
      .from('users')
      .select(USER_ACCESS_SELECT)
      .eq('business_id', businessId)
      .limit(20);
    const rows = (members || []) as Record<string, any>[];
    const ownerRow =
      rows.find((r) => ['owner', 'admin', 'superadmin', ''].includes(String(r.role || '').toLowerCase())) ||
      rows[0] ||
      null;
    if (ownerRow) {
      return { entitlement: resolveEntitlement(ownerRow), ownerUserId: String(ownerRow.id) };
    }
    return { entitlement: resolveEntitlement(null), ownerUserId: null };
  }

  const ownerRow = await fetchUserRow(ownerUserId);
  const entitlement = resolveEntitlement(ownerRow);
  if (
    !entitlement.entitled &&
    biz &&
    String(biz.subscription_status || '').toLowerCase() === 'active'
  ) {
    const bizEntitlement = resolveEntitlement({
      plan: biz.plan,
      subscription_status: 'active',
    });
    bizEntitlement.warnings.push('paid_only_on_business_row');
    return { entitlement: bizEntitlement, ownerUserId };
  }
  return { entitlement, ownerUserId };
}

export async function getUserEntitlement(userId: string): Promise<Entitlement> {
  return resolveEntitlement(await fetchUserRow(userId));
}

function logWarnings(feature: string, businessId: string | null, ent: Entitlement) {
  if (ent.warnings.length) {
    console.warn(
      JSON.stringify({
        event: 'entitlement_data_warnings',
        feature,
        businessId,
        source: ent.source,
        plan: ent.plan,
        warnings: ent.warnings,
      })
    );
  }
}

/**
 * Guard for paid/costly API routes. `requiredPlan: 'starter'` means "any
 * entitled account (trial, grace, paid, lifetime)".
 */
export async function requireEntitlement(params: {
  feature: string;
  requiredPlan: PlanId;
  businessId?: string | null;
  userId?: string | null;
}): Promise<EntitlementCheck> {
  const { feature, requiredPlan } = params;
  try {
    let entitlement: Entitlement;
    let ownerUserId: string | null = null;
    if (params.businessId) {
      ({ entitlement, ownerUserId } = await getBusinessEntitlement(params.businessId));
    } else if (params.userId) {
      entitlement = await getUserEntitlement(params.userId);
      ownerUserId = params.userId;
    } else {
      throw new Error('requireEntitlement needs businessId or userId');
    }
    logWarnings(feature, params.businessId || null, entitlement);

    if (canAccess(entitlement, requiredPlan)) {
      return { ok: true, entitlement, ownerUserId };
    }
    const upgrade = entitlement.entitled;
    return {
      ok: false,
      status: 402,
      entitlement,
      body: {
        error: upgrade
          ? `This feature needs the ${PLAN_PUBLIC_NAME[requiredPlan]} plan. You're on ${PLAN_PUBLIC_NAME[entitlement.effectivePlan]}.`
          : 'Your trial has ended. Choose a plan to keep using this feature.',
        code: upgrade ? 'plan_upgrade_required' : 'entitlement_required',
        requiredPlan,
        currentPlan: entitlement.effectivePlan,
        upgradeUrl: '/pricing',
      },
    };
  } catch (e) {
    console.error(
      JSON.stringify({
        event: 'entitlement_check_failed',
        feature,
        businessId: params.businessId || null,
        strict: strict(),
        error: e instanceof Error ? e.message : String(e),
      })
    );
    if (strict()) {
      return {
        ok: false,
        status: 402,
        entitlement: null,
        body: {
          error: 'We could not verify your plan right now. Please try again shortly.',
          code: 'entitlement_required',
          requiredPlan,
          currentPlan: null,
          upgradeUrl: '/pricing',
        },
      };
    }
    // Fail open on infrastructure error only (see header). Synthetic
    // entitlement so callers can still meter against the required plan's
    // allowance instead of unlimited.
    const { ASK_MO_MONTHLY_ALLOWANCE } = await import('./entitlement-core');
    return {
      ok: true,
      ownerUserId: null,
      entitlement: {
        plan: requiredPlan,
        effectivePlan: requiredPlan,
        entitled: true,
        lifetime: false,
        inTrial: false,
        inGrace: false,
        subscriptionStatus: '',
        source: 'none',
        askMoAllowance: ASK_MO_MONTHLY_ALLOWANCE[requiredPlan],
        warnings: ['entitlement_check_failed_open'],
      },
    };
  }
}

/**
 * Industry suites: plumbing only. Suite pricing is majnun's pending
 * decision, so current access behaviour is preserved by default —
 * would-be blocks are logged, not enforced — until
 * INDUSTRIES_ENTITLEMENT_ENFORCED=1 is set in the environment.
 */
export async function requireSuiteEntitlement(params: {
  feature: string;
  businessId?: string | null;
  userId?: string | null;
}): Promise<EntitlementCheck> {
  const check = await requireEntitlement({ ...params, requiredPlan: 'starter' });
  if (check.ok) return check;
  if (process.env.INDUSTRIES_ENTITLEMENT_ENFORCED === '1') return check;
  console.warn(
    JSON.stringify({
      event: 'suite_entitlement_would_block',
      feature: params.feature,
      businessId: params.businessId || null,
      note: 'not enforced: INDUSTRIES_ENTITLEMENT_ENFORCED is off pending suite pricing decision',
    })
  );
  // Preserve access AND a meterable allowance: returning the raw
  // not-entitled entitlement (allowance 0) would 402 on credits, which
  // is enforcement by the back door.
  const { ASK_MO_TRIAL_ALLOWANCE } = await import('./entitlement-core');
  const base = check.entitlement || resolveEntitlement(null);
  return {
    ok: true,
    ownerUserId: null,
    entitlement: {
      ...base,
      entitled: true,
      askMoAllowance:
        base.askMoAllowance > 0 || base.askMoAllowance === -1
          ? base.askMoAllowance
          : ASK_MO_TRIAL_ALLOWANCE,
      warnings: [...base.warnings, 'suite_entitlement_not_enforced'],
    },
  };
}
