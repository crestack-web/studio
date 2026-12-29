/**
 * OpenRouter is MO's model provider (Ask MO chat, attachments, voice notes).
 *
 * Defaults are Google Gemini models: strong in Hausa, Yoruba, Igbo, Swahili,
 * Amharic, Zulu, Arabic and French, and they read photos and PDFs natively.
 * Every model is env-overridable so it can be swapped without a code change:
 *   OPENROUTER_API_KEY          (required)
 *   OPENROUTER_MO_MODEL         chat model            (default google/gemini-3.8-flash)
 *   OPENROUTER_MO_FALLBACK_MODELS comma-separated     (default google/gemini-3.5-flash)
 *   OPENROUTER_STT_MODEL        voice-note transcription (default google/gemini-3.5-transcribe)
 *   OPENROUTER_STT_FALLBACK_MODEL                     (default elevenlabs/scribe-v3)
 *   OPENROUTER_DOC_MODEL        PDF text extraction   (default = chat model)
 */

const BASE_URL = 'https://openrouter.ai/api/v1';

const envList = (v: string | undefined) =>
  (v || '').split(',').map((s) => s.trim()).filter(Boolean);

export const MO_CHAT_MODEL = process.env.OPENROUTER_MO_MODEL?.trim() || 'google/gemini-3.8-flash';
export const MO_FALLBACK_MODELS = (() => {
  const list = envList(process.env.OPENROUTER_MO_FALLBACK_MODELS);
  return (list.length ? list : ['google/gemini-3.5-flash']).filter((m) => m !== MO_CHAT_MODEL);
})();
export const MO_STT_MODEL = process.env.OPENROUTER_STT_MODEL?.trim() || 'google/gemini-3.5-transcribe';
export const MO_STT_FALLBACK_MODEL =
  process.env.OPENROUTER_STT_FALLBACK_MODEL?.trim() || 'elevenlabs/scribe-v3';
export const MO_DOC_MODEL = process.env.OPENROUTER_DOC_MODEL?.trim() || MO_CHAT_MODEL;

/**
 * Env var names are case-sensitive, and dashboards make it easy to save the
 * key as "Openrouter_api_key". Accept the canonical name first, then any
 * casing of it, so a mis-cased variable still works.
 */
export function getOpenRouterApiKey(): string {
  const direct = process.env.OPENROUTER_API_KEY?.trim();
  if (direct) return direct;
  for (const [name, value] of Object.entries(process.env)) {
    if (name.toUpperCase() === 'OPENROUTER_API_KEY' && value?.trim()) return value.trim();
  }
  return '';
}

export function isOpenRouterConfigured(): boolean {
  const key = getOpenRouterApiKey();
  return Boolean(key && !key.startsWith('your-'));
}

function headers(): Record<string, string> {
  const site = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://busmo.app';
  return {
    Authorization: `Bearer ${getOpenRouterApiKey()}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': site,
    'X-Title': 'Busmo MO',
  };
}

export class OpenRouterError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function postJson(path: string, body: unknown, timeoutMs: number): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await res.text();
    let data: any = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { /* non-JSON error body */ }
    if (!res.ok || data?.error) {
      const msg = data?.error?.message || raw.slice(0, 300) || `HTTP ${res.status}`;
      throw new OpenRouterError(`OpenRouter ${path} failed: ${msg}`, res.status || 500);
    }
    return data;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new OpenRouterError(`OpenRouter ${path} timed out after ${timeoutMs}ms`, 504);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** OpenAI-style content part helpers. */
export const textPart = (text: string) => ({ type: 'text', text });
export const imagePart = (dataUrl: string) => ({ type: 'image_url', image_url: { url: dataUrl } });
export const filePart = (filename: string, dataUrl: string) => ({
  type: 'file',
  file: { filename, file_data: dataUrl },
});

export type ChatResult = { text: string; model: string };

function extractText(data: any): string {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((p: any) => (p?.type === 'text' ? p.text : '')).join('');
  return '';
}

/**
 * Chat completion with model fallback. Retries each model once on
 * transient errors (429/5xx/timeouts) before moving to the next.
 */
export async function openRouterChat(opts: {
  messages: any[];
  model?: string;
  fallbacks?: string[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** Total time across all models/retries. */
  budgetMs?: number;
}): Promise<ChatResult> {
  const chain = Array.from(new Set([opts.model || MO_CHAT_MODEL, ...(opts.fallbacks ?? MO_FALLBACK_MODELS)]));
  let lastError: any;
  // Stay inside the serverless time limit: never start a new try after the budget.
  const deadline = Date.now() + (opts.budgetMs ?? 50_000);
  for (const model of chain) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const left = deadline - Date.now();
      if (left < 4_000) break;
      try {
        const data = await postJson(
          '/chat/completions',
          {
            model,
            messages: opts.messages,
            temperature: opts.temperature ?? 0.4,
            ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
          },
          Math.min(opts.timeoutMs ?? 45_000, left),
        );
        const text = extractText(data).trim();
        if (!text) throw new OpenRouterError(`Empty reply from ${model}`, 502);
        return { text, model: data?.model || model };
      } catch (err: any) {
        lastError = err;
        const status = err?.status ?? 500;
        const transient = status === 429 || status >= 500;
        console.error(`❌ [OpenRouter] ${model} attempt ${attempt} failed:`, err?.message || err);
        if (!transient) break; // bad request for this model → try the next model
        if (attempt < 2) await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  throw lastError || new Error('OpenRouter chat failed');
}

/** Map a browser MediaRecorder / upload MIME type to an OpenRouter audio format. */
export function audioFormatFromMime(mime: string | undefined | null): string {
  const m = (mime || '').toLowerCase().split(';')[0].trim();
  if (m.includes('webm')) return 'webm';
  if (m.includes('ogg') || m.includes('opus')) return 'ogg';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('x-m4a')) return 'm4a';
  if (m.includes('aac')) return 'aac';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('wav') || m.includes('wave')) return 'wav';
  if (m.includes('flac')) return 'flac';
  return 'webm';
}

/** Split "data:audio/webm;codecs=opus;base64,AAAA" into mime + raw base64. */
export function splitDataUrl(input: string): { mime: string; base64: string } {
  if (!input.startsWith('data:')) return { mime: '', base64: input };
  const comma = input.indexOf(',');
  const header = input.slice(5, comma);
  return { mime: header.split(';')[0] || '', base64: input.slice(comma + 1) };
}

/**
 * Transcribe a voice note. `language` is an ISO-639-1 hint (e.g. "ha");
 * if a model rejects the hint we retry with auto-detect, then fall back to
 * the second STT model.
 */
export async function openRouterTranscribe(opts: {
  base64: string;
  mimeType?: string;
  language?: string;
  timeoutMs?: number;
}): Promise<{ text: string; model: string }> {
  const format = audioFormatFromMime(opts.mimeType);
  const lang = (opts.language || '').toLowerCase().split(/[-_]/)[0];
  const models = Array.from(new Set([MO_STT_MODEL, MO_STT_FALLBACK_MODEL]));
  let lastError: any;
  for (const model of models) {
    const variants = lang ? [lang, undefined] : [undefined];
    for (const language of variants) {
      try {
        const data = await postJson(
          '/audio/transcriptions',
          {
            model,
            input_audio: { data: opts.base64, format },
            ...(language ? { language } : {}),
          },
          opts.timeoutMs ?? 60_000,
        );
        // Drop sound tags like [laughs] or (music) that some speech models add.
        const text = String(data?.text ?? '').replace(/[\[(][^\])]{1,30}[\])]/g, ' ').replace(/\s+/g, ' ').trim();
        if (text) return { text, model };
        lastError = new Error(`Empty transcript from ${model}`);
      } catch (err: any) {
        lastError = err;
        console.error(`❌ [OpenRouter STT] ${model} (lang=${language || 'auto'}) failed:`, err?.message || err);
        const status = err?.status ?? 500;
        // A 400 with a language hint may just be an unsupported code → retry auto.
        if (!(status === 400 && language)) break;
      }
    }
  }
  throw lastError || new Error('Transcription failed');
}

/**
 * Spoken replies (Ask MO Live Talk). ElevenLabs v3 first for its wide
 * language coverage (Hausa, Yoruba, Swahili…), Gemini TTS as fallback.
 * Override with OPENROUTER_TTS_MODEL / OPENROUTER_TTS_FALLBACK_MODEL and
 * OPENROUTER_TTS_VOICE / OPENROUTER_TTS_FALLBACK_VOICE.
 */
export const MO_TTS_MODEL = process.env.OPENROUTER_TTS_MODEL?.trim() || 'elevenlabs/eleven-v3';
export const MO_TTS_FALLBACK_MODEL =
  process.env.OPENROUTER_TTS_FALLBACK_MODEL?.trim() || 'google/gemini-3.8-flash-tts';

function ttsVoiceFor(model: string, primary: boolean): string {
  const env = (primary ? process.env.OPENROUTER_TTS_VOICE : process.env.OPENROUTER_TTS_FALLBACK_VOICE)?.trim();
  if (env) return env;
  if (model.startsWith('elevenlabs/')) return 'sarah';
  if (model.startsWith('google/')) return 'Kore';
  return 'default';
}

/** Turn text into audio. Returns null when no voice model could speak it. */
export async function openRouterSpeech(opts: {
  text: string;
  timeoutMs?: number;
}): Promise<{ body: ArrayBuffer; type: string; model: string } | null> {
  if (!isOpenRouterConfigured()) return null;
  const models = Array.from(new Set([MO_TTS_MODEL, MO_TTS_FALLBACK_MODEL]));
  for (const [i, model] of models.entries()) {
    // Gemini voices return WAV/PCM only; everyone else gives MP3.
    const format = model.startsWith('google/') ? 'wav' : 'mp3';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20_000);
    try {
      const res = await fetch(`${BASE_URL}/audio/speech`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ model, input: opts.text, voice: ttsVoiceFor(model, i === 0), response_format: format }),
        signal: controller.signal,
      });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || type.includes('json')) {
        const msg = (await res.text().catch(() => '')).slice(0, 300);
        console.error(`❌ [OpenRouter TTS] ${model} failed: HTTP ${res.status} ${msg}`);
        continue;
      }
      const body = await res.arrayBuffer();
      if (!body.byteLength) continue;
      return { body, type: type.startsWith('audio/') ? type : format === 'wav' ? 'audio/wav' : 'audio/mpeg', model };
    } catch (err: any) {
      console.error(`❌ [OpenRouter TTS] ${model} failed:`, err?.message || err);
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
