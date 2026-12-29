import { isCompedLifetimeEmail } from './comped-emails';

/**
 * Canonical entitlement resolution (pure, no I/O).
 *
 * ONE source of truth for "what plan is this account on, and is it entitled?"
 * Used by the server guard (entitlement-server.ts), nav (Sidebar via
 * resolve-access.ts) and Ask MO metering. Before this, plan state lived in
 * Supabase columns + users.metadata + Firestore + localStorage and every
 * surface interpreted it differently; API routes checked nothing at all.
 *
 * Precedence (highest first) — documented, do not reorder casually:
 *   1. Lifetime / comped email            → pro, entitled, unlimited MO
 *   2. subscription_status='active' with subscription_end_date in future
 *      (or no end date — legacy paid rows) → stored plan, entitled
 *   3. Trial window (trial_end_date in future, or status='trial' with a
 *      start date inside 14 days)         → Growth-level (standard), entitled
 *   4. Grace window (grace_end_date in future) → Growth-level, entitled
 *   5. Otherwise                           → stored plan, NOT entitled
 *
 * Grandfathering rule: a paying user must never be locked out because of a
 * data-shape mismatch. Ambiguous-but-plausibly-paid shapes resolve entitled
 * and add a `warnings` entry so ops can clean the row up:
 *   - status='active' with no end date (legacy unlocks wrote no end date)
 *   - plan only present in metadata (pre-0013 rows)
 *   - status='active' but end date passed within GRACE_AFTER_END_DAYS
 *     (no Paystack webhook/recurring yet: pay-then-close-tab and manual
 *     renewals mean the end date can lag a real payment)
 * Shapes that are clearly not paid (status expired/pending_payment with all
 * dates past, empty row) resolve not-entitled.
 */

export type PlanId = 'starter' | 'standard' | 'pro';

export const PLAN_LEVEL: Record<PlanId, number> = {
  starter: 1,
  standard: 2, // public name: Growth
  pro: 3, // public name: Business
};

export const PLAN_PUBLIC_NAME: Record<PlanId, string> = {
  starter: 'Starter',
  standard: 'Growth',
  pro: 'Business',
};

/**
 * Ask MO monthly credit allowance per plan (1 credit = 1 text message;
 * media messages cost ASK_MO_MEDIA_CREDITS). Conservative defaults tied to
 * plan price — MO Sales sells credits at ₦5/credit (1,000 for ₦5,000), so
 * the allowance face value stays well under the subscription price:
 *   Starter ₦5,000 → 100 credits  (~₦500 face, ~3 messages/day)
 *   Growth  ₦15,000 → 400 credits (~₦2,000 face, ~13/day)
 *   Business ₦40,000 → 1,200 credits (~₦6,000 face, ~40/day)
 *   Trial (14 days) → 150 credits for the trial period
 * Top-ups reuse the existing MO credit packages/wallet. Majnun owns these
 * numbers — change here only, everything else reads from this table.
 */
export const ASK_MO_MONTHLY_ALLOWANCE: Record<PlanId, number> = {
  starter: 100,
  standard: 400,
  pro: 1200,
};
export const ASK_MO_TRIAL_ALLOWANCE = 150;
export const ASK_MO_MESSAGE_CREDITS = 1;
export const ASK_MO_MEDIA_CREDITS = 3;
export const TRANSCRIBE_CREDITS = 2;
/** Live Talk voice: session start (Scribe live words) + per spoken reply.
 *  Turn STT reuses TRANSCRIBE_CREDITS; MO's answer debits as a text
 *  message in /api/ask-mo. Sessions cap at 5 min / 20 turns. */
export const LIVE_TALK_SESSION_CREDITS = 2;
export const LIVE_TALK_TTS_CREDITS = 1;

/** Days after subscription_end_date an 'active' row stays entitled. */
export const GRACE_AFTER_END_DAYS = 7;

export type EntitlementSource =
  | 'lifetime'
  | 'comped'
  | 'paid'
  | 'paid_legacy_no_end_date'
  | 'paid_grace_after_end'
  | 'trial'
  | 'grace'
  | 'none';

export type Entitlement = {
  /** Stored/normalized plan (what they bought). */
  plan: PlanId;
  /**
   * Plan whose features they may use right now. Trial/grace get Growth
   * (standard) — that is what the trial sells. A paid Starter stays
   * Starter (previously nav promoted every paid plan to Growth).
   */
  effectivePlan: PlanId;
  entitled: boolean;
  lifetime: boolean;
  inTrial: boolean;
  inGrace: boolean;
  subscriptionStatus: string;
  source: EntitlementSource;
  /** Monthly Ask MO allowance; -1 = unlimited (lifetime/comped). */
  askMoAllowance: number;
  trialEndDate?: Date;
  graceEndDate?: Date;
  subscriptionEndDate?: Date;
  /** Data-shape problems ops should fix; never a reason to lock out alone. */
  warnings: string[];
};

function asDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return isNaN(value.getTime()) ? undefined : value;
  if (typeof value === 'object' && typeof (value as any).toDate === 'function') {
    try {
      const d = (value as any).toDate();
      return d instanceof Date && !isNaN(d.getTime()) ? d : undefined;
    } catch {
      return undefined;
    }
  }
  const d = new Date(value as string | number);
  return isNaN(d.getTime()) ? undefined : d;
}

export function normalizePlan(raw: unknown): PlanId | null {
  const p = String(raw || '').toLowerCase().trim();
  if (!p) return null;
  if (['pro', 'business', 'enterprise', 'scale', 'lifetime', 'multi-branch', 'company'].includes(p)) return 'pro';
  if (['standard', 'growth', 'plus', 'control', 'professional', 'team'].includes(p)) return 'standard';
  if (['starter', 'free', 'basic', 'start', 'trial'].includes(p)) return 'starter';
  // Display names persisted by older flows, e.g. 'Busmo Scale', 'Growth Plan'
  if (p.includes('scale') || p.includes('business') || p.includes('enterprise')) return 'pro';
  if (p.includes('growth') || p.includes('control') || p.includes('standard')) return 'standard';
  if (p.includes('starter') || p.includes('start')) return 'starter';
  return null;
}

export function resolveEntitlement(
  userRow: Record<string, any> | null | undefined,
  now: Date = new Date()
): Entitlement {
  const row = userRow || {};
  const meta =
    row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, any>)
      : {};
  const warnings: string[] = [];

  const planFromColumn = normalizePlan(row.plan);
  const planFromMeta = normalizePlan(meta.plan || meta.selectedPlan || meta.currentPlan);
  if (!planFromColumn && planFromMeta) warnings.push('plan_only_in_metadata');
  if (planFromColumn && planFromMeta && planFromColumn !== planFromMeta) {
    warnings.push('plan_column_metadata_mismatch');
  }
  const storedPlan: PlanId = planFromColumn || planFromMeta || 'starter';

  const status = String(
    row.subscription_status || row.subscriptionStatus || meta.subscriptionStatus || meta.subscription_status || ''
  ).toLowerCase().trim();

  const trialEndDate = asDate(row.trial_end_date) || asDate(row.trialEndDate) || asDate(meta.trialEndDate) || asDate(meta.trial_end_date) || asDate(meta.trialEndsAt);
  const trialStartDate = asDate(row.trial_start_date) || asDate(meta.trialStartDate) || asDate(meta.trial_start_date);
  const graceEndDate = asDate(row.grace_end_date) || asDate(row.graceEndDate) || asDate(meta.graceEndDate) || asDate(meta.grace_end_date);
  const subscriptionEndDate =
    asDate(row.subscription_end_date) || asDate(row.subscriptionEndDate) || asDate(meta.subscriptionEndDate) || asDate(meta.subscription_end_date) || asDate(meta.subscriptionEndsAt);

  const email = String(row.email || meta.email || '').toLowerCase().trim() || null;
  const comped = isCompedLifetimeEmail(email);
  const lifetime =
    comped ||
    String(row.plan || meta.plan || '').toLowerCase().trim() === 'lifetime' ||
    row.lifetime_access === true ||
    meta.lifetimeAccess === true ||
    meta.lifetime_access === true ||
    String(meta.accessType || '').toLowerCase() === 'lifetime';

  const base = {
    plan: storedPlan,
    subscriptionStatus: status,
    trialEndDate,
    graceEndDate,
    subscriptionEndDate,
    warnings,
  };

  if (lifetime) {
    return {
      ...base,
      plan: comped ? 'pro' : storedPlan === 'standard' ? 'standard' : 'pro',
      effectivePlan: comped ? 'pro' : storedPlan === 'standard' ? 'standard' : 'pro',
      entitled: true,
      lifetime: true,
      inTrial: false,
      inGrace: false,
      source: comped ? 'comped' : 'lifetime',
      askMoAllowance: -1,
    };
  }

  // 'paid' is written by some admin/insights paths; metadata-active with a
  // future end date is the verify-without-record payer shape (column status
  // stale trial/expired) — grandfather, never lock out a payer.
  const metaStatus = String(meta.subscriptionStatus || meta.subscription_status || '').toLowerCase().trim();
  const metaActivePaid =
    (metaStatus === 'active' || metaStatus === 'paid') &&
    subscriptionEndDate != null &&
    subscriptionEndDate > now;
  if (metaActivePaid && status !== 'active' && status !== 'paid') {
    warnings.push('paid_only_in_metadata');
  }
  if (status === 'active' || status === 'paid' || metaActivePaid) {
    if (!subscriptionEndDate) {
      warnings.push('active_without_end_date');
      return {
        ...base, effectivePlan: storedPlan, entitled: true, lifetime: false,
        inTrial: false, inGrace: false, source: 'paid_legacy_no_end_date',
        askMoAllowance: ASK_MO_MONTHLY_ALLOWANCE[storedPlan],
      };
    }
    if (subscriptionEndDate > now) {
      return {
        ...base, effectivePlan: storedPlan, entitled: true, lifetime: false,
        inTrial: false, inGrace: false, source: 'paid',
        askMoAllowance: ASK_MO_MONTHLY_ALLOWANCE[storedPlan],
      };
    }
    const graceUntil = new Date(subscriptionEndDate.getTime() + GRACE_AFTER_END_DAYS * 86400000);
    if (now <= graceUntil) {
      warnings.push('active_past_end_date_in_grace');
      return {
        ...base, effectivePlan: storedPlan, entitled: true, lifetime: false,
        inTrial: false, inGrace: true, source: 'paid_grace_after_end',
        askMoAllowance: ASK_MO_MONTHLY_ALLOWANCE[storedPlan],
      };
    }
    warnings.push('active_but_long_expired');
    // fall through: clearly lapsed, trial/grace dates may still apply
  }

  const TRIAL_MS = 14 * 86400000;
  const statusIsTrial = status === 'trial' || status === 'trialing';
  let inTrial = false;
  if (trialEndDate) inTrial = trialEndDate > now;
  else if (statusIsTrial && trialStartDate) inTrial = now.getTime() - trialStartDate.getTime() < TRIAL_MS;
  else if (status === '' && trialStartDate) {
    inTrial = trialStartDate <= now && now.getTime() - trialStartDate.getTime() < TRIAL_MS;
    if (inTrial) warnings.push('trial_inferred_from_start_date');
  }
  if (inTrial) {
    return {
      ...base, effectivePlan: 'standard', entitled: true, lifetime: false,
      inTrial: true, inGrace: false, source: 'trial',
      askMoAllowance: ASK_MO_TRIAL_ALLOWANCE,
    };
  }

  const inGrace =
    (graceEndDate != null && graceEndDate > now) ||
    (status === 'grace' && !graceEndDate);
  if (status === 'grace' && !graceEndDate) warnings.push('grace_without_end_date');
  if (inGrace && status !== 'active') {
    return {
      ...base, effectivePlan: 'standard', entitled: true, lifetime: false,
      inTrial: false, inGrace: true, source: 'grace',
      askMoAllowance: ASK_MO_TRIAL_ALLOWANCE,
    };
  }

  const createdAt = asDate(row.created_at) || asDate(row.createdAt);
  const allNullEntitlement =
    !planFromColumn && !status && !trialEndDate && !trialStartDate && !subscriptionEndDate;
  if (allNullEntitlement && createdAt && now.getTime() - createdAt.getTime() < TRIAL_MS && createdAt <= now) {
    warnings.push('trial_inferred_from_account_age');
    return {
      ...base, effectivePlan: 'standard', entitled: true, lifetime: false,
      inTrial: true, inGrace: false, source: 'trial',
      askMoAllowance: ASK_MO_TRIAL_ALLOWANCE,
    };
  }
  if (!row.id && !row.email && Object.keys(row).length === 0) warnings.push('empty_user_row');
  return {
    ...base, effectivePlan: storedPlan, entitled: false, lifetime: false,
    inTrial: false, inGrace: false, source: 'none',
    askMoAllowance: 0,
  };
}

/** True when the entitlement covers `required` (entitled + plan level). */
export function canAccess(ent: Entitlement, required: PlanId): boolean {
  return ent.entitled && PLAN_LEVEL[ent.effectivePlan] >= PLAN_LEVEL[required];
}

/** Current allowance period key, e.g. '2026-12' (UTC). */
export function allowancePeriod(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}
