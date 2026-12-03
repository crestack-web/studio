import { NextRequest, NextResponse } from 'next/server';
import { finishOAuth, stateAppOrigin } from '@/lib/crew/oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Providers send the owner back here after "Sign in with…". */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const back = new URL('/crew', stateAppOrigin(q) || req.nextUrl.origin);
  back.searchParams.set('tab', 'connectors');
  try {
    const out = await finishOAuth(q);
    back.searchParams.set('connected', out.name);
    if (out.status !== 'ok') back.searchParams.set('oauth_note', out.detail || 'Connected, but the first check failed.');
  } catch (e: any) {
    back.searchParams.set('oauth_error', String(e?.message || 'Sign-in failed.').slice(0, 200));
  }
  return NextResponse.redirect(back);
}
