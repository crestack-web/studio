/**
 * Cash runway calculation for the owner dashboard.
 *
 * Runway = cash on hand / average daily net cash burn.
 * Never fabricates a numeric runway (no `999` sentinel): when the business is
 * cash-flow positive or there isn't enough data, status explains why instead.
 */

export const RUNWAY_WINDOW_DAYS = 90;
export const RUNWAY_DISPLAY_CAP_DAYS = 365;
const DAY_MS = 86_400_000;

const INFLOW_TYPES = new Set([
  'money_in',
  'in',
  'inflow',
  'deposit',
  'sale',
  'credit',
]);

export type RunwayStatus = 'ok' | 'long' | 'positive' | 'zero' | 'no_data';
export type RunwayBasis = 'bank_transactions' | 'sales_expenses' | 'none';

export interface CashRunwayResult {
  status: RunwayStatus;
  /** Exact day estimate when burning cash; null for positive / no-data states. */
  days: number | null;
  /** Display value, capped at RUNWAY_DISPLAY_CAP_DAYS. */
  displayDays: number | null;
  capped: boolean;
  cashBalance: number | null;
  dailyNetBurn: number | null;
  basis: RunwayBasis;
}

export interface DailyNetBurnResult {
  dailyNetBurn: number | null;
  basis: RunwayBasis;
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toTimestampMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const t = Date.parse(raw);
    return Number.isNaN(t) ? null : t;
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        const t = d?.getTime?.();
        return typeof t === 'number' && Number.isFinite(t) ? t : null;
      } catch {
        return null;
      }
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000 + (num(obj.nanoseconds) / 1_000_000);
    }
  }
  return null;
}

function recordTimestamp(row: any): number | null {
  return toTimestampMs(row?.createdAt ?? row?.created_at ?? row?.date ?? row?.entryDate);
}

function isInWindow(ms: number | null, cutoffMs: number, nowMs: number): boolean {
  return ms != null && ms >= cutoffMs && ms <= nowMs + DAY_MS;
}

function observedSpanDays(timestamps: number[], nowMs: number, windowDays: number): number {
  const oldest = Math.min(...timestamps, nowMs);
  const span = (nowMs - oldest) / DAY_MS;
  return Math.max(1, Math.min(windowDays, span));
}

/** Treat `money_in` / `in` / `inflow` / `deposit` / `sale` / `credit` as cash in, everything else as cash out. */
function isBankInflow(row: any): boolean {
  return INFLOW_TYPES.has(String(row?.type || '').trim().toLowerCase());
}

function cashCollectedFromSale(row: any): number {
  const total = num(row?.totalRevenue ?? row?.total ?? row?.totalAmount);
  const breakdown = row?.paymentBreakdown ?? row?.payment_breakdown;
  if (!Array.isArray(breakdown) || breakdown.length === 0) return Math.max(0, total);

  return breakdown.reduce((sum: number, part: any) => {
    const method = String(part?.method || '').toLowerCase();
    const isCredit = method === 'credit';
    if (isCredit && part?.received !== true) return sum;
    return sum + Math.max(0, num(part?.amount));
  }, 0);
}

function stockCostOfSale(row: any): number {
  const items = row?.products ?? row?.items;
  if (!Array.isArray(items) || items.length === 0) return 0;
  return items.reduce((sum: number, item: any) => {
    const cost = num(item?.costPrice ?? item?.cost);
    const qty = num(item?.quantity || 1);
    return sum + Math.max(0, cost) * Math.max(0, qty);
  }, 0);
}

/**
 * Cash on hand from the canonical wallet model (bank account balances).
 * Falls back to the most recent `balanceAfter` on a bank transaction.
 * Returns null when no balance source exists — never guesses with period profit.
 */
export function deriveCashOnHand(
  bankAccounts: any[] = [],
  bankTransactions: any[] = [],
  now: Date = new Date()
): number | null {
  const active = bankAccounts.filter((a) => a?.isActive !== false && a?.is_active !== false);
  if (active.length > 0) {
    const balance = active.reduce(
      (sum: number, a: any) => sum + num(a?.currentBalance ?? a?.current_balance ?? a?.balance),
      0
    );
    return Number.isFinite(balance) ? balance : null;
  }

  const nowMs = now.getTime();
  let latestMs = -1;
  let latestBalance: number | null = null;
  for (const tx of bankTransactions) {
    if (tx?.balanceAfter == null && tx?.balance_after == null) continue;
    const ms = recordTimestamp(tx);
    if (ms == null || ms > nowMs + DAY_MS) continue;
    if (ms >= latestMs) {
      latestMs = ms;
      latestBalance = num(tx?.balanceAfter ?? tx?.balance_after);
    }
  }
  return latestBalance;
}

/**
 * Average daily net cash burn over the trailing window:
 *   (cash out - cash in) / observed days.
 * A negative result means cash inflows exceed outflows (cash-flow positive).
 */
export function deriveDailyNetBurn(
  bankTransactions: any[] = [],
  sales: any[] = [],
  expenses: any[] = [],
  now: Date = new Date(),
  windowDays: number = RUNWAY_WINDOW_DAYS
): DailyNetBurnResult {
  const nowMs = now.getTime();
  const cutoffMs = nowMs - windowDays * DAY_MS;

  const bankRows = bankTransactions.filter((row) => {
    const amount = num(row?.amount);
    return amount > 0 && isInWindow(recordTimestamp(row), cutoffMs, nowMs);
  });

  if (bankRows.length > 0) {
    let inflow = 0;
    let outflow = 0;
    const timestamps: number[] = [];
    for (const row of bankRows) {
      const amount = num(row.amount);
      if (isBankInflow(row)) inflow += amount;
      else outflow += amount;
      const ms = recordTimestamp(row);
      if (ms != null) timestamps.push(ms);
    }
    const span = observedSpanDays(timestamps, nowMs, windowDays);
    const dailyNetBurn = (outflow - inflow) / span;
    return Number.isFinite(dailyNetBurn)
      ? { dailyNetBurn, basis: 'bank_transactions' }
      : { dailyNetBurn: null, basis: 'none' };
  }

  const saleRows = sales.filter((row) => isInWindow(recordTimestamp(row), cutoffMs, nowMs));
  const expenseRows = expenses.filter((row) => isInWindow(recordTimestamp(row), cutoffMs, nowMs));
  if (saleRows.length === 0 && expenseRows.length === 0) {
    return { dailyNetBurn: null, basis: 'none' };
  }

  const cashIn = saleRows.reduce((sum: number, row) => sum + cashCollectedFromSale(row), 0);
  const stockCost = saleRows.reduce((sum: number, row) => sum + stockCostOfSale(row), 0);
  const operatingOut = expenseRows.reduce((sum: number, row) => sum + Math.max(0, num(row?.amount)), 0);
  const timestamps = [...saleRows, ...expenseRows]
    .map(recordTimestamp)
    .filter((ms): ms is number => ms != null);
  const span = observedSpanDays(timestamps, nowMs, windowDays);
  const dailyNetBurn = (operatingOut + stockCost - cashIn) / span;

  return Number.isFinite(dailyNetBurn)
    ? { dailyNetBurn, basis: 'sales_expenses' }
    : { dailyNetBurn: null, basis: 'none' };
}

export function computeCashRunway(input: {
  cashBalance: number | null;
  dailyNetBurn: number | null;
  basis?: RunwayBasis;
}): CashRunwayResult {
  const { cashBalance, dailyNetBurn, basis = 'none' } = input;
  const base = {
    cashBalance,
    dailyNetBurn,
    basis,
    days: null,
    displayDays: null,
    capped: false,
  };

  if (cashBalance == null || !Number.isFinite(cashBalance) || dailyNetBurn == null || !Number.isFinite(dailyNetBurn)) {
    return { ...base, status: 'no_data' };
  }
  if (cashBalance <= 0) {
    return { ...base, status: 'zero', days: 0, displayDays: 0 };
  }
  if (dailyNetBurn <= 0) {
    return { ...base, status: 'positive' };
  }

  const days = Math.ceil(cashBalance / dailyNetBurn);
  if (!Number.isFinite(days)) return { ...base, status: 'no_data' };
  const capped = days > RUNWAY_DISPLAY_CAP_DAYS;
  return {
    ...base,
    status: capped ? 'long' : 'ok',
    days,
    displayDays: capped ? RUNWAY_DISPLAY_CAP_DAYS : days,
    capped,
  };
}
