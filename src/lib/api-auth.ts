import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  resolveMembership,
  type MembershipResult,
  type MembershipStaffRow,
} from '@/lib/staff-membership';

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

export interface BusinessMembership extends MembershipResult {
  /** Caller's public.users row (subset), when present. */
  profile: {
    business_id: string | null;
    role: string | null;
    status: string | null;
    name?: string | null;
    full_name?: string | null;
    firebase_uid?: string | null;
  } | null;
  /** Matching staff rows for this business (active or removed). */
  staffRows: MembershipStaffRow[];
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve business membership from DB rows only (audit criticals #3/#5):
 * businesses.owner_id, users.business_id, active staff row. Never reads
 * auth user_metadata. Removed/inactive staff are denied even if
 * users.business_id is stale. See src/lib/staff-membership.ts.
 */
export async function getBusinessMembership(
  userId: string,
  businessId: string
): Promise<BusinessMembership> {
  const denied: BusinessMembership = {
    allowed: false,
    role: null,
    via: null,
    profile: null,
    staffRows: [],
  };
  if (!userId || !businessId) return denied;
  const admin = getSupabaseAdmin();

  const [{ data: biz }, { data: profile }] = await Promise.all([
    admin
      .from('businesses')
      .select('id, owner_id')
      .eq('id', businessId)
      .maybeSingle(),
    admin
      .from('users')
      .select('business_id, role, status, full_name, firebase_uid')
      .eq('id', userId)
      .maybeSingle(),
  ]);

  let staffRows: MembershipStaffRow[] = [];
  try {
    const base = admin
      .from('staff')
      .select('id, user_id, status, active, role, name')
      .eq('business_id', businessId);
    const { data, error } = UUID_RE.test(userId)
      ? await base.or(`user_id.eq.${userId},id.eq.${userId}`)
      : await base.eq('id', userId);
    if (!error && data) staffRows = data as MembershipStaffRow[];
  } catch {
    /* staff table shape may differ; other DB sources still apply */
  }

  const result = resolveMembership({
    userId,
    businessId,
    businessExists: !!biz,
    businessOwnerId: (biz as any)?.owner_id ?? null,
    profile: profile
      ? {
          business_id: (profile as any).business_id ?? null,
          role: (profile as any).role ?? null,
          status: (profile as any).status ?? null,
        }
      : null,
    staffRows,
  });

  return {
    ...result,
    profile: profile
      ? {
          business_id: (profile as any).business_id ?? null,
          role: (profile as any).role ?? null,
          status: (profile as any).status ?? null,
          full_name: (profile as any).full_name ?? null,
          firebase_uid: (profile as any).firebase_uid ?? null,
        }
      : null,
    staffRows,
  };
}

/** Owner of the business (not staff). Used for staff creation, payroll, links. */
export async function isBusinessOwner(
  userId: string,
  businessId: string
): Promise<boolean> {
  const m = await getBusinessMembership(userId, businessId);
  return m.allowed && m.role === 'owner';
}

/** Any member of the business (owner or active staff on the roster). */
export async function hasBusinessAccess(
  userId: string,
  businessId: string
): Promise<boolean> {
  const m = await getBusinessMembership(userId, businessId);
  return m.allowed;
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
