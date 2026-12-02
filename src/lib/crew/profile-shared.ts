/**
 * Crew onboarding profile: shared, dependency-free helpers.
 *
 * Every answer is a fixed choice (no free text), so onboarding never puts
 * arbitrary personal text into AI prompts. "status" is honest about what each
 * area can do today: 'live' areas have real Busmo data tools; 'chat' areas only
 * get general chat + memory until dedicated tools exist.
 */

export type UseType = 'business' | 'side_hustle' | 'personal';

export const USE_TYPES: Record<UseType, { label: string; hint: string }> = {
  business: { label: 'I run a business', hint: 'Shop, store, services or a team' },
  side_hustle: { label: 'Side hustle + personal', hint: 'A bit of both' },
  personal: { label: 'Mostly personal', hint: 'My day, my money, my plans' },
};

export type FocusKey =
  | 'sales_cash'
  | 'stock'
  | 'debts'
  | 'customers'
  | 'content'
  | 'plan_day'
  | 'spending'
  | 'savings'
  | 'home';

export const FOCUS_AREAS: Record<
  FocusKey,
  { label: string; group: 'business' | 'personal'; status: 'live' | 'chat'; agent: string }
> = {
  sales_cash: { label: 'Sales, cash and profit', group: 'business', status: 'live', agent: 'tally' },
  stock: { label: 'Stock and restocking', group: 'business', status: 'live', agent: 'bin' },
  debts: { label: 'Who owes me money', group: 'business', status: 'live', agent: 'ledger' },
  customers: { label: 'Customers and growth', group: 'business', status: 'chat', agent: 'scout' },
  content: { label: 'Posts and captions', group: 'business', status: 'chat', agent: 'echo' },
  plan_day: { label: 'Plan my day', group: 'personal', status: 'chat', agent: 'sage' },
  spending: { label: 'Track my spending', group: 'personal', status: 'chat', agent: 'kobo' },
  savings: { label: 'Savings and ajo', group: 'personal', status: 'chat', agent: 'kobo' },
  home: { label: 'Home and family errands', group: 'personal', status: 'chat', agent: 'nest' },
};

export const FOCUS_KEYS = Object.keys(FOCUS_AREAS) as FocusKey[];

/** Concept characters: shown in onboarding as "coming soon" so owners can vote. Not built. */
export const CONCEPT_CHARACTERS: Record<string, { name: string; role: string; color: string; src: string }> = {
  kobo: { src: '/crew/kobo.png', name: 'Kobo', role: 'Personal money and savings', color: '#D99A2B' },
  sage: { src: '/crew/sage.png', name: 'Sage', role: 'Daily planner and reminders', color: '#8B7FD6' },
  echo: { src: '/crew/echo.png', name: 'Echo', role: 'Content and social drafts', color: '#E8665A' },
  scout: { src: '/crew/scout.png', name: 'Scout', role: 'Customers and growth', color: '#4A90D9' },
  nest: { src: '/crew/nest.png', name: 'Nest', role: 'Home and family errands', color: '#6E9B6A' },
  juno: { src: '/crew/juno.png', name: 'Juno', role: 'Customer messages and inbox', color: '#38BDF8' },
  pilot: { src: '/crew/pilot.png', name: 'Pilot', role: 'Deliveries and errands', color: '#F97316' },
  spark: { src: '/crew/spark.png', name: 'Spark', role: 'Ideas and growth', color: '#EAB308' },
};

export const LIVE_AGENTS = ['mo', 'tally', 'bin', 'ledger'] as const;

export type CrewProfile = {
  use_type: UseType;
  focus_areas: FocusKey[];
  wanted_characters: string[];
  privacy_ack_at: string | null;
  completed_at: string | null;
};

export function isUseType(v: unknown): v is UseType {
  return typeof v === 'string' && v in USE_TYPES;
}

/** Validate and normalise onboarding answers. Throws on invalid input. */
export function sanitizeProfile(input: {
  useType?: unknown;
  focusAreas?: unknown;
  wantedCharacters?: unknown;
  privacyAck?: unknown;
}) {
  if (!isUseType(input.useType)) throw new Error('Choose how you will use Crew.');
  const focus = Array.isArray(input.focusAreas)
    ? Array.from(new Set(input.focusAreas.map(String).filter((k): k is FocusKey => k in FOCUS_AREAS)))
    : [];
  if (!focus.length) throw new Error('Pick at least one thing for your crew to help with.');
  const wanted = Array.isArray(input.wantedCharacters)
    ? Array.from(new Set(input.wantedCharacters.map(String).filter((k) => k in CONCEPT_CHARACTERS)))
    : [];
  if (input.privacyAck !== true) throw new Error('Please confirm you have read how your data is handled.');
  return { use_type: input.useType, focus_areas: focus, wanted_characters: wanted };
}

const FOCUS_TO_CREW: Record<FocusKey, string[]> = {
  sales_cash: ['tally', 'pulse'],
  stock: ['bin', 'pilot'],
  debts: ['ledger', 'juno'],
  customers: ['host', 'scout', 'juno'],
  content: ['echo'],
  plan_day: ['sage'],
  spending: ['kobo'],
  savings: ['kobo'],
  home: ['nest'],
};

/**
 * Crew members to suggest hiring, best first, based on how the owner uses Crew
 * and what they want help with. Mo (the lead) is always included and not listed.
 */
export function recommendCrew(focus: FocusKey[], useType: UseType | null = null, max = 6): string[] {
  const picks: string[] = [];
  const add = (id: string) => {
    if (!picks.includes(id)) picks.push(id);
  };
  for (const f of focus) (FOCUS_TO_CREW[f] || []).slice(0, 1).forEach(add);
  for (const f of focus) (FOCUS_TO_CREW[f] || []).slice(1).forEach(add);
  if (useType === 'business') ['pulse', 'brief'].forEach(add);
  if (useType === 'side_hustle') ['echo', 'kobo'].forEach(add);
  if (useType === 'personal') ['sage', 'kobo'].forEach(add);
  return picks.slice(0, max);
}

/** Concept characters relevant to chosen areas (for the "coming soon" row). */
export function relevantConcepts(focus: FocusKey[]): string[] {
  const set = new Set<string>();
  for (const f of focus) {
    const a = FOCUS_AREAS[f]?.agent;
    if (a && a in CONCEPT_CHARACTERS) set.add(a);
  }
  return Array.from(set);
}

const JOBS: Record<FocusKey, string> = {
  sales_cash: 'How did my sales and profit look this week?',
  stock: 'What is running low and what should I restock?',
  debts: 'Who owes me money and who should I follow up with first?',
  customers: 'Who are my best customers from my recent sales?',
  content: 'Write three short WhatsApp status ideas for my business.',
  plan_day: 'Help me plan the top three things to do today.',
  spending: 'Help me set a simple weekly spending plan.',
  savings: 'Help me plan how much to save each week for a goal.',
  home: 'Make me a shopping list for the week.',
};

export function suggestedJobs(focus: FocusKey[], max = 3): string[] {
  const ordered = [...focus].sort(
    (a, b) => Number(FOCUS_AREAS[b].status === 'live') - Number(FOCUS_AREAS[a].status === 'live')
  );
  return ordered.slice(0, max).map((f) => JOBS[f]);
}

/** Short, fixed-vocabulary line for the AI prompt. No free text. */
export function profileToPrompt(profile: Pick<CrewProfile, 'use_type' | 'focus_areas'> | null): string {
  if (!profile) return '';
  const areas = profile.focus_areas.map((f) => FOCUS_AREAS[f]?.label).filter(Boolean);
  const chatOnly = profile.focus_areas.filter((f) => FOCUS_AREAS[f]?.status === 'chat').map((f) => FOCUS_AREAS[f].label);
  return [
    `Owner profile: ${USE_TYPES[profile.use_type]?.label || 'unknown'}. Wants help with: ${areas.join(', ') || 'not set'}.`,
    chatOnly.length
      ? `For ${chatOnly.join(', ')} you have no connected data or tools: help by talking it through, and say plainly when you cannot see or do something.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}
