import 'server-only';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { allowancePeriod, type Entitlement } from '@/lib/subscription/entitlement-core';

/**
 * Ask MO server credit metering.
 *
 * One wallet for all MO spend: the existing MO Sales wallet
 * (mo_credit_wallets + mo_credit_ledger). Debit order inside the atomic
 * RPC (migration 0049): monthly plan allowance → trial credits →
 * purchased credits. Top-ups are the existing MO credit packages
 * (/api/mo-sales/credits/checkout + verify) — no second purchase flow.
 *
 * Client-side credits in users.metadata are dead: display reads
 * GET /api/ask-mo/usage, enforcement happens here, before the provider
 * call. Debit is idempotent per requestId (ledger unique index), so a
 * retried request never double-charges.
 *
 * Failure policy:
 *  - Insufficient credits → 402, fail closed. No provider call.
 *  - Metering infrastructure unavailable (migration 0049 not applied yet,
 *    RPC error) → fail OPEN with a loud log, so merging this PR before
 *    applying the migration cannot lock every owner out of Ask MO.
 *    Set ASK_MO_METERING_STRICT=1 once 0049 is confirmed applied to fail
 *    closed on infra errors too.
 *  - Lifetime/comped (allowance -1) → never debited.
 */

export type MeterResult =
  | { ok: true; balance: number | null; duplicate?: boolean; unmetered?: 'lifetime' | 'infra_unavailable' }
  | { ok: false; status: 402; body: Record<string, unknown> };

const strict = () => process.env.ASK_MO_METERING_STRICT === '1';

export async function debitAskMoCredits(params: {
  businessId: string;
  entitlement: Entitlement;
  credits: number;
  requestId: string;
  feature: 'ask_mo' | 'industries_mo' | 'transcribe' | 'builder_ai' | 'live_talk';
}): Promise<MeterResult> {
  const { businessId, entitlement, credits, requestId, feature } = params;

  if (entitlement.askMoAllowance === -1) {
    return { ok: true, balance: null, unmetered: 'lifetime' };
  }

  const sb = getSupabaseAdmin();
  const { data, error } = await sb.rpc('mo_credits_debit_metered', {
    p_business_id: businessId,
    p_amount: credits,
    p_allowance: entitlement.askMoAllowance,
    p_period: allowancePeriod(),
    p_idempotency_key: `${feature}:${requestId}`,
    p_description: `${feature} message`,
    p_metadata: { feature, plan: entitlement.effectivePlan, source: entitlement.source },
  });

  if (error) {
    console.error(
      JSON.stringify({
        event: 'ask_mo_metering_unavailable',
        feature,
        businessId,
        strict: strict(),
        error: error.message,
        hint: 'migration 0049 applied? mo_credits_debit_metered missing means not yet',
      })
    );
    if (strict()) {
      return {
        ok: false,
        status: 402,
        body: {
          error: 'MO credits are temporarily unavailable. Please try again shortly.',
          code: 'metering_unavailable',
        },
      };
    }
    return { ok: true, balance: null, unmetered: 'infra_unavailable' };
  }

  const row = data as any;
  if (!row?.ok) {
    if (row?.error === 'insufficient_credits' || row?.error === 'no_wallet') {
      return {
        ok: false,
        status: 402,
        body: {
          error:
            'You have used all your MO credits for this period. Top up or upgrade your plan to keep chatting with MO.',
          code: 'mo_credits_exhausted',
          balance: Number(row?.balance) || 0,
          allowance: entitlement.askMoAllowance,
          plan: entitlement.effectivePlan,
          topUpUrl: '/owner/dashboard?tool=mo-sales',
          upgradeUrl: '/pricing',
        },
      };
    }
    console.error(JSON.stringify({ event: 'ask_mo_debit_failed', feature, businessId, row }));
    if (strict()) {
      return { ok: false, status: 402, body: { error: 'MO credits unavailable.', code: 'metering_unavailable' } };
    }
    return { ok: true, balance: null, unmetered: 'infra_unavailable' };
  }

  return { ok: true, balance: Number(row.balance), duplicate: Boolean(row.duplicate) };
}

/** Refund a debit when the provider call fails after charging. */
export async function refundAskMoCredits(params: {
  businessId: string;
  requestId: string;
  feature: 'ask_mo' | 'industries_mo' | 'transcribe' | 'builder_ai' | 'live_talk';
  reason: string;
}): Promise<void> {
  try {
    const sb = getSupabaseAdmin();
    const { error } = await sb.rpc('mo_credits_refund_metered', {
      p_business_id: params.businessId,
      p_idempotency_key: `${params.feature}:${params.requestId}`,
      p_reason: params.reason,
    });
    if (error) {
      console.error(JSON.stringify({ event: 'ask_mo_refund_failed', ...params, error: error.message }));
    }
  } catch (e) {
    console.error(JSON.stringify({ event: 'ask_mo_refund_failed', ...params, error: String(e) }));
  }
}

export type AskMoUsage = {
  plan: string;
  entitled: boolean;
  allowance: number; // -1 unlimited
  allowanceUsed: number;
  allowanceRemaining: number | null;
  purchasedRemaining: number;
  trialRemaining: number;
  balance: number | null; // null = unlimited
  period: string;
};

export async function getAskMoUsage(
  businessId: string,
  entitlement: Entitlement
): Promise<AskMoUsage> {
  const period = allowancePeriod();
  const sb = getSupabaseAdmin();
  const { data } = await sb
    .from('mo_credit_wallets')
    .select(
      'trial_credits_granted, trial_credits_used, purchased_credits, purchased_credits_used, allowance_credits_granted, allowance_credits_used, allowance_period'
    )
    .eq('business_id', businessId)
    .maybeSingle();

  const w: any = data || {};
  const allowanceCurrent = w.allowance_period === period;
  const allowanceGranted = allowanceCurrent ? Number(w.allowance_credits_granted) || 0 : entitlement.askMoAllowance;
  const allowanceUsed = allowanceCurrent ? Number(w.allowance_credits_used) || 0 : 0;
  const trialRemaining = Math.max(0, (Number(w.trial_credits_granted) || 0) - (Number(w.trial_credits_used) || 0));
  const purchasedRemaining = Math.max(0, (Number(w.purchased_credits) || 0) - (Number(w.purchased_credits_used) || 0));
  const unlimited = entitlement.askMoAllowance === -1;
  const allowanceRemaining = unlimited ? null : Math.max(0, allowanceGranted - allowanceUsed);

  return {
    plan: entitlement.effectivePlan,
    entitled: entitlement.entitled,
    allowance: entitlement.askMoAllowance,
    allowanceUsed,
    allowanceRemaining,
    purchasedRemaining,
    trialRemaining,
    balance: unlimited ? null : (allowanceRemaining || 0) + trialRemaining + purchasedRemaining,
    period,
  };
}
