import { getSupabaseAdmin } from '@/lib/supabase-server';

/**
 * Single source of truth for the business type Ask MO talks about.
 *
 * Why this exists: the owner dashboard (Sidebar) reads the category from the
 * owner's `users.metadata` first and lets "restaurant" win over generic
 * values, while Ask MO used to read only `businesses.category` — and via a
 * query that also selected a non-existent `type` column, so it silently
 * failed and fell back to whatever the browser sent. A restaurant whose
 * business row still said "supermarket"/"retail" from onboarding was then
 * described to MO as a supermarket. This resolver mirrors the dashboard's
 * rules on the server so both always agree.
 */

const CANONICAL_IDS = [
  'retail', 'restaurant', 'grocery', 'fashion', 'electronics', 'manufacturing',
  'services', 'pharmacy', 'supermarket', 'cafe', 'wholesale', 'distributor',
  'healthcare', 'education', 'jobs', 'recycling_material_collection', 'other',
];

const LABELS: Record<string, string> = {
  retail: 'Retail shop',
  restaurant: 'Restaurant',
  grocery: 'Grocery store',
  fashion: 'Fashion',
  electronics: 'Electronics',
  manufacturing: 'Manufacturing',
  services: 'Services',
  pharmacy: 'Pharmacy',
  supermarket: 'Supermarket',
  cafe: 'Cafe',
  wholesale: 'Wholesale',
  distributor: 'Distributor',
  healthcare: 'Healthcare',
  education: 'Education',
  jobs: 'Jobs & Projects',
  recycling_material_collection: 'Recycling & Material Collection',
  other: 'Business',
};

export function normalizeBusinessCategoryId(raw?: unknown): string {
  if (raw == null) return 'other';
  const v = String(raw).trim().toLowerCase();
  if (!v) return 'other';
  if (CANONICAL_IDS.includes(v)) return v;
  if (
    v.includes('restaurant') ||
    v.includes('resturant') ||
    v.includes('restuarant') ||
    v.includes('food service') ||
    v.includes('catering') ||
    v.includes('eatery') ||
    v.includes('bistro') ||
    v.includes('buka') ||
    v === 'food' ||
    v.includes('food &')
  ) {
    return 'restaurant';
  }
  if (v.includes('cafe') || v.includes('café') || v.includes('coffee')) return 'cafe';
  if (
    v.includes('recycling') ||
    v.includes('material_collection') ||
    v.includes('material collection') ||
    v.includes('pet collection')
  ) {
    return 'recycling_material_collection';
  }
  if (v === 'jobs' || v.includes('jobs &') || v.includes('jobs and projects')) return 'jobs';
  if (v.includes('super') && v.includes('market')) return 'supermarket';
  if (v.includes('grocery')) return 'grocery';
  if (v.includes('pharma')) return 'pharmacy';
  if (v.includes('wholesale')) return 'wholesale';
  if (v.includes('distribut')) return 'distributor';
  if (v.includes('manufactur')) return 'manufacturing';
  if (v.includes('fashion')) return 'fashion';
  if (v.includes('electronic')) return 'electronics';
  if (v.includes('service')) return 'services';
  if (v.includes('health')) return 'healthcare';
  if (v.includes('educat')) return 'education';
  if (v.includes('retail')) return 'retail';
  return 'other';
}

export function businessCategoryLabel(id: string): string {
  return LABELS[id] || LABELS.other;
}

function metaOf(row: any): Record<string, any> {
  const m = row?.metadata;
  return m && typeof m === 'object' && !Array.isArray(m) ? (m as Record<string, any>) : {};
}

/** Same precedence the owner dashboard sidebar uses. */
function pickCategory(candidates: string[]): string {
  const normalized = candidates.map(normalizeBusinessCategoryId);
  for (const special of ['recycling_material_collection', 'jobs', 'restaurant', 'cafe']) {
    if (normalized.includes(special)) return special;
  }
  return normalized.find((c) => c !== 'other') || 'other';
}

export type ResolvedBusinessCategory = {
  id: string;
  label: string;
  source: string;
};

export async function resolveAskMoBusinessCategory(
  businessId: string | null | undefined,
  opts: { userId?: string | null; clientHint?: string | null } = {}
): Promise<ResolvedBusinessCategory> {
  const userCandidates: string[] = [];
  const bizCandidates: string[] = [];
  const push = (list: string[], v: unknown) => {
    if (v == null) return;
    const s = String(v).trim();
    if (s) list.push(s);
  };

  if (businessId) {
    try {
      const sb = getSupabaseAdmin();
      // Only columns that exist on public.businesses (migration 0001).
      const { data: biz, error: bizErr } = await sb
        .from('businesses')
        .select('owner_id, category, industry, metadata')
        .eq('id', businessId)
        .maybeSingle();
      if (bizErr) console.warn('[Ask MO] business category query failed:', bizErr.message);

      // The owner's onboarding / settings choice lives on the users row; the
      // business id equals the owner's user id for owner-created businesses.
      const ownerIds = Array.from(
        new Set([(biz as any)?.owner_id, businessId, opts.userId].filter(Boolean).map(String))
      );
      if (ownerIds.length) {
        const { data: users, error: uErr } = await sb
          .from('users')
          .select('id, metadata')
          .in('id', ownerIds);
        if (uErr) console.warn('[Ask MO] owner category query failed:', uErr.message);
        // Owner first, then the caller.
        const ordered = [...(users || [])].sort(
          (a: any, b: any) => ownerIds.indexOf(String(a.id)) - ownerIds.indexOf(String(b.id))
        );
        for (const u of ordered) {
          const m = metaOf(u);
          push(userCandidates, m.selectedCategory);
          push(userCandidates, m.category);
          push(userCandidates, m.businessCategory);
          push(userCandidates, m.categoryLabel);
          push(userCandidates, m.businessType);
        }
      }

      if (biz) {
        const m = metaOf(biz);
        push(bizCandidates, m.selectedCategory);
        push(bizCandidates, m.category);
        push(bizCandidates, (biz as any).category);
        push(bizCandidates, m.categoryLabel);
        push(bizCandidates, m.businessType);
        push(bizCandidates, m.businessCategory);
        push(bizCandidates, (biz as any).industry);
      }

      const all = [...userCandidates, ...bizCandidates];
      let id = pickCategory(all);

      // Dashboard rule: dish / ingredient products mean a food business.
      if (!['recycling_material_collection', 'jobs', 'restaurant', 'cafe'].includes(id)) {
        const { data: products } = await sb
          .from('products')
          .select('category, metadata')
          .eq('business_id', businessId)
          .limit(40);
        const food = (products || []).some((p: any) => {
          const m = metaOf(p);
          const pt = String(m.productType || m.product_type || '').toLowerCase();
          return (
            pt === 'dish' ||
            pt === 'ingredient' ||
            normalizeBusinessCategoryId(p.category) === 'restaurant' ||
            normalizeBusinessCategoryId(m.category) === 'restaurant'
          );
        });
        if (food) id = 'restaurant';
      }

      if (id !== 'other' || all.length) {
        return {
          id,
          label: businessCategoryLabel(id),
          source: userCandidates.length ? 'owner_profile' : 'business_record',
        };
      }
    } catch (e: any) {
      console.warn('[Ask MO] category resolve failed:', e?.message || e);
    }
  }

  const hinted = normalizeBusinessCategoryId(opts.clientHint);
  const id = hinted === 'other' && !opts.clientHint ? 'retail' : hinted;
  return { id, label: businessCategoryLabel(id), source: 'client_hint' };
}
