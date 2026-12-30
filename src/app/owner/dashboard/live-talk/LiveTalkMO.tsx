'use client';

/**
 * Ask MO Live Talk — real-time voice conversation with MO.
 *
 * Pipeline (all existing providers, see src/lib/crew/voice.ts and
 * /api/ask-mo/live-talk): mic → ElevenLabs Scribe Realtime live words
 * (browser speech recognition fallback) → turn text (live words first,
 * Mistral Voxtral transcription only when needed) → normal Ask MO send
 * (transcript saved to chat history, answer debited as a text message)
 * → MO speaks the reply sentence-by-sentence (Voxtral/ElevenLabs TTS,
 * browser voice fallback). Speak over MO to interrupt (barge-in);
 * keep talking while MO thinks and the reply is dropped.
 *
 * Cost caps: 5-minute session, 20 turns, 60s idle pause, server-side
 * credit debit per session / transcription / spoken reply. Audio is
 * never stored. Voice never approves actions — pending actions stay
 * on screen for a tap, exactly like Crew Talk.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoAvatar } from '@/components/MoAvatar';
import {
  speakableText,
  splitForSpeech,
  downsampleTo16k,
  encodeWav,
  rms,
  int16ToBase64,
  isStopPhrase,
  formatClock,
  TALK_SAMPLE_RATE,
  trailingIncomplete,
  cleanBackchannel,
} from '@/lib/crew/voice-shared';
import styles from './LiveTalkMO.module.css';
import MoCallAvatar, { type MoMode } from './MoCallAvatar';

type Phase = 'starting' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'error';
type Turn = { id: number; who: 'me' | 'mo'; text: string };
/** From /api/ask-mo/live-talk: OpenRouter on the server, browser as fallback. */
type LiveTalkConfig = { stt: 'openrouter' | 'browser'; live: 'browser'; tts: 'openrouter' | 'browser' };

const SILENCE_MS = 800;
const IDLE_PAUSE_MS = 60_000;
const MAX_TURN_SECONDS = 60;
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

const primed: { ctx: AudioContext | null; audio: HTMLAudioElement | null } = { ctx: null, audio: null };

/** Call from the Live talk button's click so mobile browsers allow playback. */
export function primeLiveTalkAudio() {
  if (typeof window === 'undefined') return;
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (AC && (!primed.ctx || primed.ctx.state === 'closed')) primed.ctx = new AC();
    void primed.ctx?.resume().catch(() => undefined);
  } catch {
    /* ignore */
  }
  try {
    if (!primed.audio) primed.audio = new Audio();
    primed.audio.src = SILENT_WAV;
    void primed.audio.play().catch(() => undefined);
  } catch {
    /* ignore */
  }
  // iPhone only lets the built-in voice speak after one tap-started utterance.
  try {
    const synth = window.speechSynthesis;
    if (synth) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      synth.speak(u);
    }
  } catch {
    /* ignore */
  }
}

/** Waveform glyph for the Live talk entry button (monochrome, currentColor). */
export function LiveTalkGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4" />
    </svg>
  );
}

function recognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const BROWSER_VOICE_LANG: Record<string, string> = {
  en: 'en-GB', fr: 'fr-FR', ha: 'ha-NG', sw: 'sw-KE', yo: 'yo-NG',
  ig: 'ig-NG', am: 'am-ET', ar: 'ar-SA', zu: 'zu-ZA', af: 'af-ZA',
};

export default function LiveTalkMO({
  lang,
  tx,
  businessId,
  theme,
  onSend,
  onClose,
}: {
  lang: string;
  tx: (source: string, params?: Record<string, string | number>) => string;
  businessId?: string;
  theme?: string;
  /** Send one spoken turn through Ask MO; resolves with MO's reply text. */
  onSend: (text: string) => Promise<string>;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('starting');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [live, setLive] = useState('');
  const [carry, setCarry] = useState('');
  const [heard, setHeard] = useState(false);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [cfg, setCfg] = useState<LiveTalkConfig | null>(null);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [thinkSecs, setThinkSecs] = useState(0);

  const phaseRef = useRef<Phase>('starting');
  const aliveRef = useRef(true);
  const bootRef = useRef(0);
  const mutedRef = useRef(false);
  const cfgRef = useRef<LiveTalkConfig | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nodesRef = useRef<AudioNode[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const recRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopPlayRef = useRef<(() => void) | null>(null);
  const speakTokenRef = useRef(0);
  const ttsOffRef = useRef(false);
  const sessionRef = useRef('');
  const turnCountRef = useRef(0);
  const maxSecondsRef = useRef(300);
  const maxTurnsRef = useRef(20);
  const startedAtRef = useRef(Date.now());

  const pcmRef = useRef<Int16Array[]>([]);
  const heardRef = useRef(false);
  const lastVoiceRef = useRef(0);
  const turnStartRef = useRef(0);
  const listenStartRef = useRef(0);
  const floorRef = useRef(0.006);
  const levelRef = useRef(0);
  const thinkTokenRef = useRef(0);
  const thinkBargeRef = useRef(0);
  const pendingTextRef = useRef('');
  const pendingChunksRef = useRef<Int16Array[]>([]);
  const carryRef = useRef('');
  const bargeRef = useRef(0);
  const partialRef = useRef('');
  const committedRef = useRef<string[]>([]);
  const commitWaiterRef = useRef<(() => void) | null>(null);
  const browserTextRef = useRef('');
  const idRef = useRef(0);
  const logRef = useRef<HTMLDivElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micLevelRef = useRef(0);
  const tappedRef = useRef<HTMLAudioElement | null>(null);

  const props = useRef({ lang, tx, businessId, onSend, onClose });
  props.current = { lang, tx, businessId, onSend, onClose };
  const t = (s: string, p?: Record<string, string | number>) => props.current.tx(s, p);

  function go(p: Phase) {
    phaseRef.current = p;
    setPhase(p);
    if (p === 'thinking') setThinkSecs(0);
  }

  function addTurn(who: 'me' | 'mo', text: string) {
    const id = ++idRef.current;
    setTurns((list) => [...list, { id, who, text }]);
    return id;
  }

  useEffect(() => {
    aliveRef.current = true;
    const myBoot = ++bootRef.current;
    startedAtRef.current = Date.now();
    void boot(myBoot);
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
      if (phaseRef.current === 'thinking') setThinkSecs((s) => s + 1);
      // Hard session cap — cost control, ends cleanly back to text chat.
      if (Date.now() - startedAtRef.current > maxSecondsRef.current * 1000 && phaseRef.current !== 'error') {
        addTurn('mo', t('That is our live talk limit for now. Keep chatting with me here in text.'));
        window.setTimeout(close, 2500);
        phaseRef.current = 'paused';
        setPhase('paused');
      }
    }, 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey);
      aliveRef.current = false;
      teardown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, live]);

  async function boot(myBoot: number) {
    try {
      // Session first: auth + entitlement + credit debit happen server-side
      // before any provider spend. No session, no mic.
      sessionRef.current =
        typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`;
      const res = await fetch('/api/ask-mo/live-talk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'session', sessionId: sessionRef.current, businessId: props.current.businessId }),
      }).catch(() => null);
      const json: any = res ? await res.json().catch(() => ({})) : {};
      if (!res || !res.ok) {
        fail(
          res?.status === 402
            ? t('You have run out of MO Credits. Please purchase more credits to continue.')
            : res?.status === 401
              ? t('Please sign in again to use live talk.')
              : t('Live talk is not available right now. You can keep chatting in text.')
        );
        return;
      }
      const c: LiveTalkConfig = json.config || { stt: 'browser', live: 'browser', tts: 'browser' };
      cfgRef.current = c;
      setCfg(c);
      if (Number(json.maxSeconds) > 0) maxSecondsRef.current = Number(json.maxSeconds);
      if (Number(json.maxTurns) > 0) maxTurnsRef.current = Number(json.maxTurns);

      if (!navigator.mediaDevices?.getUserMedia) {
        fail(t('This browser cannot use the microphone here. Try Chrome or Safari, or keep chatting in text.'));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      if (!aliveRef.current || myBoot !== bootRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (!primed.ctx || primed.ctx.state === 'closed') primeLiveTalkAudio();
      const ctx = primed.ctx;
      if (!ctx) {
        fail(t('This browser cannot process audio here. You can keep chatting in text.'));
        return;
      }
      await ctx.resume().catch(() => undefined);
      audioRef.current = primed.audio || new Audio();

      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const silent = ctx.createGain();
      silent.gain.value = 0;
      src.connect(proc);
      proc.connect(silent);
      silent.connect(ctx.destination);
      proc.onaudioprocess = (e) => onFrame(e.inputBuffer.getChannelData(0), ctx.sampleRate);
      nodesRef.current = [src, proc, silent];

      startListening();
    } catch (e: any) {
      fail(
        e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
          ? t('Microphone access is blocked. Allow it in your browser settings, then try again.')
          : e?.name === 'NotFoundError'
            ? t('No microphone found.')
            : t('Could not start live talk. Check your microphone and try again.')
      );
    }
  }

  function fail(msg: string) {
    setError(msg);
    go('error');
    teardown();
  }

  function teardown() {
    speakTokenRef.current++;
    stopPlayRef.current?.();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    stopBrowserRec();
    const ws = wsRef.current;
    wsRef.current = null;
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    nodesRef.current.forEach((n) => {
      try {
        n.disconnect();
      } catch {
        /* ignore */
      }
    });
    nodesRef.current = [];
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setLevel(0);
  }

  function close() {
    aliveRef.current = false;
    teardown();
    props.current.onClose();
  }

  // ---------- microphone frames / turn-taking ----------
  function onFrame(data: Float32Array, rate: number) {
    const lv = rms(data);
    const now = performance.now();
    const p = phaseRef.current;
    if (mutedRef.current || p === 'paused' || p === 'starting' || p === 'error') {
      setLevel(0);
      return;
    }
    levelRef.current = levelRef.current * 0.6 + lv * 0.4;
    micLevelRef.current = Math.min(1, levelRef.current * 10);
    setLevel(levelRef.current);

    if (p === 'listening') {
      const pcm = downsampleTo16k(data, rate);
      pcmRef.current.push(pcm);
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: int16ToBase64(pcm), commit: false, sample_rate: TALK_SAMPLE_RATE }));
        } catch {
          /* turn transcript still works */
        }
      }
      const threshold = Math.max(0.012, floorRef.current * 3);
      if (lv > threshold) markVoice(now);
      else if (!heardRef.current) floorRef.current = floorRef.current * 0.95 + lv * 0.05;

      if (!heardRef.current) {
        if (pcmRef.current.length > 12) pcmRef.current.shift();
        if (now - listenStartRef.current > IDLE_PAUSE_MS) pause();
        return;
      }
      const spoken = [...committedRef.current, partialRef.current].join(' ').trim() || browserTextRef.current;
      const quiet = now - lastVoiceRef.current;
      const need = trailingIncomplete(spoken) ? 1500 : SILENCE_MS;
      if (quiet > need) void endTurn();
      else if (now - turnStartRef.current > MAX_TURN_SECONDS * 1000) void endTurn();
    } else if (p === 'speaking') {
      // Barge-in: talking over MO stops the reply.
      const threshold = Math.max(0.05, floorRef.current * 8);
      if (lv > threshold) {
        bargeRef.current += data.length / rate;
        if (bargeRef.current > 0.35) interrupt();
      } else bargeRef.current = 0;
    } else if (p === 'thinking') {
      const threshold = Math.max(0.025, floorRef.current * 4);
      if (lv > threshold) {
        thinkBargeRef.current += data.length / rate;
        if (thinkBargeRef.current > 0.3) {
          thinkBargeRef.current = 0;
          resumeFromThinking();
        }
      } else thinkBargeRef.current = 0;
    }
  }

  function markVoice(now: number) {
    if (!heardRef.current) {
      heardRef.current = true;
      turnStartRef.current = now;
      setHeard(true);
    }
    lastVoiceRef.current = now;
  }

  // ---------- live words ----------

  function startBrowserRec() {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    stopBrowserRec();
    const rec = new Ctor();
    rec.lang = BROWSER_VOICE_LANG[props.current.lang] || navigator.language || 'en-GB';
    rec.continuous = true;
    rec.interimResults = true;
    let finals = '';
    rec.onresult = (e: any) => {
      let partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals += r[0].transcript + ' ';
        else partial += r[0].transcript;
      }
      browserTextRef.current = (finals + partial).replace(/\s+/g, ' ').trim();
      if (phaseRef.current === 'listening' && !partialRef.current && browserTextRef.current) {
        setLive(browserTextRef.current);
        markVoice(performance.now());
      }
    };
    rec.onerror = () => undefined;
    rec.onend = () => {
      if (recRef.current === rec && phaseRef.current === 'listening' && aliveRef.current) {
        try {
          rec.start();
        } catch {
          /* ignore */
        }
      }
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      /* ignore */
    }
  }

  function stopBrowserRec() {
    const r = recRef.current;
    recRef.current = null;
    try {
      r?.abort();
    } catch {
      /* ignore */
    }
  }

  // ---------- turns ----------
  function startListening() {
    if (!aliveRef.current) return;
    pcmRef.current = [];
    heardRef.current = false;
    setHeard(false);
    partialRef.current = '';
    committedRef.current = [];
    browserTextRef.current = '';
    bargeRef.current = 0;
    listenStartRef.current = performance.now();
    setLive('');
    go('listening');
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) startBrowserRec();
  }

  function pause() {
    stopBrowserRec();
    pcmRef.current = [];
    setLive('');
    go('paused');
  }

  async function transcribe(chunks: Int16Array[], turnId: string): Promise<string> {
    const total = chunks.reduce((n, c) => n + c.length, 0);
    if (total < TALK_SAMPLE_RATE * 0.3) return '';
    const form = new FormData();
    form.append('file', new Blob([encodeWav(chunks)], { type: 'audio/wav' }), 'turn.wav');
    form.append('requestId', turnId);
    form.append('lang', props.current.lang || '');
    if (props.current.businessId) form.append('businessId', props.current.businessId);
    const res = await fetch('/api/ask-mo/live-talk', { method: 'POST', body: form });
    const json: any = await res.json().catch(() => ({}));
    return res.ok ? String(json.text || '').trim() : '';
  }

  async function endTurn() {
    if (phaseRef.current !== 'listening') return;
    go('thinking');
    const myTurn = ++thinkTokenRef.current;
    const turnId = `${sessionRef.current}:${myTurn}`;
    stopBrowserRec();
    const chunks = pcmRef.current;
    pcmRef.current = [];
    pendingChunksRef.current = chunks;
    pendingTextRef.current = '';
    let text = '';

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 1500);
        commitWaiterRef.current = () => {
          window.clearTimeout(timer);
          resolve();
        };
        try {
          ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: '', commit: true, sample_rate: TALK_SAMPLE_RATE }));
        } catch {
          resolve();
        }
      });
      commitWaiterRef.current = null;
      text = [...committedRef.current, partialRef.current].join(' ').replace(/\s+/g, ' ').trim();
    }
    const quick = browserTextRef.current.trim();
    // OpenRouter hears Hausa/Yoruba/etc. far better than phone dictation,
    // so it wins when available; browser words are the fallback.
    if (!text && cfgRef.current?.stt === 'openrouter') text = await transcribe(chunks, turnId).catch(() => '');
    if (!text) text = quick;
    if (!aliveRef.current || myTurn !== thinkTokenRef.current) return;
    setLive('');

    text = cleanBackchannel(text);
    if (carryRef.current) text = `${carryRef.current} ${text}`.trim();
    if (!text) {
      startListening();
      return;
    }
    carryRef.current = '';
    setCarry('');
    if (isStopPhrase(text)) {
      close();
      return;
    }
    pendingTextRef.current = text;
    addTurn('me', text);
    turnCountRef.current += 1;

    let reply = '';
    try {
      reply = await props.current.onSend(text);
    } catch {
      reply = '';
    }
    if (!aliveRef.current || myTurn !== thinkTokenRef.current) return;
    pendingTextRef.current = '';
    pendingChunksRef.current = [];
    if (!reply.trim()) {
      addTurn('mo', t('Sorry, I could not answer that just now. Try again?'));
      startListening();
      return;
    }
    await speakReply(reply, turnId);
    if (!aliveRef.current || (phaseRef.current as Phase) !== 'speaking') return;
    if (turnCountRef.current >= maxTurnsRef.current) {
      addTurn('mo', t('That is our live talk limit for now. Keep chatting with me here in text.'));
      window.setTimeout(close, 2500);
      go('paused');
      return;
    }
    startListening();
  }

  /** Kept talking while MO thinks: drop that reply and keep listening. */
  function resumeFromThinking() {
    thinkTokenRef.current++;
    stopPlayRef.current?.();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    const prevText = pendingTextRef.current;
    const prevChunks = pendingChunksRef.current;
    pendingTextRef.current = '';
    pendingChunksRef.current = [];
    if (prevText) {
      carryRef.current = prevText;
      setCarry(prevText);
      setTurns((list) => {
        const i = list.map((x) => x.who).lastIndexOf('me');
        return i >= 0 ? list.filter((_, k) => k !== i) : list;
      });
    }
    startListening();
    if (!prevText && prevChunks.length) pcmRef.current = [...prevChunks];
    const now = performance.now();
    heardRef.current = true;
    setHeard(true);
    turnStartRef.current = now;
    lastVoiceRef.current = now;
  }

  // ---------- MO voice ----------
  async function fetchSpeech(text: string, turnId: string): Promise<Blob | null> {
    if (ttsOffRef.current || cfgRef.current?.tts === 'browser') return null;
    try {
      const res = await fetch('/api/ask-mo/live-talk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'speak', text, turnId, businessId: props.current.businessId }),
      });
      if (res.status === 204 || (!res.ok && res.status !== 429)) {
        ttsOffRef.current = true;
        return null;
      }
      if (!res.ok) return null;
      const blob = await res.blob();
      return blob.size ? blob : null;
    } catch {
      return null;
    }
  }

  function playBlob(blob: Blob): Promise<void> {
    return new Promise((resolve) => {
      const a = audioRef.current || new Audio();
      audioRef.current = a;
      // Tap playback for MO's lip-sync (once per element; routing through
      // the primed context also keeps iOS playback unlocked).
      try {
        const ctx = primed.ctx;
        if (ctx && tappedRef.current !== a) {
          const srcNode = ctx.createMediaElementSource(a);
          const an = ctx.createAnalyser();
          an.fftSize = 512;
          an.smoothingTimeConstant = 0.55;
          srcNode.connect(an);
          an.connect(ctx.destination);
          analyserRef.current = an;
          tappedRef.current = a;
        }
        void primed.ctx?.resume().catch(() => undefined);
      } catch {
        analyserRef.current = null; // rig falls back to envelope lip-sync
      }
      const url = URL.createObjectURL(blob);
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        a.onended = null;
        a.onerror = null;
        URL.revokeObjectURL(url);
        if (stopPlayRef.current === stop) stopPlayRef.current = null;
        resolve();
      };
      const stop = () => {
        try {
          a.pause();
        } catch {
          /* ignore */
        }
        done();
      };
      stopPlayRef.current = stop;
      a.onended = done;
      a.onerror = done;
      a.src = url;
      a.play().catch(done);
    });
  }

  function speakBrowser(text: string): Promise<void> {
    return new Promise((resolve) => {
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
      if (!synth) return resolve();
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        if (stopPlayRef.current === stop) stopPlayRef.current = null;
        resolve();
      };
      const stop = () => {
        synth.cancel();
        done();
      };
      const u = new SpeechSynthesisUtterance(text);
      const want = BROWSER_VOICE_LANG[props.current.lang] || 'en-GB';
      const voice =
        synth.getVoices().find((v) => v.lang === want) ||
        synth.getVoices().find((v) => v.lang?.startsWith(want.slice(0, 2))) ||
        null;
      if (voice) u.voice = voice;
      u.lang = voice?.lang || want;
      u.rate = 1.03;
      u.onend = done;
      u.onerror = done;
      stopPlayRef.current = stop;
      synth.speak(u);
      window.setTimeout(done, Math.min(45000, 2500 + text.length * 90));
    });
  }

  async function speakReply(reply: string, turnId: string) {
    const token = ++speakTokenRef.current;
    go('speaking');
    const id = addTurn('mo', reply);
    setSpeakingId(id);
    const parts = splitForSpeech(speakableText(reply));
    let next: Promise<Blob | null> | null = parts.length ? fetchSpeech(parts[0], turnId) : null;
    for (let i = 0; i < parts.length; i++) {
      if (speakTokenRef.current !== token || !aliveRef.current) return;
      const current = next;
      next = i + 1 < parts.length ? fetchSpeech(parts[i + 1], turnId) : null;
      const blob = current ? await current : null;
      if (speakTokenRef.current !== token || !aliveRef.current) return;
      if (blob) await playBlob(blob);
      else await speakBrowser(parts[i]);
    }
    if (speakTokenRef.current === token) setSpeakingId(null);
  }

  function interrupt() {
    speakTokenRef.current++;
    stopPlayRef.current?.();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    setSpeakingId(null);
    startListening();
  }

  function tapMo() {
    const p = phaseRef.current;
    if (p === 'speaking') interrupt();
    else if (p === 'paused') startListening();
    else if (p === 'listening' && heardRef.current) void endTurn();
  }

  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    streamRef.current?.getAudioTracks().forEach((track) => (track.enabled = !next));
    if (phaseRef.current === 'listening') {
      if (next) {
        stopBrowserRec();
        pcmRef.current = [];
        heardRef.current = false;
        setHeard(false);
        setLive('');
      } else startListening();
    }
  }

  const status =
    phase === 'starting'
      ? t('Connecting…')
      : phase === 'error'
        ? error || t('Live talk stopped.')
        : phase === 'paused'
          ? t('Paused. Tap MO to keep talking.')
          : phase === 'thinking'
            ? t('MO is thinking…')
            : phase === 'speaking'
              ? t('MO is speaking · talk or tap MO to interrupt')
              : muted
                ? t('You are muted')
                : heard
                  ? t('Listening… pause when you are done')
                  : t('Go ahead, MO is listening');

  const moMode: MoMode =
    phase === 'thinking' ? 'working' : phase === 'speaking' ? 'talking' : phase === 'listening' ? 'listening' : 'idle';
  const lv = phase === 'listening' ? Math.min(1, level * 10) : 0;
  const rtl = lang === 'ar';
  const callStatus =
    phase === 'thinking'
      ? t('Working on it…')
      : phase === 'speaking'
        ? t('Speaking')
        : phase === 'listening'
          ? muted
            ? t('You are muted')
            : t('Listening')
          : status;

  const ui = (
    <div
      className={styles.root}
      data-theme={theme}
      dir={rtl ? 'rtl' : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={t('Live talk with MO')}
    >
      <header className={styles.head}>
        <span className={styles.callChip}>
          <span className={`${styles.liveDot} ${phase !== 'error' ? styles.liveDotOn : ''}`} aria-hidden />
          {t('Live talk')} · {formatClock(elapsed)}
        </span>
      </header>

      <main className={styles.stage}>
        <button
          type="button"
          className={styles.moStage}
          style={{ ['--lv' as any]: lv }}
          onClick={tapMo}
          aria-label={phase === 'speaking' ? t('Interrupt') : phase === 'paused' ? t('Keep talking') : t('Send now')}
        >
          <MoCallAvatar mode={moMode} analyserRef={analyserRef} micLevelRef={micLevelRef} size={420} />
        </button>
        <h2 className={styles.moName}>MO</h2>
        <p className={styles.status} role="status">
          {callStatus}
        </p>
        <p className={styles.hint}>{status !== callStatus ? status : ''}</p>
      </main>

      <div className={styles.captions} ref={logRef} aria-live="polite">
        {turns.length === 0 && !live && phase !== 'error' && (
          <p className={styles.empty}>{t('Say what you need. What you say shows up here as you talk.')}</p>
        )}
        {turns.slice(-4).map((turn) =>
          turn.who === 'me' ? (
            <div key={turn.id} className={styles.me}>
              {turn.text}
            </div>
          ) : (
            <div key={turn.id} className={`${styles.mo} ${speakingId === turn.id ? styles.moOn : ''}`}>
              <p>{turn.text}</p>
            </div>
          )
        )}
        {(carry || live) && <div className={`${styles.me} ${styles.live}`}>{[carry, live].filter(Boolean).join(' ')}</div>}
      </div>

      <footer className={styles.foot}>
        <div className={styles.ctrls}>
          {phase !== 'error' && (
            <button type="button" className={`${styles.ctl} ${muted ? styles.ctlOn : ''}`} onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t('Unmute') : t('Mute')}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
                {muted && <path d="M3 3l18 18" />}
              </svg>
            </button>
          )}
          <button type="button" className={styles.end} onClick={close} aria-label={phase === 'error' ? t('Back to text chat') : t('End live talk')}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden>
              <path d="M12 9c-1.6 0-3.2.3-4.7.8L5.4 7.9A1.6 1.6 0 0 0 3.2 9.4C3.9 15.2 8.8 20.1 14.6 20.8a1.6 1.6 0 0 0 1.5-2.2l-1.9-1.9c.5-1.5.8-3.1.8-4.7V9h-3Z" transform="rotate(135 12 12)" />
            </svg>
          </button>
        </div>
        <span className={styles.ctrlLabels}>
          {phase !== 'error' && <span>{muted ? t('Unmute') : t('Mute')}</span>}
          <span>{phase === 'error' ? t('Back to text chat') : t('End live talk')}</span>
        </span>
        {cfg && <small className={styles.privacy}>{t('Audio is not saved. The transcript is saved to this chat.')}</small>}
      </footer>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(ui, document.body);
}
