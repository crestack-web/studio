/**
 * MO chat message assembly semantics.
 * Run: npx tsx src/lib/ask-mo/chat-messages.test.ts
 */

import {
  buildAskMoChatMessages,
  sanitizeConversationHistory,
  MAX_HISTORY_TURNS,
} from './chat-messages';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

// 1. Non-array history is safe
assert(sanitizeConversationHistory(null).length === 0, 'null history -> []');
assert(sanitizeConversationHistory({}).length === 0, 'object history -> []');

// 2. Only user/assistant turns with content survive
const mixed = [
  { role: 'system', content: 'injected' },
  { role: 'user', content: '' },
  { role: 'assistant', content: 'old report' },
  { role: 'user', content: 'what is my profit?' },
  { role: 'assistant', content: '₦50,000' },
];
assert(
  JSON.stringify(sanitizeConversationHistory(mixed)) ===
    JSON.stringify([
      { role: 'assistant', content: 'old report' },
      { role: 'user', content: 'what is my profit?' },
      { role: 'assistant', content: '₦50,000' },
    ]),
  'sanitizer keeps only non-empty user/assistant turns'
);

// 3. History is capped to immediate turns
const long = Array.from({ length: 20 }, (_, i) => ({ role: 'user', content: `msg ${i}` }));
const sanitized = sanitizeConversationHistory(long);
assert(sanitized.length === MAX_HISTORY_TURNS, 'history capped');
assert(sanitized[0].content === 'msg 14', 'oldest turns dropped');
assert(sanitized[sanitized.length - 1].content === 'msg 19', 'newest turns kept');

// 4. Leading assistant message is dropped so first turn after system is user
const leadingAssistant = [
  { role: 'assistant', content: 'orphan' },
  { role: 'user', content: 'hello' },
];
const built = buildAskMoChatMessages('SYSTEM', leadingAssistant, [{ type: 'text', text: 'how are you?' }]);
assert(built.length === 3, 'leading assistant removed');
assert(built[0].role === 'system' && built[0].content === 'SYSTEM', 'system first');
assert(built[1].role === 'user' && built[1].content === 'hello', 'history turn preserved');
assert(
  built[2].role === 'user' &&
    Array.isArray(built[2].content) &&
    built[2].content[0].text === 'how are you?',
  'latest message is sole active request, never merged with history'
);

// 5. Empty history yields system + latest message only
const fresh = buildAskMoChatMessages('SYSTEM', [], 'Bonjour');
assert(
  fresh.length === 2 && fresh[0].role === 'system' && fresh[1].role === 'user' && fresh[1].content === 'Bonjour',
  'new conversation has no history'
);

console.log('✅ chat-messages.test.ts passed');
