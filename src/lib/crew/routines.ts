/**
 * Crew routines: owner-defined jobs a crew member runs on a schedule
 * (morning brief, stock watch, debt follow-ups...). Each run posts into the
 * routine's own thread and the activity log.
 */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { crewThink, briefToText } from './brain';
import { loadCrewBrief } from './tools';
import { ensureThread, addMessage, touchThread } from './threads';
import { logActivity } from './manager';
import { getAgent } from './agents';
import { sendWhatsAppText, getInfobipDefaultSender, isInfobipConfigured, normalizePhone } from '@/lib/infobip/client';

export type Cadence = 'hourly' | 'daily' | 'weekly';

export type CrewRoutine = {
  id: string;
  business_id: string;
  agent_id: string;
  name: string;
  instructions: string;
  cadence: Cadence;
  run_hour: number;
  run_weekday: number;
  timezone: string;
  enabled: boolean;
  last_run_at: string | null;
  last_status: string | null;
  next_run_at: string | null;
  thread_id: string | null;
  deliver_whatsapp?: boolean;
  whatsapp_to?: string | null;
  last_delivery_status?: string | null;
  last_delivery_at?: string | null;
  created_at: string;
};

export const ROUTINE_TEMPLATES: Array<
  Pick<CrewRoutine, 'agent_id' | 'name' | 'instructions' | 'cadence' | 'run_hour' | 'run_weekday'>
> = [
  {
    agent_id: 'mo',
    name: 'Morning brief',
    instructions:
      "Give me today's brief: yesterday's sales and profit, cash position, anything running low, who owes me, and the one thing I should do first today.",
    cadence: 'daily',
    run_hour: 7,
    run_weekday: 1,
  },
  {
    agent_id: 'bin',
    name: 'Low stock watch',
    instructions:
      'Check stock levels. List items that are low or out, with suggested reorder quantities. If anything needs ordering, tell me to ask for a restock list so I can approve it.',
    cadence: 'daily',
    run_hour: 9,
    run_weekday: 1,
  },
  {
    agent_id: 'ledger',
    name: 'Debt follow-up',
    instructions:
      'Review who owes me money, oldest and largest first. Suggest who to follow up with this week and what to say.',
    cadence: 'weekly',
    run_hour: 10,
    run_weekday: 1,
  },
  {
    agent_id: 'tally',
    name: 'Weekly profit review',
    instructions:
      "Summarise this week's sales, expenses and profit against last week. Call out the biggest change and why it might have happened.",
    cadence: 'weekly',
    run_hour: 18,
    run_weekday: 5,
  },
];

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function safeTimezone(tz?: string | null): string {
  const candidate = tz || 'Africa/Lagos';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'Africa/Lagos';
  }
}

function localParts(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const weekday = WEEKDAYS[parts.find((p) => p.type === 'weekday')?.value || 'Mon'] ?? 1;
  return { hour, weekday };
}

/** Next top-of-hour (in UTC) that matches the routine's local schedule. */
export function computeNextRun(
  cadence: Cadence,
  runHour: number,
  runWeekday: number,
  tz: string,
  from: Date = new Date()
): Date {
  const start = new Date(from.getTime());
  start.setUTCMinutes(0, 0, 0);
  start.setUTCHours(start.getUTCHours() + 1);
  if (cadence === 'hourly') return start;
  const zone = safeTimezone(tz);
  for (let i = 0; i < 24 * 8; i++) {
    const candidate = new Date(start.getTime() + i * 3600_000);
    const { hour, weekday } = localParts(candidate, zone);
    if (hour === runHour && (cadence === 'daily' || weekday === runWeekday)) return candidate;
  }
  return new Date(start.getTime() + 24 * 3600_000);
}

function clampInt(v: unknown, min: number, max: number, fallback: number) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function normalise(input: Record<string, any>) {
  const cadence: Cadence = ['hourly', 'daily', 'weekly'].includes(input.cadence) ? input.cadence : 'daily';
  return {
    agent_id: String(input.agent_id || input.agentId || 'mo'),
    name: String(input.name || '').trim().slice(0, 80),
    instructions: String(input.instructions || '').trim().slice(0, 2000),
    cadence,
    run_hour: clampInt(input.run_hour ?? input.runHour, 0, 23, 8),
    run_weekday: clampInt(input.run_weekday ?? input.runWeekday, 0, 6, 1),
    timezone: safeTimezone(input.timezone),
    deliver_whatsapp: Boolean(input.deliver_whatsapp),
    whatsapp_to: input.whatsapp_to ? normalizePhone(String(input.whatsapp_to)) || null : null,
  };
}

export async function listRoutines(businessId: string): Promise<CrewRoutine[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_routines')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: true });
  if (error) {
    console.warn('[crew] listRoutines', error.message);
    return [];
  }
  return (data || []) as CrewRoutine[];
}

export async function getRoutine(businessId: string, id: string): Promise<CrewRoutine | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('crew_routines')
    .select('*')
    .eq('business_id', businessId)
    .eq('id', id)
    .maybeSingle();
  return (data || null) as CrewRoutine | null;
}

export async function createRoutine(businessId: string, userId: string, input: Record<string, any>) {
  const row = normalise(input);
  if (!row.name || !row.instructions) throw new Error('Give the routine a name and instructions.');
  if (row.deliver_whatsapp && !row.whatsapp_to) throw new Error('Add the WhatsApp number to send results to.');
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_routines')
    .insert({
      ...row,
      business_id: businessId,
      enabled: input.enabled !== false,
      next_run_at: computeNextRun(row.cadence, row.run_hour, row.run_weekday, row.timezone).toISOString(),
      created_by: userId,
    })
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  await logActivity(businessId, row.agent_id, 'routine_created', row.name);
  return data as CrewRoutine;
}

export async function updateRoutine(businessId: string, id: string, input: Record<string, any>) {
  const current = await getRoutine(businessId, id);
  if (!current) throw new Error('Routine not found');
  const merged = normalise({ ...current, ...input });
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : current.enabled;
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_routines')
    .update({
      ...merged,
      name: merged.name || current.name,
      instructions: merged.instructions || current.instructions,
      enabled,
      next_run_at: enabled
        ? computeNextRun(merged.cadence, merged.run_hour, merged.run_weekday, merged.timezone).toISOString()
        : null,
      updated_at: new Date().toISOString(),
    })
    .eq('business_id', businessId)
    .eq('id', id)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as CrewRoutine;
}

export async function deleteRoutine(businessId: string, id: string) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_routines').delete().eq('business_id', businessId).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function runRoutine(businessId: string, businessName: string, routine: CrewRoutine) {
  const thread = await ensureThread({
    businessId,
    clientKey: `routine-${routine.id}`,
    agentId: routine.agent_id,
    title: routine.name,
    kind: 'routine',
    routineId: routine.id,
  });

  const brief = await loadCrewBrief(businessId, businessName);
  const ai = await crewThink({
    businessId,
    businessName,
    agentId: routine.agent_id,
    message: `Routine "${routine.name}": ${routine.instructions}`,
    brief,
    purpose: 'routine',
  }).catch(() => null);
  const text = ai || `${routine.name}\n\nHere is what the crew can see right now:\n\n${briefToText(brief)}`;

  if (thread) {
    await addMessage(businessId, thread.id, 'agent', routine.agent_id, text);
    await touchThread(businessId, thread.id);
  }

  let delivery: string | null = null;
  if (routine.deliver_whatsapp && routine.whatsapp_to) {
    delivery = await deliverToWhatsApp(routine, text);
  }

  const now = new Date();
  const admin = getSupabaseAdmin();
  await admin
    .from('crew_routines')
    .update({
      last_run_at: now.toISOString(),
      last_status: ai ? 'ok' : 'fallback',
      next_run_at: routine.enabled
        ? computeNextRun(routine.cadence, routine.run_hour, routine.run_weekday, routine.timezone, now).toISOString()
        : null,
      thread_id: thread?.id ?? routine.thread_id,
      ...(delivery ? { last_delivery_status: delivery, last_delivery_at: now.toISOString() } : {}),
      updated_at: now.toISOString(),
    })
    .eq('business_id', businessId)
    .eq('id', routine.id);

  await logActivity(businessId, routine.agent_id, 'routine_run', routine.name, {
    routineId: routine.id,
    threadId: thread?.id,
    source: ai ? 'ai' : 'rules',
  });

  return { text, threadId: thread?.id || null, threadKey: `routine-${routine.id}`, delivery };
}

/** Called by the cron endpoint. Claims each due routine before running it. */
export async function runDueRoutines(limit = 20) {
  const admin = getSupabaseAdmin();
  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from('crew_routines')
    .select('*')
    .eq('enabled', true)
    .lte('next_run_at', nowIso)
    .order('next_run_at', { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);

  let ran = 0;
  let skipped = 0;
  const failures: Array<{ id: string; error: string }> = [];

  for (const routine of (data || []) as CrewRoutine[]) {
    // Claim: push next_run_at forward only if nobody else already did.
    const next = computeNextRun(routine.cadence, routine.run_hour, routine.run_weekday, routine.timezone);
    const { data: claimed } = await admin
      .from('crew_routines')
      .update({ next_run_at: next.toISOString() })
      .eq('id', routine.id)
      .eq('next_run_at', routine.next_run_at as string)
      .select('id')
      .maybeSingle();
    if (!claimed) {
      skipped++;
      continue;
    }
    try {
      const { data: biz } = await admin
        .from('businesses')
        .select('name')
        .eq('id', routine.business_id)
        .maybeSingle();
      await runRoutine(routine.business_id, String((biz as any)?.name || 'Your business'), routine);
      ran++;
    } catch (e: any) {
      failures.push({ id: routine.id, error: e?.message || 'failed' });
      await admin
        .from('crew_routines')
        .update({ last_status: 'error', updated_at: new Date().toISOString() })
        .eq('id', routine.id);
    }
  }

  return { due: (data || []).length, ran, skipped, failures };
}

/** Plain-text WhatsApp version of a routine result. Returns a status string. */
async function deliverToWhatsApp(routine: CrewRoutine, text: string): Promise<string> {
  if (!isInfobipConfigured()) return 'error: WhatsApp is not configured';
  const from = getInfobipDefaultSender();
  if (!from) return 'error: no WhatsApp sender number configured';
  const who = routine.agent_id === 'mo' ? 'Mo' : getAgent(routine.agent_id)?.name || 'Your crew';
  const plain = text
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/^#{1,6}\s*/gm, '')
    .slice(0, 3800);
  const body = `${who} from Busmo Crew | ${routine.name}\n\n${plain}\n\nOpen Busmo Crew to reply or approve tasks.`;
  try {
    const res = await sendWhatsAppText({ from, to: String(routine.whatsapp_to), text: body });
    return res.ok ? 'sent' : `error: ${res.error || res.statusDescription || 'not delivered'}`;
  } catch (e: any) {
    return `error: ${e?.message || 'send failed'}`;
  }
}
