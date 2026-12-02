import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '../../mo-sales/_auth';
import { runCodeAgent } from '@/lib/crew/code-agent';
import { parseRepo, checkGithubToken } from '@/lib/crew/sites-shared';
import { redact, type AgentEvent } from '@/lib/crew/code-shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Runs the Crew coding agent and streams progress as NDJSON lines
 * (one AgentEvent per line). The GitHub token arrives in the body, is used
 * for this request only, and is never stored or logged.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  let token: string;
  let owner: string | null;
  let name: string;
  try {
    token = checkGithubToken(body.token);
    ({ owner, name } = parseRepo(body.repo));
    if (!owner) throw new Error('Choose a repository as owner/name.');
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Invalid request' }, { status: 400 });
  }
  const task = String(body.task || '').trim();
  if (task.length < 5) return NextResponse.json({ error: 'Describe what you want built or changed.' }, { status: 400 });
  if (task.length > 4000) return NextResponse.json({ error: 'Keep the request under 4,000 characters.' }, { status: 400 });
  const base = body.base ? String(body.base).slice(0, 200) : undefined;
  const continueBranch = body.continueBranch ? String(body.continueBranch).slice(0, 200) : undefined;
  const budget = Math.min(280_000, Math.max(30_000, Number(process.env.CREW_CODE_MAX_MS) || 240_000));

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      const emit = (e: AgentEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
      try {
        await runCodeAgent({
          token,
          owner: owner as string,
          repo: name,
          task,
          base,
          continueBranch,
          openPr: body.openPr !== false,
          deadline: Date.now() + budget,
          emit,
        });
      } catch (e: any) {
        emit({ type: 'error', message: redact(e?.message || 'Something went wrong.') });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}
