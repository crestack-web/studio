/** Hired crew members per business (crew_team). Mo is always included. */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { CREW_AGENTS } from './agents';

export const DEFAULT_TEAM = ['tally', 'bin', 'ledger'];
const VALID = new Set(CREW_AGENTS.map((a) => a.id as string));

export async function listTeam(businessId: string): Promise<{ available: boolean; agentIds: string[] }> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from('crew_team').select('agent_id').eq('business_id', businessId);
  if (error) {
    // Migration 0043 not applied yet: everyone stays available.
    console.warn('[crew] listTeam', error.message);
    return { available: false, agentIds: CREW_AGENTS.map((a) => a.id) };
  }
  const ids = (data || []).map((r: any) => String(r.agent_id)).filter((id) => VALID.has(id));
  return { available: true, agentIds: ids.length ? ids : DEFAULT_TEAM };
}

export async function hireAgents(businessId: string, userId: string, agentIds: unknown) {
  const ids = Array.isArray(agentIds) ? Array.from(new Set(agentIds.map(String).filter((id) => VALID.has(id)))) : [];
  if (!ids.length) throw new Error('Choose at least one crew member.');
  const admin = getSupabaseAdmin();
  const { data: existing, error: readErr } = await admin.from('crew_team').select('agent_id').eq('business_id', businessId);
  if (readErr) throw new Error('Hiring needs database update 0043.');
  const seed = existing && existing.length ? [] : DEFAULT_TEAM;
  const rows = Array.from(new Set([...seed, ...ids])).map((agent_id) => ({ business_id: businessId, agent_id, hired_by: userId }));
  const { error } = await admin.from('crew_team').upsert(rows, { onConflict: 'business_id,agent_id' });
  if (error) throw new Error(error.message);
  return listTeam(businessId);
}

export async function releaseAgent(businessId: string, agentId: string) {
  const admin = getSupabaseAdmin();
  const { data: existing, error: readErr } = await admin.from('crew_team').select('agent_id').eq('business_id', businessId);
  if (readErr) throw new Error('Releasing crew needs database update 0043.');
  if (!existing || !existing.length) {
    await admin
      .from('crew_team')
      .upsert(DEFAULT_TEAM.map((agent_id) => ({ business_id: businessId, agent_id })), { onConflict: 'business_id,agent_id' });
  }
  const { error } = await admin.from('crew_team').delete().eq('business_id', businessId).eq('agent_id', agentId);
  if (error) throw new Error(error.message);
  return listTeam(businessId);
}
