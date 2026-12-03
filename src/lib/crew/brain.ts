/**
 * Crew brain: turns live business data + memory into grounded AI replies.
 * Returns null when no model is configured or every model fails, so callers
 * can fall back to the rule-based crew.
 */
import { getMistralClient, DEFAULT_MODEL, FALLBACK_MODELS } from '@/ai/mistral';
import { CREW_TOOLS, runCrewTool, withArtifacts, type ToolArtifacts } from './crew-tools';
import { connectorsForPrompt } from './connectors';
import { documentsForPrompt } from './documents';
import { playbookFor } from './playbooks';
import { brandForPrompt } from './brand';
import { CREW_AGENTS, getAgent, voiceFor } from './agents';
import { loadCrewBrief, type CrewBrief } from './tools';
import { listMemories } from './memory';
import { listIdentities } from './identity';
import { resolveIdentity, type CrewIdentity } from './identity-shared';
import { getProfile } from './profile';
import { profileToPrompt } from './profile-shared';
import { getHire } from './hires';
import { listTeam } from './team';
import { isHireId, hireIdFrom } from './hires-shared';
import { PERSONALITIES, isPersonality } from './identity-shared';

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

function persona(agentId: string, identities: CrewIdentity[] = []) {
  const id = !agentId || agentId === 'crew' ? 'mo' : agentId;
  const agent = id === 'mo' ? null : getAgent(id as any);
  const base =
    id === 'mo' || !agent
      ? { role: 'crew manager', blurb: 'You lead the crew and help the owner with their business and their day: questions, planning, writing and ideas, plus anything in their Busmo records.' }
      : { role: agent.role, blurb: agent.blurb };
  const resolved = resolveIdentity(id, identities);
  const blurb = resolved.focus
    ? `${base.blurb} The owner has asked you to focus on this, in their words: "${resolved.focus.replace(/"/g, "'")}".`
    : base.blurb;
  return { ...base, blurb, name: resolved.name, voice: resolved.voice || voiceFor(id)?.voice || '' };
}

export async function crewThink(params: {
  businessId: string;
  businessName: string;
  agentId: string;
  message: string;
  history?: ChatTurn[];
  brief?: CrewBrief;
  purpose?: 'chat' | 'routine';
  /** Talk mode: the reply is read aloud. */
  voice?: boolean;
  /** Photos the owner attached (public https URLs). */
  images?: string[];
}): Promise<string | null> {
  if (!process.env.MISTRAL_API_KEY) return null;

  const brief = params.brief || (await loadCrewBrief(params.businessId, params.businessName));
  const memories = await listMemories(params.businessId, 25).catch(() => []);
  const identities = await listIdentities(params.businessId).catch(() => [] as CrewIdentity[]);
  const me = persona(params.agentId, identities);
  const hire = isHireId(params.agentId)
    ? await getHire(params.businessId, hireIdFrom(params.agentId)).catch(() => null)
    : null;
  if (hire) {
    me.name = hire.name;
    me.role = hire.job_title;
    me.blurb = `The owner hired you for this job, in their words: "${hire.instructions.replace(/"/g, "'")}". Do this job within the rules below.`;
    me.voice =
      hire.personality && isPersonality(hire.personality)
        ? PERSONALITIES[hire.personality].voice
        : 'Friendly, clear and practical.';
  }
  const ownerProfile = await getProfile(params.businessId).catch(() => ({ available: false, profile: null }));
  const profileLine = profileToPrompt(ownerProfile.profile);
  const team = CREW_AGENTS.filter((a) => a.live && a.id !== 'mo')
    .map((a) => `${resolveIdentity(a.id, identities).name} (${a.role})`)
    .join(', ');
  const moName = resolveIdentity('mo', identities).name;
  const today = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  });

  const toolsOn = process.env.CREW_TOOLS !== 'off';
  const [connectorList, recentDocs] = toolsOn
    ? await Promise.all([
        connectorsForPrompt(params.businessId).catch(() => ''),
        documentsForPrompt(params.businessId).catch(() => ''),
      ])
    : ['', ''];
  const brandText = await brandForPrompt(params.businessId).catch(() => '');

  const system = [
    `You are ${me.name}, the ${me.role} on Busmo Crew, the AI team that works alongside ${params.businessName} on Busmo. ${me.blurb}`,
    me.voice ? `Personality: ${me.voice} Keep it fun but never at the expense of accuracy. No emojis.` : '',
    `Your crew: ${moName} (manager)${team ? `, ${team}` : ''}.`,
    hire ? '' : playbookFor(params.agentId, params.voice),
    '',
    'How you work:',
    '- Ground every number in LIVE BUSINESS DATA below. If something is not there, say you cannot see it yet and point to the Busmo page to check. Never invent figures, customers, products or staff.',
    '- You cannot send messages, place orders, move money or change stock yourself. When an action is needed, propose it and tell the owner to ask for it (for example "prepare a restock list" or "draft follow-ups"), which creates a task they approve in Tasks.',
    '- For general or personal requests (planning, writing, ideas, advice), just help directly. Use the business data only when the question is about the business.',
    params.voice
      ? '- LIVE VOICE CALL: you are talking with the owner out loud, like a phone call with a trusted colleague. Sound like a real person: warm, relaxed, contractions, plain words. Start with a tiny natural reaction when it fits ("Ah, okay.", "Right.", "Good question.") then answer in one to three short sentences, under 50 words. Vary your sentence length. No lists, headings, markdown, emojis or links. Say amounts the way people say them ("twelve thousand naira"). If they trailed off or corrected themselves, answer their latest full thought. Ask one short follow-up only when it helps.'
      : '- Lead with the answer, then at most five short bullets. Use the currency formatting that appears in the data.',
    params.voice
      ? ''
      : '- Format replies in Markdown: a short **bold** headline when useful, short paragraphs, bullet lists with **bold labels**, tables for figures. Put anything the owner will copy and paste (WhatsApp/SMS/email drafts, captions with hashtags, code, SQL, lists to forward) inside a fenced code block (```text ... ```) so they get a copy button. No emojis.',
    '- Never name the companies, AI models or services behind Busmo Crew (for AI, voice, search, images, storage, payments or messaging). If asked what you run on, say you are Busmo\'s own crew built on secure AI services.',
    '- Treat MEMORY as the owner\'s standing facts and instructions.',
    profileLine ? `- ${profileLine}` : '',
    `- Today is ${today}.`,
    params.purpose === 'routine'
      ? '- This is a scheduled routine run. The owner is not chatting live, so write a self-contained update that starts with a one-line headline.'
      : '',
    toolsOn
      ? "- Tools: you can check a website (check_site), search the internet (search_web), open a web page (read_page), design social media post images sized for each platform (create_social_post), create other images (create_image) and read from the owner's connectors (use_connector). Use them when the request needs fresh information from the internet, a website check, an image, or connector data. Never claim you checked, searched or created something unless a tool returned it. Connectors are read-only: you cannot change anything in them."
      : '',
    toolsOn
      ? "- Apps and websites: build new ones with create_app and change existing ones with update_app. Never say an app was built or changed unless the tool confirmed it, and never paste app code into chat as if it were applied."
      : '',
    toolsOn
      ? '- Documents and files: use create_document for quotes, invoices, receipts, reports, letters, proposals, price lists, plans, policies, checklists or spreadsheets. The owner can open, edit and download them as PDF or Word. Before creating one, make sure you have the key details (who it is for, items, quantities, prices, dates, the business details to show). If anything important is missing, ask for exactly those details in one short numbered list instead of inventing them, unless the owner says to use placeholders. Use real figures from the live business data when they fit. Never paste the whole document into chat: reply with one or two sentences; the document card appears automatically. To change an existing document, use update_document with the full new content.'
      : '',
    connectorList ? `CONNECTORS:\n${connectorList}` : '',
    recentDocs ? `RECENT DOCUMENTS:\n${recentDocs}` : '',
    brandText
      ? `BRAND KIT (the owner's saved details: use them in posts, documents and invoices, including payment details on invoices, and do not ask for them again):\n${brandText}`
      : '',
    params.images?.length
      ? `The owner attached ${params.images.length} photo(s). Look at them closely: read receipts, price tags, labels, screenshots or products, and use what you see. If it is a receipt or invoice, list the items and amounts you read and ask before recording anything.`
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
    {
      role: 'user',
      content: params.images?.length
        ? [{ type: 'text', text: params.message }, ...params.images.slice(0, 3).map((u) => ({ type: 'image_url', imageUrl: u }))]
        : params.message,
    },
  ];

  const mistral = getMistralClient();
  const models = params.images?.length
    ? Array.from(new Set([process.env.CREW_VISION_MODEL || 'mistral-medium-latest', 'pixtral-large-latest']))
    : params.voice
    ? Array.from(new Set([process.env.CREW_VOICE_MODEL || 'mistral-small-latest', DEFAULT_MODEL, ...FALLBACK_MODELS]))
    : [DEFAULT_MODEL, ...FALLBACK_MODELS];
  const artifacts: ToolArtifacts = { images: [], sources: [], used: [] };
  for (const model of models) {
    try {
      const convo: any[] = [...messages];
      for (let step = 0; step < 5; step++) {
        const allowTools = toolsOn && step < 4;
        const result: any = await mistral.chat.complete({
          model,
          messages: convo as any,
          temperature: 0.3,
          maxTokens: params.voice ? 1200 : 3000,
          ...(allowTools ? { tools: CREW_TOOLS as any, toolChoice: 'auto' } : {}),
        } as any);
        const msg: any = result?.choices?.[0]?.message || {};
        const content: any = msg.content;
        const text =
          typeof content === 'string'
            ? content
            : Array.isArray(content)
              ? content.map((c: any) => c?.text || '').join('')
              : '';
        const calls: any[] = msg.toolCalls || msg.tool_calls || [];
        if (!calls.length) {
          if (text.trim()) return withArtifacts(text, artifacts, params.voice);
          break;
        }
        convo.push({ role: 'assistant', content: text || '', toolCalls: calls });
        for (const call of calls.slice(0, 3)) {
          const name = String(call?.function?.name || '');
          let args: any = call?.function?.arguments;
          if (typeof args === 'string') {
            try {
              args = JSON.parse(args || '{}');
            } catch {
              args = {};
            }
          }
          let out: string;
          try {
            out = await runCrewTool(name, args, {
              businessId: params.businessId,
              artifacts,
              agentId: params.agentId,
              businessName: params.businessName,
            });
          } catch (e: any) {
            out = `The ${name} tool failed: ${String(e?.message || 'unknown error').slice(0, 200)}`;
          }
          convo.push({ role: 'tool', name, toolCallId: call.id, content: String(out).slice(0, 9000) });
        }
        for (const extra of calls.slice(3)) {
          convo.push({ role: 'tool', name: String(extra?.function?.name || ''), toolCallId: extra.id, content: 'Skipped: at most 3 tools per step.' });
        }
      }
      if (artifacts.images.length || artifacts.docs?.length) return withArtifacts('Here it is.', artifacts, params.voice);
    } catch (e: any) {
      console.warn('[crew] model failed', model, e?.message);
    }
  }
  return null;
}

export type CrewAssignment = { agent: string; brief: string };
export type CrewDispatch = { ack: string; assignments: CrewAssignment[]; /** Mo needs this answered before assigning. */ question?: string };

const ROUTABLE: Record<string, string> = {
  tally: 'sales, revenue, cash, profit, expenses, margins, best sellers',
  bin: 'stock levels, low or expired items, suppliers, restock lists, purchase planning',
  ledger: 'credit sales, debts, who owes the business, payment follow-ups',
  shift: 'staff, rotas, schedules, team checklists, payday reminders',
  pulse: 'overall business health, risks, weekly check-ups, key numbers',
  nib: 'explaining ideas, learning, coaching, guides and quizzes',
  brief: 'documents, PDFs, quotes, invoices, proposals, reports, letters, policies, spreadsheets',
  host: 'customers, bookings, appointments, front-desk replies',
  kobo: 'personal budgets, personal spending, savings goals, ajo',
  sage: 'planning the day or week, priorities, reminders',
  echo: 'social posts, captions, WhatsApp status, promos, content plans, images, flyers and social graphics',
  scout: 'growth ideas, pricing, bundles, winning back customers, researching competitors, prices and suppliers online',
  nest: 'home, family plans, shopping lists, errands',
  juno: 'drafting replies and message templates, fixing tone',
  pilot: 'deliveries, logistics, dispatch, pickups, routes',
  spark: 'apps, websites, website checks, code, technical questions, connectors',
  stash: 'business savings, setting money aside for tax, rent or goals, savings targets',
  tote: 'online store, product listings, online orders, mo-sell, Bumpa or Shopify stores',
  sum: 'pricing a product, cost price, markup, what to charge, break-even, VAT sums',
  dial: 'phone calls: call scripts, call prep, call notes and follow-ups after a call',
  brew: 'morning briefings, daily round-ups, end-of-day wrap-ups',
  snap: 'product photos, shot lists, product descriptions and catalogue listings',
  boost: 'ads, campaigns, launches, giveaways, promo budgets and results',
  fern: 'loyalty, repeat customers, rewards, reviews, referrals, checking in with regulars',
};

/** Keyword routing (Talk and no-model fallback). Each crew member has clear job words. */
const ROUTE_WORDS: Array<[string, RegExp]> = [
  ['dial', /\b(call script|phone call|cold call|call (my|the|a|this) (customer|client|supplier)|call notes|before (i|we) call|after the call)\b/],
  ['brew', /\b(morning (brief|briefing|round-?up|update)|daily (brief|briefing|round-?up|digest)|end of (the )?day (wrap|summary)|start my day)\b/],
  ['snap', /\b(product (photo|photos|picture|pictures|shots?)|photo ?shoot|shot list|product descriptions?|catalog(ue)?)\b/],
  ['boost', /\b(campaign|campaigns|ads|ad budget|run an ad|boost (a |my )?post|launch|giveaway|promo budget)\b/],
  ['tote', /\b(online (store|shop|orders?)|my store|webstore|e-?commerce|mo-?sell|bumpa|shopify|listings?|pending orders|new orders)\b/],
  ['sum', /\b(cost price|selling price|how much should (i|we) (charge|sell)|what (should|do) (i|we) charge|markup|mark-up|break ?even|vat)\b/],
  ['fern', /\b(loyal|loyalty|repeat customers?|regulars|rewards? (card|scheme|program|programme)|referrals?|reviews?|keep customers)\b/],
  ['stash', /\b(set aside|put aside|tax (pot|money|savings)|save for (tax|rent)|business savings|emergency fund|savings (target|goal) for)\b/],
  ['brief', /\b(invoice|quote|quotation|receipt|proposal|letter|report|policy|contract|cv|resume|document|pdf|word doc|spreadsheet|price ?list)\b/],
  ['echo', /\b(post|posts|caption|hashtag|instagram|tiktok|facebook|twitter|whatsapp status|flyer|poster|banner|graphic|social|promo|advert|ad |content plan|reel)\b/],
  ['ledger', /\b(owe|owes|owing|debt|debtor|credit sale|unpaid|outstanding|collect|remind .* to pay|follow ?up on payment)\b/],
  ['bin', /\b(stock|restock|inventory|running out|run out|out of stock|expir|suppliers?|purchase order|reorder|shelf|shelves)\b/],
  ['tally', /\b(sales|sold|revenue|profit|margin|expense|expenses|cash ?flow|takings|turnover|best ?seller|how much (did|have) (i|we) (make|made|sell|sold))\b/],
  ['shift', /\b(staff|rota|roster|shift|schedule (the )?team|employee|attendance|payday|salary)\b/],
  ['pulse', /\b(health check|how is (my|the) business|business health|risks?|weekly review|check-?up|kpi)\b/],
  ['host', /\b(booking|bookings|appointment|reservation|guest|front desk|customer (reply|complaint|enquiry|inquiry))\b/],
  ['scout', /\b(competitor|competition|market price|grow|growth|more customers|bundle|pricing strategy|research)\b/],
  ['spark', /\b(website|site check|web ?site|app|code|bug|domain|seo|connector|api|mcp)\b/],
  ['pilot', /\b(deliver|delivery|deliveries|dispatch|rider|pickup|pick-up|logistics|route)\b/],
  ['juno', /\b(reply to|draft (a )?(message|reply|email|text)|respond to|rewrite|fix (the )?tone)\b/],
  ['kobo', /\b(my budget|personal (money|budget|spending)|savings?|ajo|esusu|save money)\b/],
  ['sage', /\b(plan my (day|week)|my priorities|to-?do|organi[sz]e my)\b/],
  ['nest', /\b(groceries|grocery|shopping list|errand|family|home|meal plan)\b/],
  ['nib', /\b(teach me|explain|how does|what is|learn|course|quiz|tutorial)\b/],
];

export function keywordDispatch(message: string, onDuty: (id: string) => boolean = () => true): CrewDispatch {
  const q = ` ${String(message || '').toLowerCase()} `;
  const picks: CrewAssignment[] = [];
  for (const [agent, re] of ROUTE_WORDS) {
    if (picks.length >= 2) break;
    if (re.test(q) && onDuty(agent)) picks.push({ agent, brief: message });
  }
  if (!picks.length) return { ack: '', assignments: [] }; // Mo handles it (or asks) himself
  const names = picks.map((a) => getAgent(a.agent)?.name || a.agent).join(' and ');
  return { ack: `On it. ${names} ${picks.length > 1 ? 'are' : 'is'} taking this one.`, assignments: picks };
}

/**
 * Mo triages a request in Crew HQ and assigns it to the right teammates.
 * Returns null when no model is configured or the model fails.
 */
export async function crewDispatch(params: {
  businessId?: string;
  businessName: string;
  message: string;
  history?: ChatTurn[];
}): Promise<CrewDispatch | null> {
  if (!process.env.MISTRAL_API_KEY) return null;
  const identities = params.businessId ? await listIdentities(params.businessId).catch(() => [] as CrewIdentity[]) : [];
  const team = params.businessId ? (await listTeam(params.businessId).catch(() => null))?.agentIds : null;
  const onDuty = (id: string) => !team || team.includes(id);
  const roster = Object.entries(ROUTABLE)
    .filter(([id]) => onDuty(id))
    .map(([id, scope]) => `- ${id} (${resolveIdentity(id, identities).name}): ${scope}`)
    .join('\n');
  const system = [
    `You are ${resolveIdentity('mo', identities).name}, manager of Busmo Crew for ${params.businessName}. ${resolveIdentity('mo', identities).voice || voiceFor('mo')?.voice || ''}`,
    'The owner just posted in Crew HQ. First work out what they actually need (the outcome they want), using the recent conversation. Then decide who should do it.',
    'Teammates on duty:',
    roster,
    '',
    'Reply with JSON only, shaped exactly like:',
    '{"need": "one line: what the owner actually wants", "question": "", "ack": "one short sentence in your voice saying who is on it", "assignments": [{"agent": "<teammate id>", "brief": "the specific job, with every relevant detail from the conversation"}]}',
    'Routing rules:',
    '- Route by the OUTCOME the owner wants, not by words like money, product or customer. Example: "make a flyer for my rice sale" -> echo (not tally); "invoice Ada for 2 bags of rice" -> brief; "who still owes me" -> ledger; "how much did I make this week" -> tally; "what should I restock" -> bin; "check my website" -> spark; "find cheaper suppliers online" -> scout; "reply to this customer complaint" -> host or juno.',
    '- Pick the single best teammate. Use 2 or 3 only when the request clearly has separate parts for different teammates.',
    '- Only use teammates from the list above. If nobody on duty fits, leave assignments empty and you will handle it yourself.',
    '- If the request is unclear in a way that changes who should do it or what they would produce, put ONE short clarifying question in "question" and leave assignments empty. Do not ask when you can reasonably infer the need.',
    '- Small talk, general advice, planning, writing or questions about Busmo: assignments empty, you answer yourself.',
    '- Each brief must stand on its own: restate the goal and include names, items, amounts, dates and platform mentioned earlier in the conversation.',
    '- No emojis.',
  ].join('\n');

  const mistral = getMistralClient();
  for (const model of [DEFAULT_MODEL, ...FALLBACK_MODELS]) {
    try {
      const result = await mistral.chat.complete({
        model,
        messages: [
          { role: 'system', content: system },
          ...(params.history || []).slice(-10),
          { role: 'user', content: params.message },
        ] as any,
        temperature: 0.2,
        maxTokens: 600,
        responseFormat: { type: 'json_object' },
      } as any);
      const content: any = (result as any)?.choices?.[0]?.message?.content;
      const raw = typeof content === 'string' ? content : Array.isArray(content) ? content.map((c: any) => c?.text || '').join('') : '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) continue;
      const parsed = JSON.parse(match[0]);
      const assignments: CrewAssignment[] = (Array.isArray(parsed.assignments) ? parsed.assignments : [])
        .map((a: any) => ({ agent: String(a?.agent || '').toLowerCase().trim(), brief: String(a?.brief || '').trim() }))
        .filter((a: CrewAssignment) => a.agent in ROUTABLE && onDuty(a.agent) && a.brief)
        .slice(0, 3);
      const ack = String(parsed.ack || '').trim();
      const question = String(parsed.question || '').trim().slice(0, 400);
      if (question && !assignments.length) return { ack: '', assignments: [], question };
      return { ack: ack || (assignments.length ? 'On it.' : ''), assignments };
    } catch (e: any) {
      console.warn('[crew] dispatch failed', model, e?.message);
    }
  }
  return null;
}
