/**
 * Crew Manager — central orchestration.
 * Routes messages, runs tools, drafts tasks, writes activity/memory.
 */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { getAgent, type CrewAgentId } from './agents';
import {
  loadCrewBrief,
  type CrewBrief,
  listLowStock,
  listCreditBalances,
} from './tools';
import { detectTaskFromMessage, runCrewTask } from './tasks';
import { crewThink, crewDispatch, keywordDispatch, type ChatTurn, type CrewAssignment } from './brain';
import { addMemory } from './memory';
import { ensureThread, listMessages, addMessage, touchThread } from './threads';

export type CrewReply = { agent: string; text: string };

export type ManagerChatInput = {
  businessId: string;
  businessName: string;
  userId: string;
  room: string;
  message: string;
  /** Client session key; when set, the conversation is persisted as a thread. */
  threadKey?: string;
  title?: string;
  /** Talk mode: short spoken replies, no extra routing call. */
  voice?: boolean;
  /** Photos the owner attached (public https URLs). */
  images?: string[];
};

function textFromTool(brief: CrewBrief, agent: string): string {
  if (agent === 'tally') {
    const s = brief.sales;
    const e = brief.expenses;
    if (!s.ok) return s.error || 'Tally could not read sales.';
    const st = (s.data as any)?.text;
    const et = e.ok ? (e.data as any)?.text : '';
    return [st?.today, st?.yesterday, et].filter(Boolean).join('\n');
  }
  if (agent === 'bin') {
    const b = brief.lowStock;
    if (!b.ok) return b.error || 'Bin could not read stock.';
    return String((b.data as any)?.text || '');
  }
  if (agent === 'ledger') {
    const c = brief.credit;
    if (!c.ok) return c.error || 'Ledger could not read credit.';
    return String((c.data as any)?.text || '');
  }
  return 'That agent is not on duty yet.';
}

export async function logActivity(
  businessId: string,
  agentId: string | null,
  type: string,
  summary: string,
  payload: Record<string, unknown> = {}
) {
  try {
    const admin = getSupabaseAdmin();
    await admin.from('crew_activities').insert({
      business_id: businessId,
      agent_id: agentId,
      type,
      summary,
      payload,
    });
  } catch (e) {
    console.warn('[crew] activity log failed', e);
  }
}

export async function listTasks(businessId: string, limit = 30) {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_tasks')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    console.warn('[crew] listTasks', error.message);
    return [];
  }
  return data || [];
}

export async function createTask(params: {
  businessId: string;
  agentId: string;
  title: string;
  payload?: Record<string, unknown>;
  createdBy?: string;
  status?: string;
}) {
  const admin = getSupabaseAdmin();
  const row = {
    business_id: params.businessId,
    agent_id: params.agentId,
    title: params.title,
    status: params.status || 'awaiting',
    payload: params.payload || {},
    created_by: params.createdBy || null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await admin.from('crew_tasks').insert(row).select('*').maybeSingle();
  if (error) throw new Error(error.message);
  await logActivity(params.businessId, params.agentId, 'task_created', params.title, {
    taskId: data?.id,
  });
  return data;
}

export async function updateTaskStatus(
  businessId: string,
  taskId: string,
  status: string,
  approvedBy?: string
) {
  const admin = getSupabaseAdmin();
  const patch: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (approvedBy) patch.approved_by = approvedBy;
  const { data, error } = await admin
    .from('crew_tasks')
    .update(patch)
    .eq('id', taskId)
    .eq('business_id', businessId)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  await logActivity(businessId, data?.agent_id || null, 'task_' + status, data?.title || taskId, {
    taskId,
  });
  return data;
}

export async function listActivities(businessId: string, limit = 40) {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_activities')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    console.warn('[crew] listActivities', error.message);
    return [];
  }
  return data || [];
}

export async function remember(
  businessId: string,
  agentId: string,
  content: string,
  kind = 'note'
) {
  try {
    const admin = getSupabaseAdmin();
    await admin.from('crew_memories').insert({
      business_id: businessId,
      agent_id: agentId,
      kind,
      content: content.slice(0, 2000),
    });
  } catch (e) {
    console.warn('[crew] remember failed', e);
  }
}

async function handleChatCore(input: ManagerChatInput): Promise<{ replies: CrewReply[]; task?: any }> {
  const { businessId, businessName, room, message, userId } = input;
  const q = message.trim().toLowerCase();
  const brief = await loadCrewBrief(businessId, businessName);
  const replies: CrewReply[] = [];

  // Task intents: research with real tools, then Tasks tab for approval when needed
  const detected = detectTaskFromMessage(room, message);
  if (detected) {
    try {
      const { task, summary } = await runCrewTask({
        businessId,
        userId,
        agentId: detected.agentId,
        kind: detected.kind,
      });
      const findings = (task?.payload as any)?.findings;
      const detail = findings?.detail ? `\n\n${findings.detail}` : '';
      replies.push({
        agent: detected.agentId,
        text:
          summary +
          detail +
          (task?.status === 'awaiting'
            ? '\n\nOpen the Tasks tab to approve or reject before anything is sent or ordered.'
            : ''),
      });
      await logActivity(businessId, detected.agentId, 'chat_task', message.slice(0, 120), {
        taskId: task?.id,
        kind: detected.kind,
      });
      return { replies, task };
    } catch (e: any) {
      replies.push({
        agent: detected.agentId,
        text: `I could not finish that task: ${e?.message || 'error'}.`,
      });
      return { replies };
    }
  }

  const wantsAll =
    room === 'crew' ||
    room === 'mo' ||
    /why|profit|what.?s wrong|health|overview|how is the business/.test(q);

  if (wantsAll) {
    replies.push({ agent: 'tally', text: textFromTool(brief, 'tally') });
    replies.push({ agent: 'bin', text: textFromTool(brief, 'bin') });
    replies.push({ agent: 'ledger', text: textFromTool(brief, 'ledger') });
  } else if (room === 'bin' || /stock|restock|inventory|product/.test(q)) {
    replies.push({ agent: 'bin', text: textFromTool(brief, 'bin') });
  } else if (room === 'ledger' || /owe|debt|credit|customer/.test(q)) {
    replies.push({ agent: 'ledger', text: textFromTool(brief, 'ledger') });
  } else if (room === 'tally' || /sale|money|revenue|expense|profit|cash/.test(q)) {
    replies.push({ agent: 'tally', text: textFromTool(brief, 'tally') });
  } else if (/staff|shift|attendance/.test(q) || room === 'shift') {
    replies.push({
      agent: 'mo',
      text: 'Shift is still warming up. Staff attendance stays on the Staff page for now.',
    });
  } else {
    if (['tally', 'bin', 'ledger'].includes(room)) replies.push({ agent: room, text: textFromTool(brief, room) });
    else replies.push({ agent: 'mo', text: 'Tell me a bit more about what you need and I will get the right teammate on it.' });
  }

  await logActivity(businessId, room || 'mo', 'chat', message.slice(0, 120), {
    room,
    replyAgents: replies.map((r) => r.agent),
  });
  await remember(
    businessId,
    room === 'mo' || room === 'crew' ? 'mo' : room,
    `User: ${message.slice(0, 200)}`,
    'chat'
  );

  return { replies };
}

export async function getHomePayload(businessId: string, businessName: string) {
  const brief = await loadCrewBrief(businessId, businessName);
  const [tasks, activities] = await Promise.all([
    listTasks(businessId, 20),
    listActivities(businessId, 20),
  ]);
  return {
    ok: true,
    businessId,
    businessName,
    signals: brief.signals,
    tasks,
    activities,
  };
}

/**
 * Entry point for crew chat. Persists the conversation, handles "remember ...",
 * routes approval tasks, and answers with the AI brain grounded in live data,
 * falling back to the rule-based crew when no model is available.
 */
export async function handleChat(
  input: ManagerChatInput
): Promise<{ replies: CrewReply[]; task?: any; threadId?: string }> {
  const { businessId, businessName, room, message, userId } = input;
  const agentId = !room || room === 'crew' || room === 'mo' ? 'mo' : room;

  const thread = input.threadKey
    ? await ensureThread({
        businessId,
        clientKey: input.threadKey,
        agentId,
        title: input.title || 'New chat',
        userId,
      })
    : null;

  const history: ChatTurn[] = thread
    ? (await listMessages(businessId, thread.id, 12)).map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      }))
    : [];
  if (thread) await addMessage(businessId, thread.id, 'user', null, message);

  let result: { replies: CrewReply[]; task?: any };
  const rememberMatch = /^(?:please\s+)?remember(?:\s+that)?[:,]?\s+([\s\S]+)/i.exec(message.trim());

  if (rememberMatch) {
    const fact = rememberMatch[1].trim().slice(0, 1000);
    try {
      await addMemory(businessId, fact, agentId, 'fact', 3);
      await logActivity(businessId, agentId, 'memory_added', fact.slice(0, 120));
      result = {
        replies: [{ agent: agentId, text: `Got it. I'll remember: "${fact}". You can review or delete it under Memory.` }],
      };
    } catch (e: any) {
      result = { replies: [{ agent: agentId, text: `I couldn't save that: ${e?.message || 'error'}.` }] };
    }
  } else if (room.startsWith('hire:')) {
    const ai = await crewThink({ businessId, businessName, agentId, message, history, voice: input.voice, images: input.images }).catch(() => null);
    result = {
      replies: [
        {
          agent: agentId,
          text: ai || "I can't reach my brain right now (the AI service isn't responding). Please try again in a moment.",
        },
      ],
    };
    if (ai) await logActivity(businessId, agentId, 'chat', message.slice(0, 120), { room, source: 'ai' });
  } else if (detectTaskFromMessage(room, message)) {
    result = await handleChatCore(input);
  } else if (agentId === 'mo') {
    result = await runCrewHQ({ businessId, businessName, userId, message, history, voice: input.voice, images: input.images }).catch(async (e) => {
      console.warn('[crew] HQ failed', e?.message);
      return handleChatCore(input);
    });
  } else {
    const ai = await crewThink({ businessId, businessName, agentId, message, history, voice: input.voice, images: input.images }).catch(() => null);
    if (ai) {
      result = { replies: [{ agent: agentId, text: ai }] };
      await logActivity(businessId, agentId, 'chat', message.slice(0, 120), { room, source: 'ai' });
    } else {
      result = await handleChatCore(input);
    }
  }

  if (thread) {
    for (const r of result.replies) await addMessage(businessId, thread.id, 'agent', r.agent, r.text);
    const rename = thread.title === 'New chat' && input.title && input.title !== 'New chat';
    await touchThread(businessId, thread.id, rename ? { title: input.title!.slice(0, 120) } : {});
  }

  return { ...result, threadId: thread?.id };
}

/**
 * Crew HQ: the owner posts a job in the main thread, Mo assigns it to the
 * right teammates, each teammate works their part from live data, and any
 * action that needs sign-off becomes an approval task.
 */
async function runCrewHQ(params: {
  businessId: string;
  businessName: string;
  userId: string;
  message: string;
  history: ChatTurn[];
  voice?: boolean;
  images?: string[];
}): Promise<{ replies: CrewReply[]; task?: any }> {
  const { businessId, businessName, userId, message, history, voice, images } = params;
  // In Talk, use fast keyword routing; Mo answers himself when no job words match.
  const dispatch = voice
    ? keywordDispatch(message)
    : (await crewDispatch({
        businessId,
        businessName,
        message: images?.length ? `${message}\n(The owner attached ${images.length} photo(s).)` : message,
        history,
      }).catch(() => null)) ||
      (process.env.MISTRAL_API_KEY ? null : keywordDispatch(message));

  // Mo needs one detail before he can hand this to the right teammate.
  if (dispatch?.question) {
    await logActivity(businessId, 'mo', 'chat', message.slice(0, 120), { source: 'hq', clarify: true });
    return { replies: [{ agent: 'mo', text: dispatch.question }] };
  }

  if (!dispatch) {
    const ai = await crewThink({ businessId, businessName, agentId: 'mo', message, history, voice, images }).catch(() => null);
    if (!ai) throw new Error('No model reply');
    return { replies: [{ agent: 'mo', text: ai }] };
  }

  const replies: CrewReply[] = dispatch.ack ? [{ agent: 'mo', text: dispatch.ack }] : [];
  if (!dispatch.assignments.length) {
    // General or personal request: Mo answers fully himself.
    const full = await crewThink({ businessId, businessName, agentId: 'mo', message, history, voice, images }).catch(() => null);
    await logActivity(businessId, 'mo', 'chat', message.slice(0, 120), { source: 'hq' });
    return { replies: full ? [{ agent: 'mo', text: full }] : replies };
  }

  const brief = await loadCrewBrief(businessId, businessName);
  const work = await Promise.all(
    dispatch.assignments.map(async (a: CrewAssignment) => {
      const ai = await crewThink({
        businessId,
        businessName,
        agentId: a.agent,
        message: `Mo assigned you this job: ${a.brief}\n\nThe owner's original request: "${message}"\n\nDo your part and report back to the owner directly.`,
        history,
        brief,
        voice,
        images,
      }).catch(() => null);
      const text = ai || textFromTool(brief, a.agent);
      return { assignment: a, text };
    })
  );

  let approvalTask: any;
  for (const { assignment, text } of work) {
    replies.push({ agent: assignment.agent, text });
    try {
      await createTask({
        businessId,
        agentId: assignment.agent,
        title: assignment.brief.slice(0, 140),
        payload: { request: message, summary: text.slice(0, 4000), source: 'hq' },
        createdBy: userId,
        status: 'done',
      });
    } catch (e: any) {
      console.warn('[crew] HQ task log failed', e?.message);
    }

    // If the job needs a real-world action (restock list, follow-ups), queue it for approval.
    const detected = detectTaskFromMessage(assignment.agent, assignment.brief);
    if (detected && !approvalTask) {
      try {
        const run = await runCrewTask({ businessId, userId, agentId: detected.agentId, kind: detected.kind });
        if (run.task?.status === 'awaiting') {
          approvalTask = run.task;
          replies.push({
            agent: detected.agentId,
            text: `I've prepared "${run.task.title}" for you. It's waiting in Tasks for your approval before anything is sent or ordered.`,
          });
        }
      } catch (e: any) {
        console.warn('[crew] HQ approval task failed', e?.message);
      }
    }
  }

  await logActivity(businessId, 'mo', 'hq_dispatch', message.slice(0, 120), {
    agents: dispatch.assignments.map((a) => a.agent),
  });
  return { replies, task: approvalTask };
}
