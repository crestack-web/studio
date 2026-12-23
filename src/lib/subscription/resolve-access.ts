import { resolveEntitlement, type PlanId } from './entitlement-core';

/**
 * Back-compat wrapper over the canonical entitlement resolver
 * (entitlement-core.ts). Nav, server guards and Ask MO metering all resolve
 * through the same logic now — previously this file promoted every paid
 * plan to Growth for nav, so a ₦5k Starter saw Growth features.
 */
export type { PlanId };
export { resolveEntitlement, canAccess, PLAN_LEVEL, PLAN_PUBLIC_NAME } from './entitlement-core';
export type { Entitlement } from './entitlement-core';

export type ResolvedAccess = {
  plan: PlanId;
  subscriptionStatus: string;
  isInTrialWindow: boolean;
  isInGraceWindow: boolean;
  isActivePaid: boolean;
  lifetimeAccess: boolean;
  hasFullAccess: boolean;
  effectivePlanForNav: PlanId;
  trialEndDate?: Date;
  graceEndDate?: Date;
  subscriptionEndDate?: Date;
};

export function resolveUserAccess(
  userRow: Record<string, any> | null | undefined
): ResolvedAccess {
  const ent = resolveEntitlement(userRow);
  return {
    plan: ent.plan,
    subscriptionStatus: ent.subscriptionStatus,
    isInTrialWindow: ent.inTrial,
    isInGraceWindow: ent.inGrace,
    isActivePaid:
      ent.source === 'paid' ||
      ent.source === 'paid_legacy_no_end_date' ||
      ent.source === 'paid_grace_after_end' ||
      ent.lifetime,
    lifetimeAccess: ent.lifetime,
    hasFullAccess: ent.entitled,
    effectivePlanForNav: ent.effectivePlan,
    trialEndDate: ent.trialEndDate,
    graceEndDate: ent.graceEndDate,
    subscriptionEndDate: ent.subscriptionEndDate,
  };
}

/** Columns to select from public.users (migration 0013 + lifetime_access 0047). */
export const USER_ACCESS_SELECT =
  'id, email, business_id, plan, role, status, subscription_status, trial_start_date, trial_end_date, grace_end_date, subscription_start_date, subscription_end_date, lifetime_access, created_at, metadata';

/** Patch for extending trial (admin / ops). */
export function buildTrialExtensionPatch(days: number, from: Date = new Date()): Record<string, unknown> {
  const trialEnd = new Date(from);
  trialEnd.setDate(trialEnd.getDate() + Math.max(1, days));
  const nowIso = new Date().toISOString();
  const trialEndIso = trialEnd.toISOString();
  return {
    plan: 'standard',
    subscription_status: 'trial',
    trial_start_date: nowIso,
    trial_end_date: trialEndIso,
    grace_end_date: null,
    updated_at: nowIso,
    metadata: {
      plan: 'standard',
      subscriptionStatus: 'trial',
      trialStartDate: nowIso,
      trialEndDate: trialEndIso,
    },
  };
}
