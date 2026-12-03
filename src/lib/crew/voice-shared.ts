/**
 * Crew Talk: shared, dependency-free helpers (browser + server + tests).
 */

export type TtsProvider = 'elevenlabs' | 'mistral' | 'browser';
export type VoiceConfig = {
  /** Final transcript of each turn. */
  stt: 'mistral' | 'browser';
  /** Live words on screen while you speak. */
  live: 'elevenlabs' | 'browser';
  /** Crew voice. */
  tts: TtsProvider;
};

export const TALK_SAMPLE_RATE = 16000;
/** Longest single turn we record (keeps uploads under Vercel's body limit). */
export const MAX_TURN_SECONDS = 60;

/** Turn a chat reply (markdown) into something natural to say out loud. */
export function speakableText(text: string): string {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[\[doc:[0-9a-f-]{36}\|([^\]]+)\]\]/gi, 'the document $1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[(.+?)\]\((.+?)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'the link')
    .replace(/\u20a6\s?(\d[\d,]*(?:\.\d+)?)/g, '$1 naira')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/[*_`#>|~]/g, '')
    .replace(/^\s*(?:[-\u2022]|\d+\.)\s+/gm, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/([.!?:;,])\s*\.(\s|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2400);
}

/** Split speech into short chunks so the first words play quickly. */
export function splitForSpeech(text: string, max = 280): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let cur = '';
  const limit = () => (out.length === 0 ? Math.min(140, max) : max);
  for (let s of sentences) {
    s = s.trim();
    if (!s) continue;
    while (s.length > max) {
      let cut = s.lastIndexOf(', ', max);
      if (cut < max * 0.4) cut = s.lastIndexOf(' ', max);
      if (cut <= 0) cut = max;
      if (cur) {
        out.push(cur);
        cur = '';
      }
      out.push(s.slice(0, cut + 1).trim());
      s = s.slice(cut + 1).trim();
    }
    if (!s) continue;
    if (!cur) cur = s;
    else if ((cur + ' ' + s).length <= limit()) cur += ' ' + s;
    else {
      out.push(cur);
      cur = s;
    }
  }
  if (cur) out.push(cur);
  return out.slice(0, 24);
}

/** Root-mean-square loudness of an audio frame (0..1). */
export function rms(frame: Float32Array): number {
  if (!frame.length) return 0;
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
  return Math.sqrt(sum / frame.length);
}

/** Downsample float audio to 16 kHz signed 16-bit PCM. */
export function downsampleTo16k(input: Float32Array, rate: number): Int16Array {
  const ratio = rate / TALK_SAMPLE_RATE;
  const len = Math.floor(input.length / ratio);
  const out = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let n = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      n++;
    }
    const v = n ? sum / n : input[start] || 0;
    const s = Math.max(-1, Math.min(1, v));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/** Wrap 16-bit mono PCM chunks in a WAV file. */
export function encodeWav(chunks: Int16Array[], rate = TALK_SAMPLE_RATE): ArrayBuffer {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const buf = new ArrayBuffer(44 + total * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + total * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, total * 2, true);
  let o = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) {
      v.setInt16(o, c[i], true);
      o += 2;
    }
  }
  return buf;
}

export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)));
  }
  return btoa(bin);
}

/** Whole-utterance phrases that end a Talk session ("stop the order" does not). */
export function isStopPhrase(q: string): boolean {
  return /^(stop|cancel|end( the)? (call|chat|talk)|that'?s all|that is all|good ?bye|bye( bye)?)[.!]*$/i.test(
    String(q || '').trim()
  );
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Voices offered in Talk. Mistral Voxtral 3 presets, with ElevenLabs equivalents. */
export type TalkVoice = { id: string; name: string; note: string; mistral: string; eleven: string };
export const TALK_VOICES: TalkVoice[] = [
  { id: 'david', name: 'David', note: 'British, calm', mistral: 'voice_1788', eleven: 'pNInz6obpgDQGcFmaJgB' },
  { id: 'mary', name: 'Mary', note: 'British, warm', mistral: 'voice_1787', eleven: '21m00Tcm4TlvDq8ikWAM' },
  { id: 'hugo', name: 'Hugo', note: 'British, bright', mistral: 'voice_3149', eleven: 'ErXwobaYiN019PkySvjV' },
  { id: 'sky', name: 'Sky', note: 'British, friendly', mistral: 'voice_1786', eleven: 'EXAVITQu4vr4xnSDxMaL' },
  { id: 'rob', name: 'Rob', note: 'American, relaxed', mistral: 'voice_485', eleven: 'TxGEqnHWrfWFTfGW9XAX' },
  { id: 'sheila', name: 'Sheila', note: 'American, upbeat', mistral: 'voice_478', eleven: 'MF3mGyEYCl7XYWbV9V6O' },
  { id: 'james', name: 'James', note: 'American, steady', mistral: 'voice_3150', eleven: 'VR6AewLTigWG4xSOukaG' },
  { id: 'margaret', name: 'Margaret', note: 'American, clear', mistral: 'voice_447', eleven: 'AZnzlk1XvdvUeBnXmlld' },
];

/** "Crew voices": each crew member sounds different. */
export const CREW_VOICE_DEFAULTS: Record<string, string> = {
  mo: 'david', tally: 'sheila', bin: 'rob', ledger: 'hugo', shift: 'margaret', pulse: 'mary', nib: 'sky', brief: 'james',
  host: 'sky', kobo: 'rob', sage: 'mary', echo: 'sheila', scout: 'james', nest: 'margaret', juno: 'sky', pilot: 'rob', spark: 'hugo',
  stash: 'mary', tote: 'sheila', sum: 'james', dial: 'rob', brew: 'margaret', snap: 'sky', boost: 'hugo', fern: 'mary',
};

export function resolveTalkVoice(choice: string | undefined | null, agentId: string): TalkVoice {
  if (choice && choice !== 'crew') {
    const picked = TALK_VOICES.find((v) => v.id === choice);
    if (picked) return picked;
  }
  const id = CREW_VOICE_DEFAULTS[String(agentId || 'mo').toLowerCase()] || 'david';
  return TALK_VOICES.find((v) => v.id === id) || TALK_VOICES[0];
}

/** The owner probably isn't done yet ("...and", "so", "um", trailing comma): wait longer. */
export function trailingIncomplete(text: string): boolean {
  return /(,|\b(and|but|so|or|because|cos|um+|uh+|er+|like|then|also|with|the|a|an|to|of|for|my|is|are|if|when|that))\s*$/i.test(String(text || '').trim());
}

/** Drop our own backchannels if the mic picked them up. */
export function cleanBackchannel(text: string): string {
  const raw = String(text || '').trim();
  const c = raw.replace(/\b(mm+-?hmm+|mhm+|uh-?huh)\b[.,!]?/gi, ' ').replace(/\s+/g, ' ').trim();
  return c || raw;
}

export const ACK_PHRASES = ['Mm-hmm.', 'Okay.', 'Got it.', 'Okay, let me check.', 'Sure, one moment.', 'One sec.'] as const;

/** A short human acknowledgement while the crew works (not every time). */
export function pickAck(text: string, r: number): string | null {
  const t = String(text || '').trim().toLowerCase();
  if (t.split(/\s+/).length <= 2) return null;
  if (/\b(check|how much|how many|show|find|search|look up|make|create|draft|design|write|send|list|who owes|sales|stock|profit|invoice|post)\b/.test(t)) {
    return r < 0.5 ? 'Okay, let me check.' : 'Sure, one moment.';
  }
  if (r < 0.25) return null;
  return r < 0.6 ? 'Mm-hmm.' : r < 0.85 ? 'Okay.' : 'Got it.';
}
