import { getSupabaseAdmin } from '@/lib/supabase-server';

export type MoBusinessContext = {
  products: Array<{
    id: string;
    name: string;
    price: number;
    cost: number;
    stock: number;
    productType: string;
    category?: string;
  }>;
  sellable: Array<{ name: string; price: number; stock: number; productType: string }>;
  ingredients: Array<{ name: string; stock: number }>;
  todaySales: number;
  todayProfit: number;
  todayTx: number;
  yesterdaySales: number;
  yesterdayProfit: number;
  yesterdayTx: number;
  last7DaysSales: number;
  last7DaysTx: number;
  lastSaleAt: string | null;
  timeZone: string;
  topItemsYesterday: Array<{ name: string; quantity: number; revenue: number }>;
  topItemsToday: Array<{ name: string; quantity: number; revenue: number }>;
  lowStock: Array<{ name: string; stock: number }>;
  outOfStock: Array<{ name: string }>;
  catalogNames: string[];
};

function num(v: unknown, d = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

const DEFAULT_TZ = 'Africa/Lagos';

/** Use the owner's IANA zone when valid; servers run in UTC, so "today"
 *  must be the business's day, not the server's. */
export function resolveTimeZone(tz?: unknown): string {
  if (typeof tz === 'string' && tz.length < 64) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return tz;
    } catch {
      /* fall through */
    }
  }
  return DEFAULT_TZ;
}

/** Milliseconds the zone is ahead of UTC at instant `at`. */
function tzOffsetMs(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(at));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
  return asUtc - Math.floor(at / 1000) * 1000;
}

/** Start/end of a calendar day in `tz`, `offsetDays` from today. */
function dayBounds(offsetDays: number, tz: string = DEFAULT_TZ) {
  const now = Date.now();
  const local = new Date(now + tzOffsetMs(tz, now));
  const midnightGuess = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + offsetDays);
  const startMs = midnightGuess - tzOffsetMs(tz, midnightGuess);
  const nextGuess = midnightGuess + 24 * 60 * 60 * 1000;
  const endMs = nextGuess - tzOffsetMs(tz, nextGuess);
  return { start: new Date(startMs), end: new Date(endMs) };
}

const NON_REVENUE_STATUSES = new Set(['void', 'voided', 'cancelled', 'canceled', 'deleted', 'failed', 'refunded_full']);

/** Ground MO on real Supabase inventory + sales. */
export async function loadMoBusinessContext(
  businessId: string,
  opts: { timeZone?: string } = {}
): Promise<MoBusinessContext | null> {
  const timeZone = resolveTimeZone(opts.timeZone);
  if (!businessId) return null;
  try {
    const sb = getSupabaseAdmin();
    const { data: productRows } = await sb
      .from('products')
      .select('id, name, price, cost, stock_level, status, metadata, category')
      .eq('business_id', businessId)
      .limit(500);

    const products = (productRows || [])
      .filter((r: any) => {
        const st = String(r.status || '').toLowerCase();
        return !['inactive', 'archived', 'deleted', 'draft'].includes(st);
      })
      .map((r: any) => {
        const meta =
          r.metadata && typeof r.metadata === 'object' ? (r.metadata as any) : {};
        const productType = String(
          meta.productType || meta.product_type || r.category || 'product'
        ).toLowerCase();
        return {
          id: r.id,
          name: String(r.name || 'Unnamed'),
          price: num(r.price),
          cost: num(r.cost),
          stock: num(r.stock_level),
          productType,
          category: r.category || undefined,
        };
      });

    const sellable = products
      .filter((p) => p.productType !== 'ingredient')
      .map((p) => ({
        name: p.name,
        price: p.price,
        stock: p.stock,
        productType: p.productType,
      }));
    const ingredients = products
      .filter((p) => p.productType === 'ingredient')
      .map((p) => ({ name: p.name, stock: p.stock }));

    const lowStock = products
      .filter((p) => p.stock > 0 && p.stock <= 10)
      .map((p) => ({ name: p.name, stock: p.stock }));
    const outOfStock = products
      .filter((p) => p.stock <= 0)
      .map((p) => ({ name: p.name }));

    const today = dayBounds(0, timeZone);
    const yday = dayBounds(-1, timeZone);
    const week = dayBounds(-6, timeZone);

    // select('*'): the sales table has no `total`/`products` columns, and
    // naming them made PostgREST reject the whole query, so MO always saw
    // ₦0 for today and yesterday even when sales existed.
    const { data: salesRows, error: salesErr } = await sb
      .from('sales')
      .select('*')
      .eq('business_id', businessId)
      .gte('created_at', week.start.toISOString())
      .order('created_at', { ascending: false })
      .limit(2000);
    if (salesErr) console.error('[loadMoBusinessContext] sales query failed', salesErr.message);

    let todaySales = 0;
    let todayProfit = 0;
    let todayTx = 0;
    let yesterdaySales = 0;
    let yesterdayProfit = 0;
    let yesterdayTx = 0;
    let last7DaysSales = 0;
    let last7DaysTx = 0;
    let lastSaleAt: string | null = null;
    const itemAgg: Record<string, { name: string; quantity: number; revenue: number }> = {};
    const ydayAgg: Record<string, { name: string; quantity: number; revenue: number }> = {};
    const addItems = (agg: typeof itemAgg, items: any[]) => {
      for (const it of items) {
        const name = String(it?.name || it?.productName || 'Item');
        const qty = num(it?.quantity, 1);
        const rev = num(it?.total) || num(it?.price) * qty || 0;
        if (!agg[name]) agg[name] = { name, quantity: 0, revenue: 0 };
        agg[name].quantity += qty;
        agg[name].revenue += rev;
      }
    };

    for (const row of (salesRows || []) as any[]) {
      if (NON_REVENUE_STATUSES.has(String(row.status || '').toLowerCase())) continue;
      const created = row.created_at ? new Date(row.created_at) : null;
      if (!created || isNaN(created.getTime())) continue;
      const meta =
        row.metadata && typeof row.metadata === 'object' ? (row.metadata as any) : {};
      const amount =
        num(row.total_revenue) ||
        num(row.total_amount) ||
        num(row.total) ||
        num(meta.totalRevenue) ||
        num(meta.total) ||
        0;
      const profit = num(row.profit) || num(meta.profit) || 0;
      const items = Array.isArray(row.items) && row.items.length
        ? row.items
        : Array.isArray(row.products)
          ? row.products
          : Array.isArray(meta.products)
            ? meta.products
            : Array.isArray(meta.items)
              ? meta.items
              : [];

      if (!lastSaleAt) lastSaleAt = created.toISOString();
      last7DaysSales += amount;
      last7DaysTx += 1;

      if (created >= today.start && created < today.end) {
        todaySales += amount;
        todayProfit += profit;
        todayTx += 1;
        addItems(itemAgg, items as any[]);
      } else if (created >= yday.start && created < yday.end) {
        yesterdaySales += amount;
        yesterdayProfit += profit;
        yesterdayTx += 1;
        addItems(ydayAgg, items as any[]);
      }
    }

    const topItemsToday = Object.values(itemAgg)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
    const topItemsYesterday = Object.values(ydayAgg)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);

    return {
      products,
      sellable,
      ingredients,
      todaySales,
      todayProfit,
      todayTx,
      yesterdaySales,
      yesterdayProfit,
      yesterdayTx,
      last7DaysSales,
      last7DaysTx,
      lastSaleAt,
      timeZone,
      topItemsYesterday,
      topItemsToday,
      lowStock,
      outOfStock,
      catalogNames: products.map((p) => p.name),
    };
  } catch (e) {
    console.error('[loadMoBusinessContext]', e);
    return null;
  }
}

export function formatMoBusinessContextForPrompt(ctx: MoBusinessContext): string {
  const sellableLines =
    ctx.sellable.length === 0
      ? '- (no sellable dishes/products in catalog)'
      : ctx.sellable
          .slice(0, 40)
          .map(
            (p) =>
              `- ${p.name} | price ₦${p.price} | stock ${p.stock} | type ${p.productType}`
          )
          .join('\n');
  const ingredientLines =
    ctx.ingredients.length === 0
      ? '- (no ingredients listed)'
      : ctx.ingredients
          .slice(0, 40)
          .map((p) => `- ${p.name} | stock ${p.stock}`)
          .join('\n');
  const topLines =
    ctx.topItemsToday.length === 0
      ? '- (no line items recorded on sales today)'
      : ctx.topItemsToday
          .map(
            (i) =>
              `- ${i.name}: qty ${i.quantity}, revenue ₦${Math.round(i.revenue)}`
          )
          .join('\n');

  const ytdLines =
    ctx.topItemsYesterday.length === 0
      ? '- (no line items recorded on sales yesterday)'
      : ctx.topItemsYesterday
          .map((i) => `- ${i.name}: qty ${i.quantity}, revenue ₦${Math.round(i.revenue)}`)
          .join('\n');

  return [
    'LIVE BUSINESS DATA (source of truth — do not invent products or sales):',
    `Today sales: ₦${Math.round(ctx.todaySales)} | profit: ₦${Math.round(ctx.todayProfit)} | transactions: ${ctx.todayTx}`,
    `Yesterday sales: ₦${Math.round(ctx.yesterdaySales)} | profit: ₦${Math.round(ctx.yesterdayProfit)} | transactions: ${ctx.yesterdayTx}`,
    `Last 7 days (incl. today): ₦${Math.round(ctx.last7DaysSales)} across ${ctx.last7DaysTx} transactions`,
    `Most recent sale: ${ctx.lastSaleAt ? new Date(ctx.lastSaleAt).toLocaleString('en-GB', { timeZone: ctx.timeZone, dateStyle: 'medium', timeStyle: 'short' }) : 'none in the last 7 days'} (business time zone ${ctx.timeZone}; "today"/"yesterday" above use this zone)`,
    'Top items sold TODAY (from real sale lines only):',
    topLines,
    'Top items sold YESTERDAY:',
    ytdLines,
    'Sellable catalog (dishes/products only — NOT ingredients):',
    sellableLines,
    'Ingredients only (cannot be sold as finished dishes):',
    ingredientLines,
    ctx.lowStock.length
      ? `Low stock: ${ctx.lowStock.map((p) => `${p.name}(${p.stock})`).join(', ')}`
      : 'Low stock: none flagged',
    ctx.outOfStock.length
      ? `Out of stock: ${ctx.outOfStock.map((p) => p.name).join(', ')}`
      : 'Out of stock: none',
    'RULES:',
    '- Only name products/dishes that appear in the sellable catalog or top items list above.',
    '- Never invent dishes (e.g. fried rice) if they are not in catalog/sales lines.',
    '- Ingredients are inputs, not menu items — do not recommend selling an ingredient as a dish.',
    '- If catalog is empty or only ingredients exist, say so and suggest adding menu dishes in Products/Menu.',
    '- Prefer concrete next actions grounded in the numbers above.',
    '- These sales figures are live and override any older totals in the conversation or client summary. Never say "no sales" for a day whose figure above is above ₦0.',
  ].join('\n');
}
