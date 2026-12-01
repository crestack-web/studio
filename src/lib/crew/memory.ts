/**
 * Crew memory: durable facts and standing instructions the owner wants the
 * crew to remember. Chat transcripts (kind = 'chat') are excluded.
 */
import { getSupabaseAdmin } from '@/lib/supabase-server';

export type CrewMemory = {
  id: string;
  agent_id: string;
  kind: string;
  content: string;
  importance: number;
  created_at: string;
};

export async function listMemories(businessId: string, limit = 50): Promise<CrewMemory[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_memories')
    .select('id, agent_id, kind, content, importance, created_at')
    .eq('business_id', businessId)
    .neq('kind', 'chat')
    .order('importance', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    console.warn('[crew] listMemories', error.message);
    return [];
  }
  return (data || []) as CrewMemory[];
}

export async function addMemory(
  businessId: string,
  content: string,
  agentId = 'mo',
  kind = 'fact',
  importance = 2
): Promise<CrewMemory | null> {
  const text = content.trim().slice(0, 2000);
  if (!text) return null;
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_memories')
    .insert({ business_id: businessId, agent_id: agentId, kind, content: text, importance })
    .select('id, agent_id, kind, content, importance, created_at')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data || null) as CrewMemory | null;
}

export async function deleteMemory(businessId: string, id: string) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_memories').delete().eq('business_id', businessId).eq('id', id);
  if (error) throw new Error(error.message);
}
