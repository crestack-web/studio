import { NextRequest, NextResponse } from 'next/server';
import { startOAuth } from '@/lib/crew/oauth';
import { getAuthUser } from '../mo-sales/_auth';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  getHomePayload,
  handleChat,
  listTasks,
  createTask,
  updateTaskStatus,
  listActivities,
} from '@/lib/crew/manager';
import { runCrewTask, type TaskKind } from '@/lib/crew/tasks';
import { listThreads, listMessages, getThreadByKey, deleteThread } from '@/lib/crew/threads';
import {
  listRoutines,
  getRoutine,
  createRoutine,
  updateRoutine,
  deleteRoutine,
  runRoutine,
  ROUTINE_TEMPLATES,
} from '@/lib/crew/routines';
import { listMemories, addMemory, deleteMemory } from '@/lib/crew/memory';
import { listIdentities, saveIdentity, resetIdentity } from '@/lib/crew/identity';
import { PERSONALITIES, CHARACTERS, CUSTOMIZABLE_AGENTS } from '@/lib/crew/identity-shared';
import { getProfile, saveProfile } from '@/lib/crew/profile';
import { listSites, getSite, generateSite, publishSite, unpublishSite, deleteSite, pushSiteToGitHub } from '@/lib/crew/sites';
import { logActivity, remember } from '@/lib/crew/manager';
import { listTeam, hireAgents, releaseAgent } from '@/lib/crew/team';
import { listConnectors, addConnector, deleteConnector, testConnector } from '@/lib/crew/connectors';
import { listDocuments, getDocument, updateDocument, deleteDocument } from '@/lib/crew/documents';
import { getBrand, saveBrand } from '@/lib/crew/brand';
import { storeDataUrlImage } from '@/lib/crew/mistral-tools';
import { listHires, createHire, updateHire, deleteHire, getHire } from '@/lib/crew/hires';
import { JOB_TEMPLATES, sanitizeSchedule, hireAgentId } from '@/lib/crew/hires-shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function resolveBusiness(userId: string) {
  const admin = getSupabaseAdmin();
  const { data: own } = await admin.from('businesses').select('id, name').eq('id', userId).maybeSingle();
  if (own?.id) return { id: String(own.id), name: String((own as any).name || 'Your business') };

  const { data: profile } = await admin.from('users').select('business_id, name').eq('id', userId).maybeSingle();
  const fromProfile = (profile as any)?.business_id ? String((profile as any).business_id) : '';
  if (fromProfile) {
    const { data: biz } = await admin.from('businesses').select('id, name').eq('id', fromProfile).maybeSingle();
    return { id: fromProfile, name: String((biz as any)?.name || 'Your business') };
  }

  const { data: owned } = await admin
    .from('businesses')
    .select('id, name')
    .eq('owner_id', userId)
    .limit(1)
    .maybeSingle();
  if (owned?.id) return { id: String(owned.id), name: String((owned as any).name || 'Your business') };
  return null;
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const business = await resolveBusiness(user.id);
  if (!business) return NextResponse.json({ error: 'No business found for this account' }, { status: 404 });

  const view = req.nextUrl.searchParams.get('view') || 'home';
  if (view === 'brand') {
    const out = await getBrand(business.id);
    return NextResponse.json({ ok: true, ...out });
  }
  if (view === 'documents') {
    const out = await listDocuments(business.id);
    return NextResponse.json({ ok: true, ...out });
  }
  if (view === 'document') {
    const doc = await getDocument(business.id, String(req.nextUrl.searchParams.get('id') || ''));
    if (!doc) return NextResponse.json({ error: 'Document not found' }, { status: 404 });
    return NextResponse.json({ ok: true, document: doc });
  }
  if (view === 'connectors') {
    const out = await listConnectors(business.id);
    return NextResponse.json({ ok: true, ...out });
  }
  if (view === 'tasks') {
    const tasks = await listTasks(business.id);
    return NextResponse.json({ ok: true, businessId: business.id, tasks });
  }
  if (view === 'activity') {
    const activities = await listActivities(business.id);
    return NextResponse.json({ ok: true, businessId: business.id, activities });
  }
  if (view === 'threads') {
    const threads = await listThreads(business.id);
    return NextResponse.json({ ok: true, threads });
  }
  if (view === 'messages') {
    const key = req.nextUrl.searchParams.get('threadKey') || '';
    const id = req.nextUrl.searchParams.get('threadId') || '';
    const thread = key ? await getThreadByKey(business.id, key) : null;
    const threadId = thread?.id || id;
    if (!threadId) return NextResponse.json({ ok: true, messages: [] });
    const messages = await listMessages(business.id, threadId);
    return NextResponse.json({ ok: true, threadId, messages });
  }
  if (view === 'routines') {
    const routines = await listRoutines(business.id);
    const { data: owner } = await getSupabaseAdmin().from('users').select('phone').eq('id', user.id).maybeSingle();
    return NextResponse.json({
      ok: true,
      routines,
      templates: ROUTINE_TEMPLATES,
      ownerPhone: (owner as any)?.phone ? String((owner as any).phone) : '',
    });
  }
  if (view === 'hires') {
    const result = await listHires(business.id);
    return NextResponse.json({ ok: true, ...result, templates: JOB_TEMPLATES });
  }
  if (view === 'team') {
    const result = await listTeam(business.id);
    return NextResponse.json({ ok: true, ...result });
  }
  if (view === 'sites') {
    const result = await listSites(business.id);
    return NextResponse.json({ ok: true, ...result });
  }
  if (view === 'site') {
    const site = await getSite(business.id, req.nextUrl.searchParams.get('id') || '');
    if (!site) return NextResponse.json({ error: 'App not found' }, { status: 404 });
    return NextResponse.json({ ok: true, site });
  }
  if (view === 'profile') {
    const result = await getProfile(business.id);
    return NextResponse.json({ ok: true, ...result });
  }
  if (view === 'identities') {
    const identities = await listIdentities(business.id);
    return NextResponse.json({
      ok: true,
      identities,
      customizable: CUSTOMIZABLE_AGENTS,
      characters: CHARACTERS,
      personalities: Object.entries(PERSONALITIES).map(([key, p]) => ({ key, label: p.label, sample: p.sample })),
    });
  }
  if (view === 'memories') {
    const memories = await listMemories(business.id);
    return NextResponse.json({ ok: true, memories });
  }

  const payload = await getHomePayload(business.id, business.name);
  return NextResponse.json(payload);
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const business = await resolveBusiness(user.id);
  if (!business) return NextResponse.json({ error: 'No business found for this account' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || 'chat');

  if (action === 'chat') {
    const rawImages: string[] = Array.isArray(body.images) ? body.images.filter((x: unknown) => typeof x === 'string').slice(0, 3) : [];
    const message = String(body.message || '').trim() || (rawImages.length ? 'Take a look at this photo.' : '');
    if (!message) return NextResponse.json({ error: 'message required' }, { status: 400 });
    let imageUrls: string[] = [];
    if (rawImages.length) {
      try {
        imageUrls = await Promise.all(rawImages.map((d) => storeDataUrlImage(business.id, d)));
      } catch (e: any) {
        return NextResponse.json({ error: String(e?.message || 'Could not upload the photo').slice(0, 200) }, { status: 400 });
      }
    }
    const result = await handleChat({
      businessId: business.id,
      businessName: business.name,
      userId: user.id,
      room: String(body.room || 'mo'),
      message: imageUrls.length ? `${message}\n\n${imageUrls.map((u) => `![Photo](${u})`).join('\n')}` : message,
      images: imageUrls,
      threadKey: body.threadKey ? String(body.threadKey).slice(0, 120) : undefined,
      title: body.title ? String(body.title).slice(0, 120) : undefined,
      voice: body.voice === true,
    });
    return NextResponse.json({ ok: true, ...result });
  }

  if (action === 'brand_save') {
    try {
      const input = body.brand && typeof body.brand === 'object' ? { ...body.brand } : {};
      if (typeof body.logo === 'string' && body.logo.startsWith('data:image/')) input.logoUrl = await storeDataUrlImage(business.id, body.logo);
      const brand = await saveBrand(business.id, input);
      return NextResponse.json({ ok: true, brand });
    } catch (e: any) {
      return NextResponse.json({ error: String(e?.message || 'Could not save').slice(0, 300) }, { status: 400 });
    }
  }
  if (action === 'feedback') {
    const agent = String(body.agent || 'mo').replace(/[^a-z0-9:_-]/gi, '').slice(0, 60) || 'mo';
    const excerpt = String(body.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    const note = String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const up = body.rating === 'up';
    await remember(
      business.id,
      agent,
      up
        ? `Owner liked this reply, keep doing this: "${excerpt}"`
        : `Owner did not like this reply: "${excerpt}"${note ? `. What they wanted instead: ${note}` : ''}. Avoid repeating this.`,
      'feedback'
    );
    return NextResponse.json({ ok: true });
  }
  if (action === 'document_update') {
    try {
      const document = await updateDocument(business.id, String(body.id || ''), {
        title: typeof body.title === 'string' ? body.title : undefined,
        content: typeof body.content === 'string' ? body.content : undefined,
      });
      return NextResponse.json({ ok: true, document });
    } catch (e: any) {
      return NextResponse.json({ error: String(e?.message || 'Could not save').slice(0, 300) }, { status: 400 });
    }
  }
  if (action === 'document_delete') {
    try {
      const out = await deleteDocument(business.id, String(body.id || ''));
      return NextResponse.json({ ok: true, ...out });
    } catch (e: any) {
      return NextResponse.json({ error: String(e?.message || 'Could not delete').slice(0, 300) }, { status: 400 });
    }
  }
  if (action === 'oauth_start') {
    try {
      const out = await startOAuth(business.id, user.id, { entryId: body.entryId, url: body.url }, new URL(req.url).origin);
      return NextResponse.json({ ok: true, ...out });
    } catch (e: any) {
      return NextResponse.json({ error: String(e?.message || 'Could not start sign-in').slice(0, 300) }, { status: 400 });
    }
  }
  if (action === 'connector_add' || action === 'connector_delete' || action === 'connector_test') {
    try {
      const out =
        action === 'connector_add'
          ? await addConnector(business.id, user.id, {
              kind: body.kind,
              name: body.name,
              url: body.url,
              token: body.token,
              headerName: body.headerName,
              queryParam: body.queryParam,
              extraHeaders: body.extraHeaders,
            })
          : action === 'connector_delete'
            ? await deleteConnector(business.id, String(body.id || ''))
            : await testConnector(business.id, String(body.id || ''));
      return NextResponse.json({ ok: true, ...out });
    } catch (e: any) {
      return NextResponse.json({ error: String(e?.message || 'Connector failed').slice(0, 300) }, { status: 400 });
    }
  }

  if (action === 'create_task') {
    const task = await createTask({
      businessId: business.id,
      agentId: String(body.agentId || 'bin'),
      title: String(body.title || 'Task'),
      payload: body.payload || {},
      createdBy: user.id,
      status: String(body.status || 'awaiting'),
    });
    return NextResponse.json({ ok: true, task });
  }

  if (action === 'update_task') {
    const taskId = String(body.taskId || '');
    const status = String(body.status || '');
    if (!taskId || !status) return NextResponse.json({ error: 'taskId and status required' }, { status: 400 });
    const task = await updateTaskStatus(
      business.id,
      taskId,
      status,
      status === 'approved' || status === 'done' ? user.id : undefined
    );
    return NextResponse.json({ ok: true, task });
  }

  if (action === 'run_task') {
    const kind = String(body.kind || '') as TaskKind;
    const agentId = String(body.agentId || 'bin');
    if (!kind) return NextResponse.json({ error: 'kind required' }, { status: 400 });
    try {
      const result = await runCrewTask({
        businessId: business.id,
        userId: user.id,
        agentId,
        kind,
        title: body.title ? String(body.title) : undefined,
      });
      return NextResponse.json({ ok: true, ...result });
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Task failed' }, { status: 500 });
    }
  }

  try {
    if (action === 'delete_thread') {
      const thread = body.threadKey ? await getThreadByKey(business.id, String(body.threadKey)) : null;
      const threadId = thread?.id || String(body.threadId || '');
      if (!threadId) return NextResponse.json({ error: 'threadId required' }, { status: 400 });
      await deleteThread(business.id, threadId);
      return NextResponse.json({ ok: true });
    }

    if (action === 'routine_create') {
      const routine = await createRoutine(business.id, user.id, body.routine || body);
      return NextResponse.json({ ok: true, routine });
    }
    if (action === 'routine_update') {
      const id = String(body.id || '');
      if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
      const routine = await updateRoutine(business.id, id, body.routine || body);
      return NextResponse.json({ ok: true, routine });
    }
    if (action === 'routine_delete') {
      const id = String(body.id || '');
      if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
      await deleteRoutine(business.id, id);
      return NextResponse.json({ ok: true });
    }
    if (action === 'routine_run') {
      const routine = await getRoutine(business.id, String(body.id || ''));
      if (!routine) return NextResponse.json({ error: 'Routine not found' }, { status: 404 });
      const result = await runRoutine(business.id, business.name, routine);
      return NextResponse.json({ ok: true, ...result });
    }

    if (action === 'hire_create') {
      try {
        const hire = await createHire(business.id, user.id, body.hire || {});
        const schedule = sanitizeSchedule(body.schedule);
        let routine = null;
        if (schedule.cadence !== 'none') {
          routine = await createRoutine(business.id, user.id, {
            agent_id: hireAgentId(hire.id),
            name: `${hire.name}: ${hire.job_title}`.slice(0, 80),
            instructions: hire.instructions,
            cadence: schedule.cadence,
            run_hour: schedule.run_hour,
            run_weekday: schedule.run_weekday,
            timezone: body.timezone,
          }).catch((e: any) => ({ error: e?.message || 'Could not schedule' }));
        }
        return NextResponse.json({ ok: true, hire, routine });
      } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'Could not hire' }, { status: 400 });
      }
    }
    if (action === 'hire_update') {
      try {
        const hire = await updateHire(business.id, String(body.id || ''), body.hire || {});
        return NextResponse.json({ ok: true, hire });
      } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'Could not update' }, { status: 400 });
      }
    }
    if (action === 'hire_delete') {
      const id = String(body.id || '');
      if (!(await getHire(business.id, id))) return NextResponse.json({ error: 'Crew member not found' }, { status: 404 });
      await deleteHire(business.id, id);
      return NextResponse.json({ ok: true });
    }
    if (action === 'site_generate' || action === 'site_publish' || action === 'site_unpublish' || action === 'site_delete' || action === 'site_push_github') {
      try {
        if (action === 'site_generate') {
          const site = await generateSite(business.id, user.id, { id: body.id, prompt: body.prompt });
          await logActivity(business.id, 'spark', 'app_built', site.title).catch(() => {});
          return NextResponse.json({ ok: true, site });
        }
        const id = String(body.id || '');
        if (action === 'site_publish') {
          const site = await publishSite(business.id, id, body.slug);
          await logActivity(business.id, 'spark', 'app_published', site.title).catch(() => {});
          return NextResponse.json({ ok: true, site });
        }
        if (action === 'site_push_github') {
          const result = await pushSiteToGitHub(business.id, id, {
            token: body.token,
            repo: body.repo,
            createRepo: body.createRepo !== false,
            makePublicWithPages: body.pages === true,
          });
          await logActivity(business.id, 'spark', 'app_pushed_github', result.repoUrl).catch(() => {});
          return NextResponse.json({ ok: true, ...result });
        }
        if (action === 'site_unpublish') {
          await unpublishSite(business.id, id);
          return NextResponse.json({ ok: true });
        }
        await deleteSite(business.id, id);
        return NextResponse.json({ ok: true });
      } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'Something went wrong' }, { status: 400 });
      }
    }
    if (action === 'team_hire' || action === 'team_release') {
      try {
        const result =
          action === 'team_hire'
            ? await hireAgents(business.id, user.id, body.agentIds)
            : await releaseAgent(business.id, String(body.agentId || ''));
        return NextResponse.json({ ok: true, ...result });
      } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'Could not update your crew' }, { status: 400 });
      }
    }
    if (action === 'profile_save') {
      try {
        const profile = await saveProfile(business.id, user.id, body);
        return NextResponse.json({ ok: true, profile });
      } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'Could not save' }, { status: 400 });
      }
    }
    if (action === 'identity_save') {
      try {
        const identity = await saveIdentity(business.id, user.id, body);
        return NextResponse.json({ ok: true, identity });
      } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'Could not save' }, { status: 400 });
      }
    }
    if (action === 'identity_reset') {
      await resetIdentity(business.id, String(body.agentId || ''));
      return NextResponse.json({ ok: true });
    }

    if (action === 'memory_add') {
      const content = String(body.content || '').trim();
      if (!content) return NextResponse.json({ error: 'content required' }, { status: 400 });
      const memory = await addMemory(business.id, content, String(body.agentId || 'mo'), 'fact', 3);
      return NextResponse.json({ ok: true, memory });
    }
    if (action === 'memory_delete') {
      const id = String(body.id || '');
      if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
      await deleteMemory(business.id, id);
      return NextResponse.json({ ok: true });
    }
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Request failed' }, { status: 500 });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

