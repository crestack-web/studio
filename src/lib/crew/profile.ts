/** Server storage for Crew onboarding answers (crew_profiles). */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { sanitizeProfile, type CrewProfile } from './profile-shared';

export async function getProfile(businessId: string): Promise<{ available: boolean; profile: CrewProfile | null }> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_profiles')
    .select('use_type, focus_areas, wanted_characters, privacy_ack_at, completed_at')
    .eq('business_id', businessId)
    .maybeSingle();
  if (error) {
    // Table missing (migration 0039 not applied) or other error: don't force onboarding.
    console.warn('[crew] getProfile', error.message);
    return { available: false, profile: null };
  }
  return { available: true, profile: (data || null) as CrewProfile | null };
}

export async function saveProfile(businessId: string, userId: string, input: Record<string, unknown>) {
  const clean = sanitizeProfile(input);
  const now = new Date().toISOString();
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_profiles')
    .upsert(
      { business_id: businessId, ...clean, privacy_ack_at: now, completed_at: now, updated_by: userId, updated_at: now },
      { onConflict: 'business_id' }
    )
    .select('use_type, focus_areas, wanted_characters, privacy_ack_at, completed_at')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as CrewProfile;
}
