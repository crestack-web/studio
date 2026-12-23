/**
 * Crew Talk: server-side voice providers.
 *
 *  - Turn transcripts: Mistral Voxtral (uses MISTRAL_API_KEY, already set).
 *  - Live words while speaking: ElevenLabs Scribe v2 Realtime via a single-use
 *    token, when ELEVENLABS_API_KEY is set. Otherwise the browser's own speech
 *    recognition shows live words where available.
 *  - Crew voice: Mistral Voxtral TTS primary, ElevenLabs Flash v2.5 as
 *    secondary fallback, otherwise the browser's voice. (Live Scribe
 *    realtime transcript above stays ElevenLabs — no Mistral equivalent.)
 *
 * Optional env:
 *   CREW_TTS_PROVIDER=elevenlabs|mistral|browser   force a voice provider
 *   CREW_LIVE_TRANSCRIPT=browser                   skip ElevenLabs live words
 *   ELEVENLABS_MODEL_ID (default eleven_flash_v2_5)
 *   ELEVENLABS_VOICE_ID (fallback voice), ELEVENLABS_VOICE_<AGENT> (per crew, e.g. ELEVENLABS_VOICE_TALLY)
 *   Voices people can pick in Talk live in voice-shared.ts (TALK_VOICES).
 *   MISTRAL_STT_MODEL (default voxtral-mini-latest)
 *   MISTRAL_TTS_MODEL (default voxtral-mini-tts-3-0), MISTRAL_TTS_VOICE (forces one voice for "Crew voices")
 */
import { resolveTalkVoice, type TtsProvider, type VoiceConfig } from './voice-shared';

const EL_API = 'https://api.elevenlabs.io';
const MISTRAL_API = 'https://api.mistral.ai';

const DEFAULT_ELEVEN_VOICE = '21m00Tcm4TlvDq8ikWAM';

export function elevenVoiceFor(agentId: string, choice?: string): string {
  const id = String(agentId || 'mo').replace(/[^a-z0-9]/gi, '').toUpperCase();
  if (!choice || choice === 'crew') {
    const override = process.env[`ELEVENLABS_VOICE_${id}`];
    if (override) return override;
  }
  return resolveTalkVoice(choice, agentId).eleven || process.env.ELEVENLABS_VOICE_ID || DEFAULT_ELEVEN_VOICE;
}

function ttsProvider(): TtsProvider {
  const forced = String(process.env.CREW_TTS_PROVIDER || '').toLowerCase();
  const el = Boolean(process.env.ELEVENLABS_API_KEY);
  const mi = Boolean(process.env.MISTRAL_API_KEY);
  if (forced === 'browser') return 'browser';
  if (forced === 'mistral' && mi) return 'mistral';
  if (forced === 'elevenlabs' && el) return 'elevenlabs';
  return mi ? 'mistral' : el ? 'elevenlabs' : 'browser';
}

export function voiceConfig(): VoiceConfig {
  return {
    stt: process.env.MISTRAL_API_KEY ? 'mistral' : 'browser',
    live: process.env.ELEVENLABS_API_KEY && process.env.CREW_LIVE_TRANSCRIPT !== 'browser' ? 'elevenlabs' : 'browser',
    tts: ttsProvider(),
  };
}

// Light per-instance rate limit so one account can't run up the voice bill.
const WINDOW_MS = 10 * 60 * 1000;
const hits = new Map<string, number[]>();
export function allowVoice(userId: string, bucket: string, max: number): boolean {
  const key = `${bucket}:${userId}`;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(key, recent);
  return true;
}

/** Transcribe one spoken turn (16 kHz WAV) with Mistral Voxtral. */
export async function transcribeAudio(wav: Uint8Array): Promise<string> {
  const key = process.env.MISTRAL_API_KEY;
  if (!key) throw new Error('MISTRAL_API_KEY missing');
  const form = new FormData();
  form.append('model', process.env.MISTRAL_STT_MODEL || 'voxtral-mini-latest');
  form.append('file', new Blob([wav.slice().buffer as ArrayBuffer], { type: 'audio/wav' }), 'turn.wav');
  const res = await fetch(`${MISTRAL_API}/v1/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    console.error(JSON.stringify({ event: 'crew_voice_stt_failed', status: res.status }));
    throw new Error(`Transcription failed (${res.status})`);
  }
  const json: any = await res.json().catch(() => ({}));
  return String(json?.text || '').trim();
}

export type SpeechAudio = { body: ReadableStream<Uint8Array> | ArrayBuffer; type: string };

async function elevenSpeech(text: string, agentId: string, choice?: string): Promise<SpeechAudio | null> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return null;
  const call = (voice: string) =>
    fetch(`${EL_API}/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        model_id: process.env.ELEVENLABS_MODEL_ID || 'eleven_flash_v2_5',
        voice_settings: { stability: 0.45, similarity_boost: 0.8 },
      }),
      signal: AbortSignal.timeout(20000),
    });
  let res = await call(elevenVoiceFor(agentId, choice));
  if (!res.ok && [400, 404, 422].includes(res.status)) {
    res = await call(process.env.ELEVENLABS_VOICE_ID || DEFAULT_ELEVEN_VOICE);
  }
  if (res.ok && res.body) return { body: res.body, type: 'audio/mpeg' };
  console.error(JSON.stringify({ event: 'crew_voice_tts_failed', provider: 'elevenlabs', status: res.status }));
  return null;
}

async function mistralSpeech(text: string, agentId: string, choice?: string): Promise<SpeechAudio | null> {
  const key = process.env.MISTRAL_API_KEY;
  if (!key) return null;
  const call = (voice: string) =>
    fetch(`${MISTRAL_API}/v1/audio/speech`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.MISTRAL_TTS_MODEL || 'voxtral-mini-tts-3-0',
        input: text,
        voice_id: voice,
        response_format: 'mp3',
      }),
      signal: AbortSignal.timeout(20000),
    });
  const forced = !choice || choice === 'crew' ? process.env.MISTRAL_TTS_VOICE : '';
  let res = await call(forced || resolveTalkVoice(choice, agentId).mistral);
  if (!res.ok && [400, 404, 422].includes(res.status)) res = await call('gb_oliver_neutral');
  if (!res.ok) {
    console.error(JSON.stringify({ event: 'crew_voice_tts_failed', provider: 'mistral', status: res.status }));
    return null;
  }
  const json: any = await res.json().catch(() => ({}));
  if (!json?.audio_data) return null;
  const buf = Buffer.from(String(json.audio_data), 'base64');
  return { body: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, type: 'audio/mpeg' };
}

/** Speak a short chunk of a crew reply. Returns null when the browser should speak instead. */
export async function synthesizeSpeech(text: string, agentId: string, choice?: string): Promise<SpeechAudio | null> {
  const provider = ttsProvider();
  if (provider === 'browser') return null;
  if (provider === 'mistral') {
    const out = await mistralSpeech(text, agentId, choice).catch(() => null);
    if (out) return out;
    return elevenSpeech(text, agentId, choice).catch(() => null);
  }
  const out = await elevenSpeech(text, agentId, choice).catch(() => null);
  if (out) return out;
  return mistralSpeech(text, agentId, choice).catch(() => null);
}

/** Single-use token so the browser can stream audio straight to ElevenLabs Scribe Realtime. */
export async function createLiveToken(): Promise<string | null> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return null;
  const res = await fetch(`${EL_API}/v1/single-use-token/realtime_scribe`, {
    method: 'POST',
    headers: { 'xi-api-key': key },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!res || !res.ok) {
    console.error(JSON.stringify({ event: 'crew_voice_token_failed', status: res?.status }));
    return null;
  }
  const json: any = await res.json().catch(() => ({}));
  return json?.token ? String(json.token) : null;
}
