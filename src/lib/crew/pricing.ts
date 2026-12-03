/**
 * DRAFT monthly hiring fees for crew members, in Nigerian naira.
 * Placeholders for the owner to confirm; nothing is charged yet.
 * Change prices here only.
 */
export const CREW_FEES_NGN: Record<string, number> = {
  mo: 0,
  tally: 5000,
  bin: 5000,
  ledger: 5000,
  pulse: 4000,
  scout: 4000,
  shift: 3500,
  brief: 3500,
  host: 3500,
  echo: 3000,
  juno: 3000,
  pilot: 3000,
  nib: 2500,
  kobo: 2000,
  sage: 2000,
  nest: 1500,
  spark: 15000,
  stash: 2500,
  tote: 4000,
  sum: 3000,
  dial: 2500,
  brew: 2000,
  snap: 3000,
  boost: 4000,
  fern: 3000,
};

/** Flip to true only when Paystack crew billing is wired up. */
export const BILLING_LIVE = false;

export function feeFor(agentId: string): number {
  return CREW_FEES_NGN[agentId] ?? 3000;
}

export function formatFee(ngn: number): string {
  if (!ngn) return 'Included';
  return `\u20a6${ngn.toLocaleString('en-NG')}/mo`;
}

export function totalFee(agentIds: string[]): number {
  return Array.from(new Set(agentIds)).reduce((sum, id) => sum + feeFor(id), 0);
}
