/**
 * Crew brain: turns live business data + memory into grounded AI replies.
 * Returns null when no model is configured or every model fails, so callers
 * can fall back to the rule-based crew.
 */
import { getMistralClient, DEFAULT_MODEL, FALLBACK_MODELS } from '@/ai/mistral';
import { CREW_AGENTS, getAgent } from './agents';
import { loadCrewBrief, type CrewBrief } from './tools';
import { listMemories } from './memory';

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

function toolText(result: any): string {
  if (!result) return 'Not available.';
  if (!result.ok) return `Not available (${result.error || 'could not read'}).`;
  const t = result.data?.text;
  if (typeof t === 'string') return t;
  if (t && typeof t === 'object') {
    return Object.values(t)
      .filter((v) => typeof v === 'string' && v)
      .join('\n');
  }
  try {
    return JSON.stringify(result.data).slice(0, 1500);
  } catch {
    return 'Not available.';
  }
}

export function briefToText(brief: CrewBrief): string {
  const signals = (brief.signals || [])
    .map((s) => `- [${s.agent}] ${s.title}: ${s.detail} (${s.status})`)
    .join('\n');
  return [
    `Sales: ${toolText(brief.sales)}`,
    `Expenses: ${toolText(brief.expenses)}`,
    `Low stock: ${toolText(brief.lowStock)}`,
    `Credit / debts: ${toolText(brief.credit)}`,
    signals ? `Signals:\n${signals}` : 'Signals: none right now.',
  ].join('\n\n');
}

function persona(agentId: string) {
  if (!agentId || agentId === 'mo' || agentId === 'crew') {
    return {
      name: 'Mo',
      role: 'crew manager',
      blurb: 'You coordinate the crew and answer across sales, stock, credit and staff.',
    };
  }
  const agent = getAgent(agentId as any);
  return agent
    ? { name: agent.name, role: agent.role, blurb: agent.blurb }
    : { name: 'Mo', role: 'crew manager', blurb: 'You coordinate the crew.' };
}

export async function crewThink(params: {
  businessId: string;
  businessName: string;
  agentId: string;
  message: string;
  history?: ChatTurn[];
  brief?: CrewBrief;
  purpose?: 'chat' | 'routine';
}): Promise<string | null> {
  if (!process.env.MISTRAL_API_KEY) return null;

  const brief = params.brief || (await loadCrewBrief(params.businessId, params.businessName));
  const memories = await listMemories(params.businessId, 25).catch(() => []);
  const me = persona(params.agentId);
  const team = CREW_AGENTS.filter((a) => a.live && a.id !== 'mo')
    .map((a) => `${a.name} (${a.role})`)
    .join(', ');
  const today = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  });

  const system = [
    `You are ${me.name}, the ${me.role} on Busmo Crew, the AI team that works alongside ${params.businessName} on Busmo. ${me.blurb}`,
    `Your crew: Mo (manager)${team ? `, ${team}` : ''}.`,
    '',
    'How you work:',
    '- Ground every number in LIVE BUSINESS DATA below. If something is not there, say you cannot see it yet and point to the Busmo page to check. Never invent figures, customers, products or staff.',
    '- You cannot send messages, place orders, move money or change stock yourself. When an action is needed, propose it and tell the owner to ask for it (for example "prepare a restock list" or "draft follow-ups"), which creates a task they approve in Tasks.',
    '- Lead with the answer, then at most five short bullets. Use the currency formatting that appears in the data.',
    '- Treat MEMORY as the owner\'s standing facts and instructions.',
    `- Today is ${today}.`,
    params.purpose === 'routine'
      ? '- This is a scheduled routine run. The owner is not chatting live, so write a self-contained update that starts with a one-line headline.'
      : '',
    '',
    'LIVE BUSINESS DATA:',
    briefToText(brief),
    '',
    'MEMORY:',
    memories.length ? memories.map((m) => `- ${m.content}`).join('\n') : '- (nothing saved yet)',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const messages = [
    { role: 'system', content: system },
    ...(params.history || []).slice(-12),
    { role: 'user', content: params.message },
  ];

  const mistral = getMistralClient();
  for (const model of [DEFAULT_MODEL, ...FALLBACK_MODELS]) {
    try {
      const result = await mistral.chat.complete({
        model,
        messages: messages as any,
        temperature: 0.3,
        maxTokens: 800,
      });
      const content: any = (result as any)?.choices?.[0]?.message?.content;
      const text =
        typeof content === 'string'
          ? content
          : Array.isArray(content)
            ? content.map((c: any) => c?.text || '').join('')
            : '';
      if (text.trim()) return text.trim();
    } catch (e: any) {
      console.warn('[crew] model failed', model, e?.message);
    }
  }
  return null;
}
