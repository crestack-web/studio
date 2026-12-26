/**
 * Builds the chat payload sent to the MO model provider.
 *
 * Only the immediate previous turns are included as background for pronouns
 * and explicit references. Older turns are never appended to the new message
 * and never become the active question to answer.
 */

export interface ChatHistoryMessage {
  role: string;
  content?: unknown;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: any;
}

export const MAX_HISTORY_TURNS = 6;

export function sanitizeConversationHistory(history: unknown): ChatHistoryMessage[] {
  if (!Array.isArray(history)) return [];
  return history
    .filter((msg: any) =>
      msg &&
      (msg.role === 'user' || msg.role === 'assistant') &&
      String(msg.content ?? '').trim().length > 0
    )
    .slice(-MAX_HISTORY_TURNS)
    .map((msg: any) => ({ role: msg.role, content: String(msg.content ?? '') }));
}

export function buildAskMoChatMessages(
  systemPrompt: string,
  history: unknown,
  currentUserContent: any
): ChatMessage[] {
  const recentHistory = sanitizeConversationHistory(history);
  const messages: ChatMessage[] = [{ role: 'system', content: systemPrompt }];

  let startsWithUser = false;
  for (const msg of recentHistory) {
    if (!startsWithUser && msg.role !== 'user') continue;
    startsWithUser = true;
    messages.push({ role: msg.role as 'user' | 'assistant', content: msg.content });
  }

  messages.push({ role: 'user', content: currentUserContent });
  return messages;
}
