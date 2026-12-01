/**
 * Crew threads: persistent conversations with Mo and the crew, plus the
 * output threads that scheduled routines post into.
 */
import { getSupabaseAdmin } from '@/lib/supabase-server';

export type CrewThread = {
  id: string;
  client_key: string | null;
  agent_id: string;
  title: string;
  kind: 'chat' | 'routine';
  routine_id: string | null;
  created_at: string;
  updated_at: string;
};

export type CrewMessage = {
  id: string;
  thread_id: string;
  role: 'user' | 'agent';
  agent_id: string | null;
  content: string;
  created_at: string;
};

export async function getThreadByKey(businessId: string, clientKey: string): Promise<CrewThread | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('crew_threads')
    .select('*')
    .eq('business_id', businessId)
    .eq('client_key', clientKey)
    .maybeSingle();
  return (data || null) as CrewThread | null;
}

export async function ensureThread(params: {
  businessId: string;
  clientKey: string;
  agentId: string;
  title?: string;
  userId?: string;
  kind?: 'chat' | 'routine';
  routineId?: string;
}): Promise<CrewThread | null> {
  const existing = await getThreadByKey(params.businessId, params.clientKey);
  if (existing) return existing;
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_threads')
    .insert({
      business_id: params.businessId,
      client_key: params.clientKey,
      agent_id: params.agentId || 'mo',
      title: (params.title || 'New chat').slice(0, 120),
      kind: params.kind || 'chat',
      routine_id: params.routineId || null,
      created_by: params.userId || null,
    })
    .select('*')
    .maybeSingle();
  if (error) {
    console.warn('[crew] ensureThread', error.message);
    // A concurrent request may have created it first.
    return getThreadByKey(params.businessId, params.clientKey);
  }
  return (data || null) as CrewThread | null;
}

export async function listThreads(businessId: string, limit = 50): Promise<CrewThread[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_threads')
    .select('*')
    .eq('business_id', businessId)
    .order('updated_at', { ascending: false })
    .limit(limit);
  if (error) {
    console.warn('[crew] listThreads', error.message);
    return [];
  }
  return (data || []) as CrewThread[];
}

export async function listMessages(businessId: string, threadId: string, limit = 100): Promise<CrewMessage[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_messages')
    .select('id, thread_id, role, agent_id, content, created_at')
    .eq('business_id', businessId)
    .eq('thread_id', threadId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    console.warn('[crew] listMessages', error.message);
    return [];
  }
  return ((data || []) as CrewMessage[]).reverse();
}

export async function addMessage(
  businessId: string,
  threadId: string,
  role: 'user' | 'agent',
  agentId: string | null,
  content: string
) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_messages').insert({
    business_id: businessId,
    thread_id: threadId,
    role,
    agent_id: agentId,
    content: content.slice(0, 20000),
  });
  if (error) console.warn('[crew] addMessage', error.message);
}

export async function touchThread(businessId: string, threadId: string, patch: { title?: string } = {}) {
  const admin = getSupabaseAdmin();
  await admin
    .from('crew_threads')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('business_id', businessId)
    .eq('id', threadId);
}

export async function deleteThread(businessId: string, threadId: string) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_threads').delete().eq('business_id', businessId).eq('id', threadId);
  if (error) throw new Error(error.message);
}
