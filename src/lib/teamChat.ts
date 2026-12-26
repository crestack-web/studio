/**
 * Shared owner ↔ staff team chat.
 * Client calls /api/team-chat (service role) so RLS cannot block staff/owner.
 */

import { getSupabase } from '@/lib/supabase';

export type ChatSenderType = 'owner' | 'staff';

export interface TeamChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderType: ChatSenderType;
  text: string;
  timestamp: number;
  imageUrl?: string;
  audioUrl?: string;
  /** True when the signed-in viewer sent it (computed by the server). */
  mine?: boolean;
}

export interface TeamChatThread {
  id: string;
  messages: TeamChatMessage[];
  /** Auth ids of staff who posted in this direct thread. */
  participants?: string[];
}

async function authHeaders(): Promise<HeadersInit> {
  const supabase = getSupabase();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Not signed in');
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export function normalizeMessage(raw: any): TeamChatMessage {
  return {
    id: String(raw?.id || `m-${raw?.timestamp || Date.now()}`),
    senderId: String(raw?.senderId || raw?.sender_id || ''),
    senderName: String(raw?.senderName || raw?.sender_name || 'User'),
    senderType:
      raw?.senderType === 'owner' || raw?.sender_type === 'owner' ? 'owner' : 'staff',
    text: String(raw?.text || raw?.body || ''),
    timestamp:
      typeof raw?.timestamp === 'number'
        ? raw.timestamp
        : Date.parse(String(raw?.createdAt || raw?.created_at || Date.now())) || Date.now(),
    imageUrl: raw?.imageUrl || raw?.image_url,
    audioUrl: raw?.audioUrl || raw?.audio_url,
    mine: typeof raw?.mine === 'boolean' ? raw.mine : undefined,
  };
}

export async function loadOwnerConversations(
  businessId: string,
  staffId?: string
): Promise<Record<string, TeamChatThread>> {
  const out: Record<string, TeamChatThread> = {
    team: { id: 'team', messages: [] },
  };
  if (!businessId) return out;

  try {
    const headers = await authHeaders();
    const res = await fetch(
      `/api/team-chat?businessId=${encodeURIComponent(businessId)}&mode=all${
        staffId ? `&staffId=${encodeURIComponent(staffId)}` : ''
      }`,
      { headers, cache: 'no-store' }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('[teamChat] loadOwner failed', json);
      throw new Error(json.detail || json.error || `Chat failed to load (${res.status})`);
    }
    const threads = json.threads || {};
    const participants = json.participants || {};
    for (const [key, msgs] of Object.entries(threads)) {
      const list = Array.isArray(msgs) ? (msgs as any[]).map(normalizeMessage) : [];
      out[key] = {
        id: key,
        messages: list,
        participants: Array.isArray(participants[key]) ? participants[key].map(String) : [],
      };
    }
    if (!out.team) out.team = { id: 'team', messages: [] };
  } catch (e) {
    console.error('[teamChat] loadOwnerConversations', e);
    throw e;
  }
  return out;
}

export async function loadStaffConversations(
  businessId: string,
  staffId: string
): Promise<{ owner: TeamChatMessage[]; team: TeamChatMessage[] }> {
  const all = await loadOwnerConversations(businessId, staffId);
  const ownerMsgs: TeamChatMessage[] = [];
  const seen = new Set<string>();
  // The server only returns this staff member's own direct thread(s).
  for (const [key, thread] of Object.entries(all)) {
    if (key === 'team') continue;
    for (const m of thread.messages) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      ownerMsgs.push(m);
    }
  }
  ownerMsgs.sort((a, b) => a.timestamp - b.timestamp);
  return {
    owner: ownerMsgs,
    team: all.team?.messages || [],
  };
}

export async function appendConversationMessage(
  businessId: string,
  opts: {
    conversationKey: string;
    message: TeamChatMessage;
    staffIdForDm?: string;
  }
): Promise<TeamChatMessage> {
  const key =
    opts.conversationKey === 'team'
      ? 'team'
      : opts.staffIdForDm || opts.conversationKey;

  const headers = await authHeaders();
  const res = await fetch('/api/team-chat', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      businessId,
      conversationKey: key,
      text: opts.message.text,
      senderName: opts.message.senderName,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.detail
      ? `${json.error || 'Error'}: ${json.detail}`
      : (json.error || json.message || `Send failed (${res.status})`);
    throw new Error(msg);
  }
  return normalizeMessage(json.message || opts.message);
}

export function subscribeOwnerConversations(
  businessId: string,
  onData: (convos: Record<string, TeamChatThread>) => void,
  intervalMs = 3000,
  onError?: (e: Error) => void
): () => void {
  let cancelled = false;
  const tick = async () => {
    if (cancelled || !businessId) return;
    try {
      const data = await loadOwnerConversations(businessId);
      if (!cancelled) onData(data);
    } catch (e: any) {
      console.error('[teamChat] poll failed', e);
      if (!cancelled) onError?.(e instanceof Error ? e : new Error(String(e)));
    }
  };
  void tick();
  const id = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    void tick();
  }, intervalMs);
  const onVisible = () => {
    if (typeof document !== 'undefined' && !document.hidden) void tick();
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
  return () => {
    cancelled = true;
    clearInterval(id);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
  };
}
