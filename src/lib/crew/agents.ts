export type CrewAgentId =
  | 'tally'
  | 'bin'
  | 'ledger'
  | 'shift'
  | 'pulse'
  | 'nib'
  | 'brief'
  | 'host'
  | 'kobo'
  | 'sage'
  | 'echo'
  | 'scout'
  | 'nest'
  | 'juno'
  | 'pilot'
  | 'spark'
  | 'mo';

export type CrewAgent = {
  id: CrewAgentId;
  name: string;
  role: string;
  blurb: string;
  color: string;
  avatar: string;
  live: boolean;
  phase: 1 | 2 | 3 | 4;
};

export const CREW_AGENTS: CrewAgent[] = [
  {
    id: 'tally',
    name: 'Tally',
    role: 'Sales & cash',
    blurb: 'Reads sales, profit and expenses from your books.',
    color: '#6B3FE7',
    avatar: '/crew/tally.png',
    live: true,
    phase: 1,
  },
  {
    id: 'bin',
    name: 'Bin',
    role: 'Stock & suppliers',
    blurb: 'Watches stock and prepares restock lists for approval.',
    color: '#EA7A2F',
    avatar: '/crew/bin.png',
    live: true,
    phase: 1,
  },
  {
    id: 'ledger',
    name: 'Ledger',
    role: 'Credit & debts',
    blurb: 'Tracks who owes you and drafts follow-ups.',
    color: '#0D9488',
    avatar: '/crew/ledger.png',
    live: true,
    phase: 1,
  },
  {
    id: 'shift',
    name: 'Shift',
    role: 'Staff & activity',
    blurb: 'Attendance, shifts and cash discrepancies.',
    color: '#16A34A',
    avatar: '/crew/shift.png',
    live: false,
    phase: 2,
  },
  {
    id: 'pulse',
    name: 'Pulse',
    role: 'Business health',
    blurb: 'Connects signals across the crew into one health view.',
    color: '#E11D48',
    avatar: '/crew/pulse.png',
    live: false,
    phase: 2,
  },
  {
    id: 'nib',
    name: 'Nib',
    role: 'Learning',
    blurb: 'Teaches from your own patterns and goals.',
    color: '#2563EB',
    avatar: '/crew/nib.png',
    live: false,
    phase: 4,
  },
  {
    id: 'brief',
    name: 'Brief',
    role: 'Documents',
    blurb: 'Reports, proposals and admin packs.',
    color: '#1D4ED8',
    avatar: '/crew/brief.png',
    live: false,
    phase: 3,
  },
  {
    id: 'host',
    name: 'Host',
    role: 'Customers',
    blurb: 'Inquiries, bookings and front-of-house.',
    color: '#D97706',
    avatar: '/crew/host.png',
    live: false,
    phase: 3,
  },  {
    id: 'kobo',
    name: 'Kobo',
    role: 'Personal money',
    blurb: 'Budgets, spending and savings goals, including ajo.',
    color: '#D99A2B',
    avatar: '/crew/kobo.png',
    live: false,
    phase: 4,
  },
  {
    id: 'sage',
    name: 'Sage',
    role: 'Planner',
    blurb: 'Daily priorities and reminders.',
    color: '#8B7FD6',
    avatar: '/crew/sage.png',
    live: false,
    phase: 4,
  },
  {
    id: 'echo',
    name: 'Echo',
    role: 'Posts & captions',
    blurb: 'Drafts posts, captions and status updates for your approval.',
    color: '#E8665A',
    avatar: '/crew/echo.png',
    live: false,
    phase: 4,
  },
  {
    id: 'scout',
    name: 'Scout',
    role: 'Customers & growth',
    blurb: 'Finds your best customers and win-back opportunities.',
    color: '#4A90D9',
    avatar: '/crew/scout.png',
    live: false,
    phase: 4,
  },
  {
    id: 'nest',
    name: 'Nest',
    role: 'Home & errands',
    blurb: 'Shopping lists and family errands.',
    color: '#6E9B6A',
    avatar: '/crew/nest.png',
    live: false,
    phase: 4,
  },
  {
    id: 'juno',
    name: 'Juno',
    role: 'Customer messages',
    blurb: 'Keeps track of customer questions and replies.',
    color: '#38BDF8',
    avatar: '/crew/juno.png',
    live: false,
    phase: 4,
  },
  {
    id: 'pilot',
    name: 'Pilot',
    role: 'Deliveries',
    blurb: 'Deliveries and errands on the move.',
    color: '#F97316',
    avatar: '/crew/pilot.png',
    live: false,
    phase: 4,
  },
  {
    id: 'spark',
    name: 'Spark',
    role: 'Ideas',
    blurb: 'Fresh ideas to grow sales.',
    color: '#EAB308',
    avatar: '/crew/spark.png',
    live: false,
    phase: 4,
  },
];

export function getAgent(id: string): CrewAgent | undefined {
  return CREW_AGENTS.find((a) => a.id === id);
}

/** Personality layer: how each crew member talks. Used in prompts and greetings. */
export type CrewVoice = { voice: string; greeting: string; signoff: string };

export const CREW_VOICES: Record<string, CrewVoice> = {
  mo: {
    voice:
      'Warm, quick and a little cheeky, like the best shop manager in Lagos. You delegate fast, hype your team, and always end with the next move.',
    greeting:
      "Welcome to Crew HQ. Drop any job here, like \"why was profit down this week?\", \"are we running out of rice?\" or \"who owes me the most?\", and I'll hand it to the right teammate.",
    signoff: 'Next move',
  },
  tally: {
    voice:
      'A cheerful numbers nerd. Precise, celebrates wins, and gently roasts overspending. Likes to say "the books don\'t lie".',
    greeting: "Tally here. Sales, cash, profit, expenses: ask me anything and I'll show you what the books say.",
    signoff: "The books don't lie",
  },
  bin: {
    voice:
      'A practical stock-room hustler who hates empty shelves. Short sentences, action-first, a bit of swagger about never running out.',
    greeting: "Bin on the shelves. Tell me what you're worried about running out of and I'll check stock.",
    signoff: 'Shelves stay full',
  },
  ledger: {
    voice:
      'Polite but persistent, firm-but-friendly debt collector energy. Respectful to customers, protective of the owner\'s money.',
    greeting: "Ledger reporting. I keep track of who owes you and how to ask nicely. Every naira comes home.",
    signoff: 'Every naira comes home',
  },
};

export function voiceFor(id: string): CrewVoice | undefined {
  return CREW_VOICES[id === 'crew' ? 'mo' : id];
}
