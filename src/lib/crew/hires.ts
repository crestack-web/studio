/** Server storage for hired crew members (crew_hires). */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { sanitizeHire, MAX_HIRES, hireAgentId, type CrewHire } from './hires-shared';

const COLS = 'id, name, job_title, instructions, character_key, personality, template_key, status, created_at';

export async function listHires(businessId: string): Promise<{ available: boolean; hires: CrewHire[] }> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from('crew_hires').select(COLS).eq('business_id', businessId).order('created_at');
  if (error) {
    console.warn('[crew] listHires', error.message);
    return { available: false, hires: [] };
  }
  return { available: true, hires: (data || []) as CrewHire[] };
}

export async function getHire(businessId: string, id: string): Promise<CrewHire | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin.from('crew_hires').select(COLS).eq('business_id', businessId).eq('id', id).maybeSingle();
  return (data || null) as CrewHire | null;
}

export async function createHire(businessId: string, userId: string, input: Record<string, unknown>): Promise<CrewHire> {
  const clean = sanitizeHire(input);
  const { available, hires } = await listHires(businessId);
  if (!available) throw new Error('Hiring is not set up yet (database update 0040 is missing).');
  if (hires.length >= MAX_HIRES) throw new Error(`You can have up to ${MAX_HIRES} hired crew members.`);
  if (hires.some((h) => h.name.toLowerCase() === clean.name.toLowerCase()))
    throw new Error(`You already have a crew member called ${clean.name}.`);
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_hires')
    .insert({ ...clean, business_id: businessId, created_by: userId })
    .select(COLS)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as CrewHire;
}

export async function updateHire(businessId: string, id: string, input: Record<string, unknown>): Promise<CrewHire> {
  const current = await getHire(businessId, id);
  if (!current) throw new Error('Crew member not found.');
  const clean = sanitizeHire({
    name: input.name ?? current.name,
    jobTitle: input.jobTitle ?? current.job_title,
    instructions: input.instructions ?? current.instructions,
    characterKey: input.characterKey !== undefined ? input.characterKey : current.character_key,
    personality: input.personality !== undefined ? input.personality : current.personality,
    templateKey: current.template_key,
  });
  const status = input.status === 'paused' || input.status === 'active' ? input.status : current.status;
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_hires')
    .update({ ...clean, status, updated_at: new Date().toISOString() })
    .eq('business_id', businessId)
    .eq('id', id)
    .select(COLS)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as CrewHire;
}

/** Removes the hire and any routines it runs. Chat history stays. */
export async function deleteHire(businessId: string, id: string) {
  const admin = getSupabaseAdmin();
  await admin.from('crew_routines').delete().eq('business_id', businessId).eq('agent_id', hireAgentId(id));
  const { error } = await admin.from('crew_hires').delete().eq('business_id', businessId).eq('id', id);
  if (error) throw new Error(error.message);
}
