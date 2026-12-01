import { NextRequest, NextResponse } from 'next/server';
import { runDueRoutines } from '@/lib/crew/routines';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Runs every due Crew routine. Call this hourly from a scheduler
 * (Cloud Scheduler, cron-job.org, GitHub Actions...) with
 * `Authorization: Bearer $CRON_SECRET` or `x-cron-secret: $CRON_SECRET`.
 */
function authorised(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get('authorization') || '';
  return auth === `Bearer ${secret}` || req.headers.get('x-cron-secret') === secret;
}

async function handle(req: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 503 });
  }
  if (!authorised(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const result = await runDueRoutines(25);
    return NextResponse.json({ ok: true, ...result });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Cron failed' }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
