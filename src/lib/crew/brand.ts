/** Brand kit storage (server). */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { cleanBrand, brandToText, type BrandKit } from './brand-shared';

export async function getBrand(businessId: string): Promise<{ available: boolean; brand: BrandKit }> {
  const { data, error } = await getSupabaseAdmin().from('crew_brand').select('data').eq('business_id', businessId).maybeSingle();
  if (error) return { available: false, brand: {} };
  return { available: true, brand: cleanBrand(data?.data || {}) };
}

export async function saveBrand(businessId: string, input: any): Promise<BrandKit> {
  const brand = cleanBrand(input);
  const { error } = await getSupabaseAdmin()
    .from('crew_brand')
    .upsert({ business_id: businessId, data: brand, updated_at: new Date().toISOString() }, { onConflict: 'business_id' });
  if (error) {
    if (/crew_brand/.test(error.message)) throw new Error('The brand kit needs database update 0046.');
    throw new Error(error.message);
  }
  return brand;
}

export async function brandForPrompt(businessId: string): Promise<string> {
  const { brand } = await getBrand(businessId).catch(() => ({ brand: {} as BrandKit }));
  return brandToText(brand);
}
