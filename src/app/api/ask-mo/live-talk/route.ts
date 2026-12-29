import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, hasBusinessAccess, rateLimit } from '@/lib/api-auth';
import { requireEntitlement } from '@/lib/subscription/entitlement-server';
import {
  LIVE_TALK_SESSION_CREDITS,
  LIVE_TALK_TTS_CREDITS,
  TRANSCRIBE_CREDITS,
} from '@/lib/subscription/entitlement-core';
import { debitAskMoCredits, refundAskMoCredits } from '@/lib/ask-mo/metering';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { allowVoice } from '@/lib/crew/voice';
import { isOpenRouterConfigured, openRouterSpeech, openRouterTranscribe } from '@/ai/openrouter';

/**
 * Ask MO Live Talk: real-time voice conversation on OpenRouter, the same
 * provider as the rest of Ask MO — OpenRouter transcription for each turn
 * (Hausa-capable, language hint from the UI), OpenRouter TTS for MO's
 * voice, browser speech as the fallback for both. No Mistral.
 *
 * Cost control (January survival budget): every provider-spend op is
 * authenticated, entitlement-checked and debited from the same MO credit
 * wallet as text Ask MO, before the provider call:
 *   session start  LIVE_TALK_SESSION_CREDITS (covers Scribe live words)
 *   turn STT       TRANSCRIBE_CREDITS (same as a voice note; only when
 *                  live/browser words were not already available)
 *   spoken reply   LIVE_TALK_TTS_CREDITS per reply (idempotent per turn,
 *                  sentence chunks do not re-charge)
 *   MO's answer    debited by /api/ask-mo itself (1 credit, as text)
 * Sessions are capped client-side (5 min / 20 turns / 60s idle) and
 * session starts are rate-limited here. Kill switch: ASK_MO_LIVE_TALK=0.
 * Audio is never stored; only the transcript enters chat history.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 3_900_000; // ~60s of 16 kHz WAV, under Vercel's body limit
const LIVE_TALK_MAX_SECONDS = 300;
const LIVE_TALK_MAX_TURNS = 20;

const enabled = () => process.env.ASK_MO_LIVE_TALK !== '0';

/** What the Live Talk UI should use. Matches LiveTalkConfig in LiveTalkMO.tsx. */
function voiceConfig() {
  const server = isOpenRouterConfigured();
  return {
    stt: server ? ('openrouter' as const) : ('browser' as const),
    live: 'browser' as const,
    tts: server ? ('openrouter' as const) : ('browser' as const),
  };
}

type Gate =
  | { ok: true; userId: string; businessId: string | null; entitlement: any }
  | { ok: false; res: NextResponse };

async function gate(req: NextRequest, businessIdRaw: unknown): Promise<Gate> {
  if (!enabled()) {
    return { ok: false, res: NextResponse.json({ error: 'Live talk is switched off.', code: 'live_talk_disabled' }, { status: 503 }) };
  }
  const caller = await getRequestUser(req);
  if (!caller) {
    return { ok: false, res: NextResponse.json({ error: 'Not authenticated' }, { status: 401 }) };
  }
  let businessId =
    typeof businessIdRaw === 'string' && businessIdRaw.trim() ? businessIdRaw.trim() : null;
  if (businessId && !(await hasBusinessAccess(caller.id, businessId))) {
    return { ok: false, res: NextResponse.json({ error: 'Not allowed for this business' }, { status: 403 }) };
  }
  if (!businessId) {
    const { data: profile } = await getSupabaseAdmin()
      .from('users')
      .select('business_id')
      .eq('id', caller.id)
      .maybeSingle();
    businessId = (profile as any)?.business_id || null;
  }
  const ent = await requireEntitlement({
    feature: 'live_talk',
    requiredPlan: 'starter',
    businessId,
    userId: caller.id,
  });
  if (!ent.ok) return { ok: false, res: NextResponse.json(ent.body, { status: ent.status }) };
  return { ok: true, userId: caller.id, businessId, entitlement: ent.entitlement };
}

async function debit(g: Extract<Gate, { ok: true }>, credits: number, requestId: string) {
  if (!g.businessId) return { ok: true as const, duplicate: false, unmetered: undefined as string | undefined };
  const meter = await debitAskMoCredits({
    businessId: g.businessId,
    entitlement: g.entitlement,
    credits,
    requestId,
    feature: 'live_talk',
  });
  if (!meter.ok) return { ok: false as const, res: NextResponse.json(meter.body, { status: meter.status }) };
  return { ok: true as const, duplicate: Boolean((meter as any).duplicate), unmetered: (meter as any).unmetered as string | undefined };
}

/** Config + caps for the Live Talk UI (no secrets). Authenticated only. */
export async function GET(req: NextRequest) {
  const caller = await getRequestUser(req);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  return NextResponse.json({
    ok: true,
    enabled: enabled(),
    config: voiceConfig(),
    maxSeconds: LIVE_TALK_MAX_SECONDS,
    maxTurns: LIVE_TALK_MAX_TURNS,
    credits: {
      session: LIVE_TALK_SESSION_CREDITS,
      transcribe: TRANSCRIBE_CREDITS,
      spokenReply: LIVE_TALK_TTS_CREDITS,
    },
  });
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';

  // Transcribe one spoken turn (Voxtral) when live/browser words missed it.
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    const g = await gate(req, form?.get('businessId'));
    if (!g.ok) return g.res;
    if (!allowVoice(g.userId, 'live_talk_stt', 60)) {
      return NextResponse.json({ error: 'Too many voice requests.' }, { status: 429 });
    }
    const file = form?.get('file');
    if (!file || typeof file === 'string') return NextResponse.json({ error: 'No audio' }, { status: 400 });
    if (file.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: 'That recording is too long.' }, { status: 413 });
    const requestId = String(form?.get('requestId') || crypto.randomUUID()).slice(0, 128);
    const meter = await debit(g, TRANSCRIBE_CREDITS, `stt:${requestId}`);
    if (!meter.ok) return meter.res;
    try {
      const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
      const lang = String(form?.get('lang') || '').slice(0, 12);
      const { text } = await openRouterTranscribe({ base64, mimeType: file.type || 'audio/wav', language: lang, timeoutMs: 40_000 });
      return NextResponse.json({ ok: true, text });
    } catch {
      if (g.businessId && !meter.duplicate && !meter.unmetered) {
        await refundAskMoCredits({ businessId: g.businessId, requestId: `stt:${requestId}`, feature: 'live_talk', reason: 'live_talk_stt_failed' });
      }
      return NextResponse.json({ error: 'Could not transcribe that.' }, { status: 502 });
    }
  }

  const body: any = await req.json().catch(() => ({}));
  const g = await gate(req, body?.businessId);
  if (!g.ok) return g.res;

  // Start a session: debit once, hand back caps + provider config.
  if (body?.op === 'session') {
    if (!rateLimit(req, 'live-talk-session', 30, 60 * 60 * 1000) || !allowVoice(g.userId, 'live_talk_session', 6)) {
      return NextResponse.json({ error: 'Too many live talk sessions. Try again in a few minutes.' }, { status: 429 });
    }
    const sessionId = String(body.sessionId || crypto.randomUUID()).slice(0, 128);
    const meter = await debit(g, LIVE_TALK_SESSION_CREDITS, `session:${sessionId}`);
    if (!meter.ok) return meter.res;
    return NextResponse.json({
      ok: true,
      sessionId,
      config: voiceConfig(),
      maxSeconds: LIVE_TALK_MAX_SECONDS,
      maxTurns: LIVE_TALK_MAX_TURNS,
    });
  }

  // Live words come from the browser now; keep old clients from erroring.
  if (body?.op === 'live_token') {
    return NextResponse.json({ error: 'Live transcript unavailable' }, { status: 404 });
  }

  // Speak one sentence chunk of MO's reply. Charged once per reply:
  // every chunk of the same turn carries the same turnId and the wallet
  // debit is idempotent on it.
  if (body?.op === 'speak') {
    if (!allowVoice(g.userId, 'live_talk_tts', 240)) {
      return NextResponse.json({ error: 'Too many voice requests.' }, { status: 429 });
    }
    const text = String(body.text || '').trim().slice(0, 700);
    if (!text) return NextResponse.json({ error: 'No text' }, { status: 400 });
    const turnId = String(body.turnId || crypto.randomUUID()).slice(0, 128);
    const meter = await debit(g, LIVE_TALK_TTS_CREDITS, `tts:${turnId}`);
    if (!meter.ok) return meter.res;
    const audio = await openRouterSpeech({ text }).catch(() => null);
    if (!audio) {
      // Browser voice will speak instead — do not keep the credit.
      if (g.businessId && !meter.duplicate && !meter.unmetered) {
        await refundAskMoCredits({ businessId: g.businessId, requestId: `tts:${turnId}`, feature: 'live_talk', reason: 'live_talk_tts_unavailable' });
      }
      return new NextResponse(null, { status: 204 });
    }
    return new NextResponse(audio.body, { headers: { 'Content-Type': audio.type, 'Cache-Control': 'no-store' } });
  }

  return NextResponse.json({ error: 'Unknown live talk request' }, { status: 400 });
}
