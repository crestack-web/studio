import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '../../mo-sales/_auth';
import { voiceConfig, transcribeAudio, synthesizeSpeech, createLiveToken, allowVoice } from '@/lib/crew/voice';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 3_900_000; // ~60s of 16 kHz WAV, under Vercel's 4.5 MB body limit

/** Which voice providers are switched on (no secrets returned). */
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ ok: true, config: voiceConfig() });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const contentType = req.headers.get('content-type') || '';

  // Transcribe one spoken turn.
  if (contentType.includes('multipart/form-data')) {
    if (!allowVoice(user.id, 'stt', 120)) return NextResponse.json({ error: 'Too many voice requests. Try again in a few minutes.' }, { status: 429 });
    if (Number(req.headers.get('content-length') || 0) > MAX_AUDIO_BYTES + 50_000) {
      return NextResponse.json({ error: 'That recording is too long.' }, { status: 413 });
    }
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!file || typeof file === 'string') return NextResponse.json({ error: 'No audio' }, { status: 400 });
    if (file.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: 'That recording is too long.' }, { status: 413 });
    try {
      const text = await transcribeAudio(new Uint8Array(await file.arrayBuffer()));
      return NextResponse.json({ ok: true, text });
    } catch {
      return NextResponse.json({ error: 'Could not transcribe that.' }, { status: 502 });
    }
  }

  const body: any = await req.json().catch(() => ({}));

  // Speak a short chunk of a crew reply.
  if (body?.op === 'speak') {
    if (!allowVoice(user.id, 'tts', 300)) return NextResponse.json({ error: 'Too many voice requests.' }, { status: 429 });
    const text = String(body.text || '').trim().slice(0, 700);
    if (!text) return NextResponse.json({ error: 'No text' }, { status: 400 });
    const agentId = String(body.agentId || 'mo').slice(0, 64);
    const choice = String(body.voice || 'crew').replace(/[^a-z]/gi, '').slice(0, 24);
    const audio = await synthesizeSpeech(text, agentId, choice);
    if (!audio) return new NextResponse(null, { status: 204 });
    return new NextResponse(audio.body, { headers: { 'Content-Type': audio.type, 'Cache-Control': 'no-store' } });
  }

  // Short-lived token for live words while speaking.
  if (body?.op === 'live_token') {
    if (!allowVoice(user.id, 'live', 40)) return NextResponse.json({ error: 'Too many voice requests.' }, { status: 429 });
    const token = await createLiveToken();
    if (!token) return NextResponse.json({ error: 'Live transcript unavailable' }, { status: 404 });
    return NextResponse.json({ ok: true, token });
  }

  return NextResponse.json({ error: 'Unknown voice request' }, { status: 400 });
}
