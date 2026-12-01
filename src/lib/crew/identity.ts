/** Server-side storage for crew identities (crew_identities table). */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  isCustomizable,
  sanitizeName,
  isPersonality,
  isCharacter,
  findNameClash,
  DEFAULT_NAMES,
  type CrewIdentity,
} from './identity-shared';

export async function listIdentities(businessId: string): Promise<CrewIdentity[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_identities')
    .select('agent_id, display_name, character_key, personality')
    .eq('business_id', businessId);
  if (error) {
    // Table may not exist yet (migration 0038 not applied): fall back to defaults.
    console.warn('[crew] listIdentities', error.message);
    return [];
  }
  return (data || []) as CrewIdentity[];
}

export async function saveIdentity(
  businessId: string,
  userId: string,
  input: { agentId?: unknown; displayName?: unknown; characterKey?: unknown; personality?: unknown }
): Promise<CrewIdentity> {
  const agentId = String(input.agentId || '');
  if (!isCustomizable(agentId)) throw new Error('Only crew members who are on duty can be customised.');
  const name = sanitizeName(input.displayName);
  const characterKey = input.characterKey ? String(input.characterKey) : null;
  if (characterKey && !isCharacter(characterKey)) throw new Error('Unknown look.');
  const personality = input.personality ? String(input.personality) : null;
  if (personality && !isPersonality(personality)) throw new Error('Unknown personality.');

  const current = await listIdentities(businessId);
  if (name) {
    const clash = findNameClash(agentId, name, current);
    if (clash) throw new Error(`${name} is already the name of another crew member.`);
  }

  const row = {
    business_id: businessId,
    agent_id: agentId,
    display_name: name && name !== DEFAULT_NAMES[agentId] ? name : null,
    character_key: characterKey,
    personality,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_identities')
    .upsert(row, { onConflict: 'business_id,agent_id' })
    .select('agent_id, display_name, character_key, personality')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as CrewIdentity;
}

export async function resetIdentity(businessId: string, agentId: string) {
  if (!isCustomizable(agentId)) throw new Error('Unknown crew member.');
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_identities').delete().eq('business_id', businessId).eq('agent_id', agentId);
  if (error) throw new Error(error.message);
}
