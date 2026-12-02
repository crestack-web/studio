/** Daily caps on paid crew tools (images, web searches) per business. */
import { getSupabaseAdmin } from '@/lib/supabase-server';

export type QuotaKind = 'image' | 'search';

export function dailyLimit(kind: QuotaKind): number {
  const raw = kind === 'image' ? process.env.CREW_DAILY_IMAGES : process.env.CREW_DAILY_SEARCHES;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : kind === 'image' ? 25 : 80;
}

/** Counts one use. Returns ok=false once today's limit is reached. Fails open if the table is missing. */
export async function useQuota(businessId: string, kind: QuotaKind): Promise<{ ok: boolean; limit: number; used: number }> {
  const limit = dailyLimit(kind);
  const day = new Date().toISOString().slice(0, 10);
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.from('crew_usage').select('count').eq('business_id', businessId).eq('day', day).eq('kind', kind).maybeSingle();
    if (error) return { ok: true, limit, used: 0 };
    const used = Number(data?.count || 0);
    if (used >= limit) return { ok: false, limit, used };
    await admin.from('crew_usage').upsert({ business_id: businessId, day, kind, count: used + 1 }, { onConflict: 'business_id,day,kind' });
    return { ok: true, limit, used: used + 1 };
  } catch {
    return { ok: true, limit, used: 0 };
  }
}
