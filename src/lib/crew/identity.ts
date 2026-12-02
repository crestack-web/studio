/** Server-side storage for crew identities (crew_identities table). */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  isCustomizable,
  sanitizeName,
  isPersonality,
  isCharacter,
  findNameClash,
  sanitizeFocus,
  DEFAULT_NAMES,
  type CrewIdentity,
} from './identity-shared';

export async function listIdentities(businessId: string): Promise<CrewIdentity[]> {
  const admin = getSupabaseAdmin();
  let res: { data: any[] | null; error: { message: string } | null } = await admin
    .from('crew_identities')
    .select('agent_id, display_name, character_key, personality, focus')
    .eq('business_id', businessId);
  if (res.error && /focus/.test(res.error.message)) {
    // Migration 0041 not applied yet: read without the focus column.
    res = await admin
      .from('crew_identities')
      .select('agent_id, display_name, character_key, personality')
      .eq('business_id', businessId);
  }
  const { data, error } = res;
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
  input: { agentId?: unknown; displayName?: unknown; characterKey?: unknown; personality?: unknown; focus?: unknown }
): Promise<CrewIdentity> {
  const agentId = String(input.agentId || '');
  if (!isCustomizable(agentId)) throw new Error('Only crew members who are on duty can be customised.');
  const name = sanitizeName(input.displayName);
  const characterKey = input.characterKey ? String(input.characterKey) : null;
  if (characterKey && !isCharacter(characterKey)) throw new Error('Unknown look.');
  const personality = input.personality ? String(input.personality) : null;
  if (personality && !isPersonality(personality)) throw new Error('Unknown personality.');

  const focus = sanitizeFocus(input.focus);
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
  let res: { data: any; error: { message: string } | null } = await admin
    .from('crew_identities')
    .upsert({ ...row, focus }, { onConflict: 'business_id,agent_id' })
    .select('agent_id, display_name, character_key, personality, focus')
    .maybeSingle();
  if (res.error && /focus/.test(res.error.message)) {
    if (focus) throw new Error('Saving a focus needs database update 0041. Nothing was saved; try again without a focus.');
    res = await admin
      .from('crew_identities')
      .upsert(row, { onConflict: 'business_id,agent_id' })
      .select('agent_id, display_name, character_key, personality')
      .maybeSingle();
  }
  if (res.error) throw new Error(res.error.message);
  return res.data as CrewIdentity;
}

export async function resetIdentity(businessId: string, agentId: string) {
  if (!isCustomizable(agentId)) throw new Error('Unknown crew member.');
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_identities').delete().eq('business_id', businessId).eq('agent_id', agentId);
  if (error) throw new Error(error.message);
}
