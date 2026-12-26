/**
 * Cash runway semantics.
 * Run: npx tsx src/app/owner/dashboard/cash-runway.test.ts
 */

import {
  computeCashRunway,
  deriveCashOnHand,
  deriveDailyNetBurn,
  RUNWAY_DISPLAY_CAP_DAYS,
} from './cash-runway';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

const now = new Date('2026-12-26T12:00:00.000Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

// 1. No fake 999 when cash-flow positive
const positive = computeCashRunway({ cashBalance: 500_000, dailyNetBurn: -2_000 });
assert(positive.status === 'positive' && positive.days === null && positive.displayDays === null, 'cash-flow positive has no numeric days');

// 2. No fake 999 when data is missing
const noData = computeCashRunway({ cashBalance: null, dailyNetBurn: 10_000 });
assert(noData.status === 'no_data' && noData.displayDays === null, 'missing balance yields no_data');

// 3. Zero/negative cash yields zero runway
const zero = computeCashRunway({ cashBalance: -500, dailyNetBurn: 10_000 });
assert(zero.status === 'zero' && zero.days === 0 && zero.displayDays === 0, 'negative cash yields 0');

// 4. Real burn divides cash on hand by daily net burn
const normal = computeCashRunway({ cashBalance: 100_000, dailyNetBurn: 2_500 });
assert(normal.status === 'ok' && normal.days === 40 && normal.displayDays === 40, '100k / 2.5k = 40 days');

// 5. Very long runway is capped, never 999
const long = computeCashRunway({ cashBalance: 10_000_000, dailyNetBurn: 100 });
assert(long.status === 'long' && long.capped && long.displayDays === RUNWAY_DISPLAY_CAP_DAYS, 'long runway capped');

// 6. Cash on hand comes from active bank accounts, not period profit
const cash = deriveCashOnHand(
  [
    { currentBalance: 120_000, isActive: true },
    { currentBalance: 30_000, isActive: false },
    { balance: 5_000, isActive: true },
  ],
  [],
  now
);
assert(cash === 125_000, `active balances only, got ${cash}`);
assert(deriveCashOnHand([], [], now) === null, 'no wallet/balance source => null');

// 7. Bank transactions are the canonical cash ledger
const bankBurn = deriveDailyNetBurn(
  [
    { amount: 30_000, type: 'money_in', createdAt: daysAgo(10) },
    { amount: 50_000, type: 'money_out', createdAt: daysAgo(10) },
    { amount: 40_000, type: 'money_out', createdAt: daysAgo(0) },
  ],
  [],
  [],
  now
);
assert(bankBurn.basis === 'bank_transactions', 'uses bank ledger');
assert(Math.abs((bankBurn.dailyNetBurn ?? 0) - (60_000 / 10)) < 0.01, `net burn 6k/day, got ${bankBurn.dailyNetBurn}`);

// 8. Credit sales are excluded from cash collected; COGS counts as cash needed to restock
const fallbackBurn = deriveDailyNetBurn(
  [],
  [
    {
      totalRevenue: 5_060,
      createdAt: daysAgo(10),
      paymentBreakdown: [
        { method: 'cash', amount: 5_000 },
        { method: 'credit', amount: 60, received: false },
      ],
      products: [{ price: 5_060, costPrice: 60, quantity: 1 }],
    },
  ],
  [{ amount: 10_000, createdAt: daysAgo(10) }],
  now
);
assert(fallbackBurn.basis === 'sales_expenses', 'uses sales/expenses fallback');
assert(Math.abs((fallbackBurn.dailyNetBurn ?? 0) - 506) < 0.01, `out 10,060 - in 5,000 = 5,060 / 10d = 506/day, got ${fallbackBurn.dailyNetBurn}`);

// 9. Combined pipeline: 125k cash, 506/day burn => 248 days (ceil)
const pipeline = computeCashRunway({
  cashBalance: deriveCashOnHand([{ currentBalance: 125_000 }], [], now),
  ...fallbackBurn,
});
assert(pipeline.status === 'ok' && pipeline.days === 248, `expected 248 days, got ${pipeline.days}`);

console.log('cash-runway.test.ts OK');
