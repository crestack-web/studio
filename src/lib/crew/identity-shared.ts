/**
 * Crew identity helpers shared by the client and server. Pure: no imports,
 * so they can be unit-tested directly.
 *
 * Only the four crew members who are on duty can be customised. Personality
 * is chosen from fixed presets (never free text) so owner input cannot rewrite
 * the crew's safety rules; the only free text that reaches the AI prompt is a
 * sanitised display name of at most 24 characters.
 */

export const CUSTOMIZABLE_AGENTS = ['mo', 'tally', 'bin', 'ledger', 'shift', 'pulse', 'nib', 'brief', 'host', 'kobo', 'sage', 'echo', 'scout', 'nest', 'juno', 'pilot', 'spark', 'stash', 'tote', 'sum', 'dial', 'brew', 'snap', 'boost', 'fern'] as const;
export type CustomizableAgent = (typeof CUSTOMIZABLE_AGENTS)[number];

export const DEFAULT_NAMES: Record<string, string> = {
  mo: 'Mo',
  tally: 'Tally',
  bin: 'Bin',
  ledger: 'Ledger',
  shift: 'Shift',
  pulse: 'Pulse',
  nib: 'Nib',
  brief: 'Brief',
  host: 'Host',
  kobo: 'Kobo',
  sage: 'Sage',
  echo: 'Echo',
  scout: 'Scout',
  nest: 'Nest',
  juno: 'Juno',
  pilot: 'Pilot',
  spark: 'Spark',
  stash: 'Stash',
  tote: 'Tote',
  sum: 'Sum',
  dial: 'Dial',
  brew: 'Brew',
  snap: 'Snap',
  boost: 'Boost',
  fern: 'Fern',
};

export type PersonalityKey = 'warm' | 'precise' | 'straight' | 'hype' | 'patient';

export const PERSONALITIES: Record<PersonalityKey, { label: string; sample: string; voice: string }> = {
  warm: {
    label: 'Warm & cheeky',
    sample: "Sales are up 12% on last week. Nice one. Let's keep it going.",
    voice: 'Warm, quick and a little cheeky. Encouraging, celebrates wins, keeps it light.',
  },
  precise: {
    label: 'Calm & precise',
    sample: 'Revenue: up 12% week on week. Margin unchanged. One item low on stock.',
    voice: 'Calm, precise and to the point. Numbers first, no fluff, short sentences.',
  },
  straight: {
    label: 'Straight-talking',
    sample: "Three customers owe you over 30 days. Call Ada first. It's the biggest.",
    voice: 'Direct and honest. Flags problems plainly and says exactly what to do next.',
  },
  hype: {
    label: 'Hype coach',
    sample: "You're close to your best week this month. Two more sales and you beat it!",
    voice: 'High-energy and motivating, like a coach. Pushes the owner to act today, never pushy about money.',
  },
  patient: {
    label: 'Patient teacher',
    sample: 'Profit is what is left after costs. This week that was N45,000. Here is why.',
    voice: 'Patient and clear. Explains simply and assumes no finance knowledge.',
  },
};

export const PERSONALITY_KEYS = Object.keys(PERSONALITIES) as PersonalityKey[];

/** Looks the owner can pick from. Uses the illustrations already shipped in /public/crew. */
export const CHARACTERS: Array<{ key: string; label: string; src: string }> = [
  { key: 'tally', label: 'Purple dial', src: '/crew/tally.png' },
  { key: 'bin', label: 'Box', src: '/crew/bin.png' },
  { key: 'ledger', label: 'Book', src: '/crew/ledger.png' },
  { key: 'shift', label: 'Time card', src: '/crew/shift.png' },
  { key: 'pulse', label: 'Heart', src: '/crew/pulse.png' },
  { key: 'nib', label: 'Pen nib', src: '/crew/nib.png' },
  { key: 'brief', label: 'Briefcase', src: '/crew/brief.png' },
  { key: 'host', label: 'Service bell', src: '/crew/host.png' },
  { key: 'mo', label: 'Walkie-talkie', src: '/crew/mo.png' },
  { key: 'kobo', label: 'Coin purse', src: '/crew/kobo.png' },
  { key: 'sage', label: 'Alarm clock', src: '/crew/sage.png' },
  { key: 'echo', label: 'Megaphone', src: '/crew/echo.png' },
  { key: 'scout', label: 'Compass', src: '/crew/scout.png' },
  { key: 'nest', label: 'Little house', src: '/crew/nest.png' },
  { key: 'juno', label: 'Envelope', src: '/crew/juno.png' },
  { key: 'pilot', label: 'Parcel', src: '/crew/pilot.png' },
  { key: 'spark', label: 'Light bulb', src: '/crew/spark.png' },
  { key: 'piggy', label: 'Piggy bank', src: '/crew/looks/piggy.png' },
  { key: 'bag', label: 'Shopping bag', src: '/crew/looks/bag.png' },
  { key: 'calc', label: 'Calculator', src: '/crew/looks/calc.png' },
  { key: 'phone', label: 'Phone', src: '/crew/looks/phone.png' },
  { key: 'mug', label: 'Coffee mug', src: '/crew/looks/mug.png' },
  { key: 'camera', label: 'Camera', src: '/crew/looks/camera.png' },
  { key: 'rocket', label: 'Rocket', src: '/crew/looks/rocket.png' },
  { key: 'plant', label: 'Potted plant', src: '/crew/looks/plant.png' },
];

export type CrewIdentity = {
  agent_id: string;
  display_name: string | null;
  character_key: string | null;
  personality: PersonalityKey | null;
  focus?: string | null;
};

export function isCustomizable(agentId: string): agentId is CustomizableAgent {
  return (CUSTOMIZABLE_AGENTS as readonly string[]).includes(agentId);
}

/**
 * Returns a safe display name or null if empty. Throws on names that are not
 * allowed (links, too long after cleaning, no letters).
 */
export function sanitizeName(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw)
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (/https?:|www\.|\.(com|io|ng|net|org)\b|@/i.test(text)) throw new Error('Names cannot contain links or emails.');
  const cleaned = text.replace(/[^\p{L}\p{N} .'-]/gu, '').replace(/\s+/g, ' ').trim();
  if (!cleaned || !/\p{L}/u.test(cleaned)) throw new Error('Use letters in the name.');
  if (cleaned.length > 24) throw new Error('Keep names to 24 characters or fewer.');
  return cleaned;
}

export function isPersonality(value: unknown): value is PersonalityKey {
  return typeof value === 'string' && (PERSONALITY_KEYS as string[]).includes(value);
}

export function isCharacter(value: unknown): boolean {
  return typeof value === 'string' && CHARACTERS.some((c) => c.key === value);
}

/** Resolve the name, look and personality voice for an agent, falling back to defaults. */
export function resolveIdentity(agentId: string, identities: CrewIdentity[] = []) {
  const id = !agentId || agentId === 'crew' ? 'mo' : agentId;
  const row = identities.find((i) => i.agent_id === id);
  const character = row?.character_key ? CHARACTERS.find((c) => c.key === row.character_key) : undefined;
  return {
    id,
    name: row?.display_name || DEFAULT_NAMES[id] || id,
    avatar: character?.src || null,
    personality: row?.personality || null,
    voice: row?.personality && isPersonality(row.personality) ? PERSONALITIES[row.personality].voice : null,
    focus: row?.focus || null,
  };
}

/** Names must be unique within a crew so the owner can tell teammates apart. */
export function findNameClash(agentId: string, name: string, identities: CrewIdentity[]): string | null {
  const wanted = name.toLowerCase();
  for (const id of CUSTOMIZABLE_AGENTS) {
    if (id === agentId) continue;
    if (resolveIdentity(id, identities).name.toLowerCase() === wanted) return id;
  }
  return null;
}

/** Owner's own words about what a crew member should focus on. */
export function sanitizeFocus(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw)
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (text.length > 400) throw new Error('Keep the focus to 400 characters or fewer.');
  return text;
}
