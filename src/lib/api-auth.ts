import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase-server';

/**
 * Shared server-side auth for API routes.
 *
 * The browser client is cookie-based (@supabase/ssr), and some callers also
 * send a Bearer access token. Accept either — never trust userId/businessId
 * supplied in a request body.
 */
export async function getRequestUser(
  req: NextRequest
): Promise<{ id: string; email: string | null } | null> {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (token && token.includes('.') && url && anon) {
    try {
      const client = createClient(url, anon, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client.auth.getUser(token);
      if (!error && data.user) {
        return { id: data.user.id, email: data.user.email ?? null };
      }
    } catch {
      /* fall through to cookie session */
    }
  }

  try {
    const { createSupabaseServerClient } = await import('@/lib/supabase-ssr');
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) return { id: user.id, email: user.email ?? null };
  } catch {
    /* no cookie session */
  }

  return null;
}

/** Owner of the business (not staff). Used for staff creation, payroll, links. */
export async function isBusinessOwner(
  userId: string,
  businessId: string
): Promise<boolean> {
  if (!userId || !businessId) return false;
  if (businessId === userId) return true;
  const admin = getSupabaseAdmin();

  const { data: biz } = await admin
    .from('businesses')
    .select('id, owner_id')
    .eq('id', businessId)
    .maybeSingle();
  if (biz && String((biz as any).owner_id) === String(userId)) return true;

  const { data: profile } = await admin
    .from('users')
    .select('business_id, role')
    .eq('id', userId)
    .maybeSingle();
  const role = String((profile as any)?.role || '').toLowerCase();
  if (['admin', 'superadmin'].includes(role)) return true;
  if (
    profile &&
    String((profile as any).business_id) === String(businessId) &&
    ['owner', 'admin', 'superadmin', ''].includes(role)
  ) {
    // Legacy owner rows sometimes have no role set; staff rows carry a
    // staff-ish role, so an empty/owner role on the business is the owner.
    return true;
  }
  return false;
}

/** Any member of the business (owner or staff on the roster). */
export async function hasBusinessAccess(
  userId: string,
  businessId: string
): Promise<boolean> {
  if (await isBusinessOwner(userId, businessId)) return true;
  const admin = getSupabaseAdmin();
  const { data: profile } = await admin
    .from('users')
    .select('business_id')
    .eq('id', userId)
    .maybeSingle();
  if (profile && String((profile as any).business_id) === String(businessId)) {
    return true;
  }
  try {
    const { data: staffRow } = await admin
      .from('staff')
      .select('id, status')
      .eq('business_id', businessId)
      .or(`user_id.eq.${userId},id.eq.${userId}`)
      .limit(1)
      .maybeSingle();
    if (staffRow) {
      const status = String((staffRow as any).status || '').toLowerCase();
      if (!['removed', 'banned', 'inactive', 'suspended'].includes(status)) {
        return true;
      }
    }
  } catch {
    /* staff table shape may differ */
  }
  return false;
}

/** Simple in-memory per-IP rate limit (per instance; a floor, not a quota). */
const buckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(
  req: NextRequest,
  key: string,
  limit: number,
  windowMs: number
): boolean {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
  const bucketKey = `${key}:${ip}`;
  const now = Date.now();
  const bucket = buckets.get(bucketKey);
  if (!bucket || now > bucket.resetAt) {
    buckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}
