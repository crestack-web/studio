/**
 * Entitlement resolver + metering-logic fixtures.
 * Run: node scripts/test-entitlements.mjs
 * Compiles the pure core with the repo's TypeScript, no DB/provider calls.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const out = mkdtempSync(join(tmpdir(), 'busmo-ent-'));
execSync(
  `npx tsc src/lib/subscription/entitlement-core.ts src/lib/subscription/comped-emails.ts ` +
    `--outDir ${out} --module commonjs --target es2020 --moduleResolution node --skipLibCheck`,
  { stdio: 'inherit' }
);
const require = createRequire(import.meta.url);
const core = require(join(out, 'entitlement-core.js'));
const { resolveEntitlement, canAccess, allowancePeriod } = core;

const NOW = new Date('2026-12-23T12:00:00Z');
const days = (n) => new Date(NOW.getTime() + n * 86400000).toISOString();
let fail = 0;
function check(name, row, want) {
  const ent = resolveEntitlement(row, NOW);
  const got = {
    entitled: ent.entitled,
    effectivePlan: ent.effectivePlan,
    source: ent.source,
    allowance: ent.askMoAllowance,
  };
  const ok = Object.entries(want).every(([k, v]) => got[k] === v);
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(got), ok ? '' : `want ${JSON.stringify(want)} warnings=${ent.warnings}`);
}

// Paid plans keep their own tier (Starter must NOT become Growth)
check('paid starter', { plan: 'starter', subscription_status: 'active', subscription_end_date: days(20) },
  { entitled: true, effectivePlan: 'starter', source: 'paid', allowance: 100 });
check('paid growth (standard)', { plan: 'standard', subscription_status: 'active', subscription_end_date: days(20) },
  { entitled: true, effectivePlan: 'standard', source: 'paid', allowance: 400 });
check('paid business (pro alias)', { plan: 'business', subscription_status: 'active', subscription_end_date: days(20) },
  { entitled: true, effectivePlan: 'pro', source: 'paid', allowance: 1200 });

// Grandfathering: legacy paid shapes stay entitled
check('active, no end date (legacy unlock)', { plan: 'standard', subscription_status: 'active' },
  { entitled: true, effectivePlan: 'standard', source: 'paid_legacy_no_end_date', allowance: 400 });
check('plan only in metadata', { subscription_status: 'active', subscription_end_date: days(5), metadata: { plan: 'growth' } },
  { entitled: true, effectivePlan: 'standard', source: 'paid', allowance: 400 });
check('active, ended 3d ago (renewal lag grace)', { plan: 'starter', subscription_status: 'active', subscription_end_date: days(-3) },
  { entitled: true, effectivePlan: 'starter', source: 'paid_grace_after_end', allowance: 100 });
check('active, ended 30d ago (lapsed)', { plan: 'starter', subscription_status: 'active', subscription_end_date: days(-30) },
  { entitled: false, effectivePlan: 'starter', source: 'none', allowance: 0 });

// Trial / grace = Growth-level, trial allowance
check('trial window', { plan: 'starter', subscription_status: 'trial', trial_end_date: days(9) },
  { entitled: true, effectivePlan: 'standard', source: 'trial', allowance: 150 });
check('trial status, start only', { subscription_status: 'trial', trial_start_date: days(-2) },
  { entitled: true, effectivePlan: 'standard', source: 'trial', allowance: 150 });
check('trial expired', { subscription_status: 'trial', trial_end_date: days(-1) },
  { entitled: false, source: 'none', allowance: 0 });
check('grace window', { subscription_status: 'expired', trial_end_date: days(-2), grace_end_date: days(1) },
  { entitled: true, effectivePlan: 'standard', source: 'grace', allowance: 150 });

// Lifetime / comped
check('lifetime flag', { plan: 'starter', lifetime_access: true },
  { entitled: true, effectivePlan: 'pro', source: 'lifetime', allowance: -1 });
check('comped email', { email: 'busmohq@gmail.com' },
  { entitled: true, effectivePlan: 'pro', source: 'comped', allowance: -1 });
check('lifetime standard stays standard', { plan: 'standard', metadata: { lifetimeAccess: true } },
  { entitled: true, effectivePlan: 'standard', source: 'lifetime', allowance: -1 });

// Not entitled shapes
check('empty row', {}, { entitled: false, source: 'none', allowance: 0 });
check('null row', null, { entitled: false, source: 'none', allowance: 0 });
check('pending payment', { plan: 'standard', subscription_status: 'pending_payment' },
  { entitled: false, source: 'none', allowance: 0 });
check('unknown plan string, active', { plan: 'gold', subscription_status: 'active', subscription_end_date: days(10) },
  { entitled: true, effectivePlan: 'starter', source: 'paid', allowance: 100 });

check('paid status variant', { plan: 'standard', subscription_status: 'paid', subscription_end_date: days(10) },
  { entitled: true, effectivePlan: 'standard', source: 'paid', allowance: 400 });
check('verify-only payer (metadata active + subscriptionEndsAt)', { plan: 'standard', subscription_status: 'expired', trial_end_date: days(-20), metadata: { subscriptionStatus: 'active', subscriptionEndsAt: days(15) } },
  { entitled: true, effectivePlan: 'standard', source: 'paid', allowance: 400 });
check('lifetime plan string (legacy script)', { plan: 'lifetime' },
  { entitled: true, effectivePlan: 'pro', source: 'lifetime', allowance: -1 });
check('display plan name', { plan: 'Busmo Scale', subscription_status: 'active', subscription_end_date: days(10) },
  { entitled: true, effectivePlan: 'pro', source: 'paid', allowance: 1200 });
check('all-null recent account (pre-bootstrap)', { created_at: days(-2) },
  { entitled: true, effectivePlan: 'standard', source: 'trial', allowance: 150 });
check('all-null old account', { created_at: days(-90) },
  { entitled: false, source: 'none', allowance: 0 });

// canAccess matrix
const starter = resolveEntitlement({ plan: 'starter', subscription_status: 'active', subscription_end_date: days(5) }, NOW);
const trial = resolveEntitlement({ subscription_status: 'trial', trial_end_date: days(5) }, NOW);
const expired = resolveEntitlement({ subscription_status: 'expired', trial_end_date: days(-5) }, NOW);
for (const [name, got, want] of [
  ['starter can starter', canAccess(starter, 'starter'), true],
  ['starter cannot growth (payroll/builder)', canAccess(starter, 'standard'), false],
  ['trial can growth', canAccess(trial, 'standard'), true],
  ['trial cannot business', canAccess(trial, 'pro'), false],
  ['expired cannot starter', canAccess(expired, 'starter'), false],
  ['allowance period', allowancePeriod(NOW), '2026-12'],
]) {
  const ok = got === want;
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', name, got, ok ? '' : `want ${want}`);
}

// Simulated wallet debit order (allowance -> trial -> purchased),
// mirroring mo_credits_debit_metered; SQL is the enforcement, this pins
// the intended arithmetic incl. exhaustion + idempotent retry.
function simulateDebit(wallet, amount, seenKeys, key) {
  if (seenKeys.has(key)) return { ok: true, duplicate: true, balance: balance(wallet) };
  if (balance(wallet) < amount) return { ok: false, error: 'insufficient_credits', balance: balance(wallet) };
  const useA = Math.min(amount, wallet.allowanceGranted - wallet.allowanceUsed);
  const useT = Math.min(amount - useA, wallet.trialGranted - wallet.trialUsed);
  const useP = amount - useA - useT;
  wallet.allowanceUsed += useA; wallet.trialUsed += useT; wallet.purchasedUsed += useP;
  seenKeys.add(key);
  return { ok: true, balance: balance(wallet), from: [useA, useT, useP] };
}
const balance = (w) =>
  (w.allowanceGranted - w.allowanceUsed) + (w.trialGranted - w.trialUsed) + (w.purchasedGranted - w.purchasedUsed);
const w = { allowanceGranted: 100, allowanceUsed: 99, trialGranted: 100, trialUsed: 100, purchasedGranted: 1000, purchasedUsed: 0 };
const seen = new Set();
let r = simulateDebit(w, 3, seen, 'ask_mo:req-1'); // 1 allowance + 2 purchased
console.log(r.ok && r.from.join() === '1,0,2' && r.balance === 998 ? 'PASS' : 'FAIL', 'debit order allowance->purchased', JSON.stringify(r));
if (!(r.ok && r.balance === 998)) fail++;
r = simulateDebit(w, 3, seen, 'ask_mo:req-1'); // retry: no double charge
console.log(r.duplicate && r.balance === 998 ? 'PASS' : 'FAIL', 'idempotent retry', JSON.stringify(r));
if (!r.duplicate) fail++;
r = simulateDebit(w, 9999, seen, 'ask_mo:req-2'); // exhaustion
console.log(!r.ok && r.error === 'insufficient_credits' ? 'PASS' : 'FAIL', 'exhaustion 402', JSON.stringify(r));
if (r.ok) fail++;

console.log(fail ? `\n${fail} FAILURES` : '\nALL PASS');
process.exit(fail ? 1 : 0);
