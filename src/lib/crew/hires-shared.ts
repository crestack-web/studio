/**
 * "Hire a crew member": owner-created crew members with their own job.
 * Shared, dependency-free helpers (validation, job templates, ids).
 *
 * A hire gets the same safety rules as the built-in crew (no invented numbers,
 * nothing sent/ordered/paid without approval). Its job description is the
 * owner's own instruction to their own bot; it is length-limited and placed
 * after the fixed rules in the prompt.
 */
import { sanitizeName, isPersonality, isCharacter, type PersonalityKey } from './identity-shared';

export const HIRE_PREFIX = 'hire:';
export const MAX_HIRES = 12;

export function isHireId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(HIRE_PREFIX) && id.length > HIRE_PREFIX.length;
}
export function hireIdFrom(agentId: string) {
  return agentId.slice(HIRE_PREFIX.length);
}
export function hireAgentId(id: string) {
  return `${HIRE_PREFIX}${id}`;
}

export type HireSchedule = { cadence: 'none' | 'daily' | 'weekly'; run_hour: number; run_weekday: number };

export type JobTemplate = {
  key: string;
  title: string;
  name: string;
  character: string;
  personality: PersonalityKey;
  instructions: string;
  schedule: HireSchedule;
  /** 'data' = uses Busmo sales/stock/credit data today; 'chat' = works only from what the owner tells it. */
  power: 'data' | 'chat';
  group: 'business' | 'personal';
};

export const JOB_TEMPLATES: JobTemplate[] = [
  {
    key: 'sales_reporter',
    title: 'Daily sales reporter',
    name: 'Penny',
    character: 'tally',
    personality: 'precise',
    instructions:
      "Every morning, report yesterday's sales, profit and cash in three lines, then flag anything unusual compared with the week before.",
    schedule: { cadence: 'daily', run_hour: 8, run_weekday: 1 },
    power: 'data',
    group: 'business',
  },
  {
    key: 'debt_assistant',
    title: 'Debt collection assistant',
    name: 'Kemi',
    character: 'ledger',
    personality: 'straight',
    instructions:
      'Review who owes me money, oldest and largest first. Draft a short, polite follow-up message for each one for me to send myself.',
    schedule: { cadence: 'weekly', run_hour: 10, run_weekday: 1 },
    power: 'data',
    group: 'business',
  },
  {
    key: 'stock_watcher',
    title: 'Stock watcher',
    name: 'Bayo',
    character: 'bin',
    personality: 'straight',
    instructions: 'Check stock levels. List what is low or out, and suggest how much to reorder. Never place orders.',
    schedule: { cadence: 'daily', run_hour: 9, run_weekday: 1 },
    power: 'data',
    group: 'business',
  },
  {
    key: 'money_review',
    title: 'Weekly money review',
    name: 'Ada',
    character: 'pulse',
    personality: 'patient',
    instructions:
      "Every Friday, compare this week's sales and expenses with last week, explain the biggest change simply, and suggest one thing to do next week.",
    schedule: { cadence: 'weekly', run_hour: 18, run_weekday: 5 },
    power: 'data',
    group: 'business',
  },
  {
    key: 'content_writer',
    title: 'Content writer',
    name: 'Echo',
    character: 'echo',
    personality: 'warm',
    instructions:
      'Write three short post or WhatsApp status ideas for my business when I ask. I review and post them myself.',
    schedule: { cadence: 'none', run_hour: 9, run_weekday: 1 },
    power: 'chat',
    group: 'business',
  },
  {
    key: 'day_planner',
    title: 'Personal day planner',
    name: 'Sage',
    character: 'sage',
    personality: 'warm',
    instructions: 'Each morning, help me pick the top three things to do today and keep me focused. Ask what is on my plate.',
    schedule: { cadence: 'daily', run_hour: 7, run_weekday: 1 },
    power: 'chat',
    group: 'personal',
  },
  {
    key: 'budget_buddy',
    title: 'Personal budget buddy',
    name: 'Kobo',
    character: 'kobo',
    personality: 'patient',
    instructions: 'Help me plan a simple weekly budget and savings target from what I tell you. Check in every Sunday.',
    schedule: { cadence: 'weekly', run_hour: 19, run_weekday: 0 },
    power: 'chat',
    group: 'personal',
  },
];

export function findTemplate(key: unknown): JobTemplate | undefined {
  return JOB_TEMPLATES.find((t) => t.key === key);
}

export type CrewHire = {
  id: string;
  name: string;
  job_title: string;
  instructions: string;
  character_key: string | null;
  personality: PersonalityKey | null;
  template_key: string | null;
  status: 'active' | 'paused';
  created_at?: string;
};

/** Validate and normalise a hire. Throws a readable error on bad input. */
export function sanitizeHire(input: {
  name?: unknown;
  jobTitle?: unknown;
  instructions?: unknown;
  characterKey?: unknown;
  personality?: unknown;
  templateKey?: unknown;
}) {
  const name = sanitizeName(input.name);
  if (!name) throw new Error('Give your new crew member a name.');
  const title = String(input.jobTitle ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title) throw new Error('Give the job a title.');
  if (title.length > 40) throw new Error('Keep the job title to 40 characters or fewer.');
  const instructions = String(input.instructions ?? '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .trim();
  if (instructions.length < 10) throw new Error('Describe the job in a sentence or two.');
  if (instructions.length > 1200) throw new Error('Keep the job description under 1,200 characters.');
  const character = input.characterKey ? String(input.characterKey) : null;
  if (character && !isCharacter(character)) throw new Error('Unknown look.');
  const personality = input.personality ? String(input.personality) : null;
  if (personality && !isPersonality(personality)) throw new Error('Unknown personality.');
  const template = input.templateKey && findTemplate(input.templateKey) ? String(input.templateKey) : null;
  return {
    name,
    job_title: title,
    instructions,
    character_key: character,
    personality: personality as PersonalityKey | null,
    template_key: template,
  };
}

export function sanitizeSchedule(input: unknown): HireSchedule {
  const s = (input || {}) as Record<string, unknown>;
  const cadence = s.cadence === 'daily' || s.cadence === 'weekly' ? s.cadence : 'none';
  const hour = Math.max(0, Math.min(23, Math.round(Number(s.run_hour ?? 8)) || 0));
  const weekday = Math.max(0, Math.min(6, Math.round(Number(s.run_weekday ?? 1)) || 0));
  return { cadence, run_hour: hour, run_weekday: weekday };
}
