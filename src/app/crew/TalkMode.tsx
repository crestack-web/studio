'use client';

/**
 * Crew Talk: a hands-free voice conversation with your crew.
 *
 *  - Tap "Talk" in the composer; speak naturally. Your words appear live and the
 *    turn ends by itself when you pause.
 *  - The crew answers out loud and in text. Speak (or tap the orb) to interrupt.
 *  - Every turn goes through the normal Crew chat, so the transcript is saved
 *    to the conversation. Voice never approves actions on its own.
 *
 * Providers (chosen on the server, see src/lib/crew/voice.ts):
 *   live words  ElevenLabs Scribe Realtime -> browser speech recognition
 *   turn text   Mistral Voxtral            -> browser speech recognition
 *   crew voice  ElevenLabs Flash           -> Mistral Voxtral TTS -> browser voice
 *
 * On by default; set NEXT_PUBLIC_CREW_VOICE=0 to hide Talk.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './Crew.module.css';
import RichText from './RichText';
import {
  speakableText,
  splitForSpeech,
  downsampleTo16k,
  encodeWav,
  rms,
  int16ToBase64,
  isStopPhrase,
  formatClock,
  MAX_TURN_SECONDS,
  TALK_SAMPLE_RATE,
  TALK_VOICES,
  trailingIncomplete,
  cleanBackchannel,
  pickAck,
  ACK_PHRASES,
  type VoiceConfig,
} from '@/lib/crew/voice-shared';

export const VOICE_ENABLED = process.env.NEXT_PUBLIC_CREW_VOICE !== '0';

type Reply = { from: string; text: string };
type Turn = { id: number; who: string; text: string };
type Phase = 'starting' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'error';

const SILENCE_MS = 750;
const IDLE_PAUSE_MS = 120_000;
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

const primed: { ctx: AudioContext | null; audio: HTMLAudioElement | null } = { ctx: null, audio: null };

/** Call from the Talk button's click so mobile browsers allow audio playback. */
export function primeTalkAudio() {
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
}

/** Town-style voice glyph: a small waveform. */
export function TalkGlyph({ size = 18 }: { size?: number }) {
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

function pickBrowserVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === 'en-NG') ||
    voices.find((v) => v.lang === 'en-GB' && /natural|neural|google/i.test(v.name)) ||
    voices.find((v) => v.lang === 'en-GB') ||
    voices.find((v) => v.lang?.startsWith('en')) ||
    null
  );
}

export default function TalkMode({
  agentId,
  agentName,
  avatarFor,
  nameFor,
  getToken,
  onSend,
  onClose,
  theme,
}: {
  agentId: string;
  agentName: string;
  avatarFor: (id: string) => string;
  nameFor: (id: string) => string;
  getToken: () => Promise<string>;
  onSend: (text: string, signal?: AbortSignal) => Promise<Reply[]>;
  onClose: () => void;
  theme?: string;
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
  const [cfg, setCfg] = useState<VoiceConfig | null>(null);
  const [speaking, setSpeaking] = useState<{ id: number; who: string } | null>(null);
  const [voiceChoice, setVoiceChoice] = useState<string>(() => {
    try {
      return localStorage.getItem('crew_talk_voice') || 'crew';
    } catch {
      return 'crew';
    }
  });
  const [voiceMenu, setVoiceMenu] = useState(false);
  const voiceRef = useRef(voiceChoice);
  voiceRef.current = voiceChoice;

  const phaseRef = useRef<Phase>('starting');
  const aliveRef = useRef(true);
  const bootRef = useRef(0);
  const mutedRef = useRef(false);
  const cfgRef = useRef<VoiceConfig | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nodesRef = useRef<AudioNode[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const recRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopPlayRef = useRef<(() => void) | null>(null);
  const speakTokenRef = useRef(0);
  const ttsOffRef = useRef(false);

  const pcmRef = useRef<Int16Array[]>([]);
  const heardRef = useRef(false);
  const lastVoiceRef = useRef(0);
  const turnStartRef = useRef(0);
  const listenStartRef = useRef(0);
  const floorRef = useRef(0.006);
  const levelRef = useRef(0);
  // Interruptions and human touches
  const thinkTokenRef = useRef(0);
  const thinkBargeRef = useRef(0);
  const sendAbortRef = useRef<AbortController | null>(null);
  const pendingTextRef = useRef('');
  const pendingChunksRef = useRef<Int16Array[]>([]);
  const carryRef = useRef('');
  const ackCacheRef = useRef<Map<string, Blob>>(new Map());
  const ackPromiseRef = useRef<Promise<void> | null>(null);
  const ackBusyUntilRef = useRef(0);
  const lastBackchannelRef = useRef(0);
  const lateTimerRef = useRef<number | null>(null);
  const bargeRef = useRef(0);
  const partialRef = useRef('');
  const committedRef = useRef<string[]>([]);
  const commitWaiterRef = useRef<(() => void) | null>(null);
  const browserTextRef = useRef('');
  const idRef = useRef(0);
  const logRef = useRef<HTMLDivElement | null>(null);

  const props = useRef({ agentId, agentName, getToken, onSend, onClose });
  props.current = { agentId, agentName, getToken, onSend, onClose };

  function go(p: Phase) {
    phaseRef.current = p;
    setPhase(p);
  }

  function addTurn(who: string, text: string) {
    const id = ++idRef.current;
    setTurns((t) => [...t, { id, who, text }]);
    return id;
  }

  async function authHeaders(): Promise<Record<string, string>> {
    const t = await props.current.getToken();
    return { Authorization: `Bearer ${t}` };
  }

  // ---------- lifecycle ----------
  useEffect(() => {
    aliveRef.current = true;
    const myBoot = ++bootRef.current;
    void boot(myBoot);
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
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
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, live]);

  async function boot(myBoot: number) {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/crew/voice', { headers }).catch(() => null);
      const json: any = res && res.ok ? await res.json().catch(() => null) : null;
      const c: VoiceConfig = json?.config || { stt: 'browser', live: 'browser', tts: 'browser' };
      cfgRef.current = c;
      setCfg(c);

      if (!navigator.mediaDevices?.getUserMedia) {
        fail('This browser can’t use the microphone here. Try Chrome or Safari.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      if (!aliveRef.current || myBoot !== bootRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      if (!primed.ctx || primed.ctx.state === 'closed') primeTalkAudio();
      const ctx = primed.ctx;
      if (!ctx) {
        fail('This browser can’t process audio here.');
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

      if (c.live === 'elevenlabs') void openLive();
      startListening();
      void preloadAcks();
    } catch (e: any) {
      fail(
        e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
          ? 'Microphone access is blocked. Allow it in your browser settings, then try again.'
          : e?.name === 'NotFoundError'
            ? 'No microphone found.'
            : 'Could not start Talk. Check your microphone and try again.'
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
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLevel(0);
  }

  function close() {
    aliveRef.current = false;
    teardown();
    props.current.onClose();
  }

  // ---------- microphone frames ----------
  function onFrame(data: Float32Array, rate: number) {
    const lv = rms(data);
    const now = performance.now();
    const p = phaseRef.current;
    if (mutedRef.current || p === 'paused') {
      setLevel(0);
      return;
    }
    // Smooth the level so the orb blooms instead of flickering.
    levelRef.current = levelRef.current * 0.6 + lv * 0.4;
    setLevel(levelRef.current);

    if (p === 'listening') {
      const pcm = downsampleTo16k(data, rate);
      pcmRef.current.push(pcm);
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: int16ToBase64(pcm), commit: false, sample_rate: TALK_SAMPLE_RATE }));
        } catch {
          /* fall back to turn transcript */
        }
      }
      const threshold = Math.max(0.012, floorRef.current * 3);
      if (now < ackBusyUntilRef.current) {
        // our own "mm-hmm" is playing: don't treat it as the owner, don't end the turn
        if (heardRef.current) lastVoiceRef.current = now;
      } else if (lv > threshold) markVoice(now);
      else if (!heardRef.current) floorRef.current = floorRef.current * 0.95 + lv * 0.05;

      if (!heardRef.current) {
        // keep ~1s of lead-in audio only
        if (pcmRef.current.length > 12) pcmRef.current.shift();
        if (now - listenStartRef.current > IDLE_PAUSE_MS) pause();
        return;
      }
      const spoken = [...committedRef.current, partialRef.current].join(' ').trim() || browserTextRef.current;
      const quiet = now - lastVoiceRef.current;
      // Wait longer when they trail off mid-thought ("...and", "so", "um").
      const need = trailingIncomplete(spoken) ? 1500 : SILENCE_MS;
      if (quiet > need) void endTurn();
      else if (now - turnStartRef.current > MAX_TURN_SECONDS * 1000) void endTurn();
      else if (
        quiet > 380 &&
        quiet < 600 &&
        now - turnStartRef.current > 6500 &&
        now - lastBackchannelRef.current > 7000 &&
        ackCacheRef.current.has('Mm-hmm.')
      ) {
        // Long story: a soft "mm-hmm" in a short pause, like a real listener.
        lastBackchannelRef.current = now;
        void playAck('Mm-hmm.');
      }
    } else if (p === 'speaking') {
      // barge-in: the user starts talking over the crew
      const t = Math.max(0.05, floorRef.current * 8);
      if (lv > t) {
        bargeRef.current += data.length / rate;
        if (bargeRef.current > 0.35) interrupt();
      } else bargeRef.current = 0;
    } else if (p === 'thinking') {
      // The owner keeps talking while Mo is thinking: stop and keep listening.
      if (now < ackBusyUntilRef.current) {
        thinkBargeRef.current = 0;
        return;
      }
      const t = Math.max(0.025, floorRef.current * 4);
      if (lv > t) {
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
  async function openLive() {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/crew/voice', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'live_token' }),
      });
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || !json.token || !aliveRef.current) return;
      const qs = new URLSearchParams({
        model_id: 'scribe_v2_realtime',
        token: String(json.token),
        audio_format: 'pcm_16000',
        commit_strategy: 'manual',
      });
      const ws = new WebSocket(`wss://api.elevenlabs.io/v1/speech-to-text/realtime?${qs.toString()}`);
      ws.onmessage = (ev) => {
        let m: any;
        try {
          m = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        const type = String(m?.message_type || '');
        if (type === 'partial_transcript') {
          if (phaseRef.current !== 'listening') return;
          const txt = String(m.text || '');
          partialRef.current = txt;
          const shown = [...committedRef.current, txt].join(' ').trim();
          if (shown) {
            setLive(shown);
            if (txt) markVoice(performance.now());
          }
        } else if (type === 'committed_transcript') {
          const txt = String(m.text || '').trim();
          if (txt) committedRef.current.push(txt);
          partialRef.current = '';
          commitWaiterRef.current?.();
        }
      };
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
      };
      ws.onerror = () => undefined;
      wsRef.current = ws;
      stopBrowserRec();
    } catch {
      /* browser recognition / turn transcript still work */
    }
  }

  function startBrowserRec() {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    stopBrowserRec();
    const rec = new Ctor();
    rec.lang = navigator.language || 'en-US';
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

  async function transcribe(chunks: Int16Array[]): Promise<string> {
    const total = chunks.reduce((n, c) => n + c.length, 0);
    if (total < TALK_SAMPLE_RATE * 0.3) return '';
    const form = new FormData();
    form.append('file', new Blob([encodeWav(chunks)], { type: 'audio/wav' }), 'turn.wav');
    const res = await fetch('/api/crew/voice', { method: 'POST', headers: await authHeaders(), body: form });
    const json: any = await res.json().catch(() => ({}));
    return res.ok ? String(json.text || '').trim() : '';
  }

  async function endTurn() {
    if (phaseRef.current !== 'listening') return;
    go('thinking');
    const myTurn = ++thinkTokenRef.current;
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
    // Fastest first: words the device already recognised, then the transcription service.
    const quick = browserTextRef.current.trim();
    if (!text && quick.split(/\s+/).length >= 2) text = quick;
    if (!text && cfgRef.current?.stt === 'mistral') text = await transcribe(chunks).catch(() => '');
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

    // A quick human acknowledgement while the crew works, and a filler if it's slow.
    ackPromiseRef.current = null;
    const ack = pickAck(text, Math.random());
    if (ack && ackCacheRef.current.has(ack)) ackPromiseRef.current = playAck(ack);
    if (lateTimerRef.current) window.clearTimeout(lateTimerRef.current);
    lateTimerRef.current = window.setTimeout(() => {
      if (thinkTokenRef.current === myTurn && phaseRef.current === 'thinking' && !ackPromiseRef.current && ackCacheRef.current.has('One sec.')) {
        ackPromiseRef.current = playAck('One sec.');
      }
    }, 3500);

    const ctrl = new AbortController();
    sendAbortRef.current = ctrl;
    let replies: Reply[] = [];
    try {
      replies = await props.current.onSend(text, ctrl.signal);
    } catch {
      replies = [];
    }
    if (lateTimerRef.current) window.clearTimeout(lateTimerRef.current);
    if (!aliveRef.current || myTurn !== thinkTokenRef.current || ctrl.signal.aborted) return;
    sendAbortRef.current = null;
    pendingTextRef.current = '';
    pendingChunksRef.current = [];
    if (!replies.length) {
      addTurn(props.current.agentId, 'Sorry, I couldn’t answer that just now. Try again?');
      startListening();
      return;
    }
    await speakReplies(replies);
    if (aliveRef.current && (phaseRef.current as Phase) === 'speaking') startListening();
  }

  /** The owner kept talking while Mo was thinking: drop that reply and keep listening. */
  function resumeFromThinking() {
    thinkTokenRef.current++;
    sendAbortRef.current?.abort();
    sendAbortRef.current = null;
    if (lateTimerRef.current) window.clearTimeout(lateTimerRef.current);
    ackPromiseRef.current = null;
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
    // Still transcribing the first part: keep that audio so nothing is lost.
    if (!prevText && prevChunks.length) pcmRef.current = [...prevChunks];
    const now = performance.now();
    heardRef.current = true;
    setHeard(true);
    turnStartRef.current = now;
    lastVoiceRef.current = now;
  }

  function playAck(phrase: string): Promise<void> {
    const blob = ackCacheRef.current.get(phrase);
    if (!blob) return Promise.resolve();
    ackBusyUntilRef.current = performance.now() + 1500;
    return playBlob(blob).finally(() => {
      ackBusyUntilRef.current = performance.now() + 250;
    });
  }

  async function preloadAcks() {
    if (cfgRef.current?.tts === 'browser') return;
    for (const phrase of ACK_PHRASES) {
      if (!aliveRef.current || ackCacheRef.current.has(phrase)) continue;
      const blob = await fetchSpeech(phrase, props.current.agentId);
      if (blob) ackCacheRef.current.set(phrase, blob);
      else if (ttsOffRef.current) return;
    }
  }

  // ---------- crew voice ----------
  async function fetchSpeech(text: string, agent: string): Promise<Blob | null> {
    if (ttsOffRef.current || cfgRef.current?.tts === 'browser') return null;
    try {
      const res = await fetch('/api/crew/voice', {
        method: 'POST',
        headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'speak', text, agentId: agent, voice: voiceRef.current }),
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
      const voice = pickBrowserVoice();
      if (voice) u.voice = voice;
      u.lang = voice?.lang || 'en-GB';
      u.rate = 1.03;
      u.onend = done;
      u.onerror = done;
      stopPlayRef.current = stop;
      synth.speak(u);
      window.setTimeout(done, Math.min(45000, 2500 + text.length * 90));
    });
  }

  async function speakReplies(replies: Reply[]) {
    const token = ++speakTokenRef.current;
    go('speaking');
    if (ackPromiseRef.current) {
      await ackPromiseRef.current;
      ackPromiseRef.current = null;
    }
    for (const r of replies) {
      if (speakTokenRef.current !== token || !aliveRef.current) return;
      const id = addTurn(r.from, r.text);
      setSpeaking({ id, who: r.from });
      const parts = splitForSpeech(speakableText(r.text));
      let next: Promise<Blob | null> | null = parts.length ? fetchSpeech(parts[0], r.from) : null;
      for (let i = 0; i < parts.length; i++) {
        if (speakTokenRef.current !== token || !aliveRef.current) return;
        const current = next;
        next = i + 1 < parts.length ? fetchSpeech(parts[i + 1], r.from) : null;
        const blob = current ? await current : null;
        if (speakTokenRef.current !== token || !aliveRef.current) return;
        if (blob) await playBlob(blob);
        else await speakBrowser(parts[i]);
      }
    }
    if (speakTokenRef.current === token) setSpeaking(null);
  }

  function interrupt() {
    speakTokenRef.current++;
    stopPlayRef.current?.();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    setSpeaking(null);
    startListening();
  }

  // ---------- controls ----------
  async function chooseVoice(id: string) {
    setVoiceChoice(id);
    voiceRef.current = id;
    try {
      localStorage.setItem('crew_talk_voice', id);
    } catch {
      /* ignore */
    }
    setVoiceMenu(false);
    ackCacheRef.current.clear();
    void preloadAcks();
    const p = phaseRef.current;
    if (p !== 'listening' && p !== 'paused') return;
    ttsOffRef.current = false;
    const token = ++speakTokenRef.current;
    stopBrowserRec();
    go('speaking');
    const sample = `Hi, it's ${props.current.agentName}. This is how I'll sound.`;
    const blob = await fetchSpeech(sample, props.current.agentId);
    if (speakTokenRef.current === token) {
      if (blob) await playBlob(blob);
      else await speakBrowser(sample);
    }
    if (speakTokenRef.current === token && aliveRef.current) startListening();
  }

  function tapOrb() {
    const p = phaseRef.current;
    if (p === 'speaking') interrupt();
    else if (p === 'paused') startListening();
    else if (p === 'listening' && heardRef.current) void endTurn();
  }

  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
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

  const speakerName = speaking ? nameFor(speaking.who) : agentName;
  const status =
    phase === 'starting'
      ? 'Connecting…'
      : phase === 'error'
        ? error || 'Talk stopped.'
        : phase === 'paused'
          ? 'Paused. Tap to keep talking.'
          : phase === 'thinking'
            ? `${agentName} is thinking…`
            : phase === 'speaking'
              ? `${speakerName} is speaking · talk or tap to interrupt`
              : muted
                ? 'You’re muted'
                : heard
                  ? 'Listening… pause when you’re done'
                  : `Go ahead, ${agentName} is listening`;

  const privacy = cfg ? 'Audio isn’t saved. The transcript is saved to this chat.' : '';

  const lv = phase === 'listening' ? Math.min(1, level * 10) : 0;

  const voiceLabel = voiceChoice === 'crew' ? 'Crew voices' : TALK_VOICES.find((x) => x.id === voiceChoice)?.name || 'Voice';

  const ui = (
    <div className={`${styles.talkRoot} ${styles.talk}`} data-theme={theme} role="dialog" aria-modal="true" aria-label={`Talk with ${agentName}`}>
      <header className={styles.talkHead}>
        <div className={styles.talkWho}>
          <img src={avatarFor(agentId)} alt="" />
          <div>
            <strong>{agentName}</strong>
            <span>
              <TalkGlyph size={12} /> Talk · {formatClock(elapsed)}
            </span>
          </div>
        </div>
        <div className={styles.talkHeadBtns}>
          <button type="button" className={styles.talkVoiceBtn} onClick={() => setVoiceMenu((m) => !m)} aria-expanded={voiceMenu} aria-label="Choose a voice">
            <TalkGlyph size={14} />
            <span>{voiceLabel}</span>
          </button>
        <button type="button" className={styles.talkClose} onClick={close} aria-label="End talk">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        </div>
      </header>

      {voiceMenu && (
        <div className={styles.talkVoices} role="listbox" aria-label="Choose a voice">
          <button
            type="button"
            role="option"
            aria-selected={voiceChoice === 'crew'}
            className={`${styles.talkVoice} ${voiceChoice === 'crew' ? styles.talkVoiceOn : ''}`}
            onClick={() => void chooseVoice('crew')}
          >
            <strong>Crew voices</strong>
            <span>Each crew member sounds different</span>
          </button>
          {TALK_VOICES.map((x) => (
            <button
              key={x.id}
              type="button"
              role="option"
              aria-selected={voiceChoice === x.id}
              className={`${styles.talkVoice} ${voiceChoice === x.id ? styles.talkVoiceOn : ''}`}
              onClick={() => void chooseVoice(x.id)}
            >
              <strong>{x.name}</strong>
              <span>{x.note}</span>
            </button>
          ))}
          {cfg?.tts === 'browser' && <p className={styles.talkVoiceNote}>Natural voices aren&apos;t switched on yet, so your phone&apos;s voice is used.</p>}
        </div>
      )}

      <div className={styles.talkLog} ref={logRef} aria-live="polite">
        {turns.length === 0 && !live && (
          <div className={styles.talkEmpty}>
            <img src={avatarFor(agentId)} alt="" />
            <p>Say what you need. What you say shows up here as you talk.</p>
          </div>
        )}
        {turns.map((t) =>
          t.who === 'me' ? (
            <div key={t.id} className={styles.talkMe}>
              {t.text}
            </div>
          ) : (
            <div key={t.id} className={`${styles.talkCrew} ${speaking?.id === t.id ? styles.talkCrewOn : ''}`}>
              <img src={avatarFor(t.who)} alt="" />
              <div>
                <span className={styles.talkName}>{nameFor(t.who)}</span>
                <p>
                  <RichText text={t.text} />
                </p>
              </div>
            </div>
          )
        )}
        {(carry || live) && <div className={`${styles.talkMe} ${styles.talkLive}`}>{[carry, live].filter(Boolean).join(' ')}</div>}
      </div>

      <footer className={styles.talkFoot}>
        <button
          type="button"
          className={`${styles.talkOrb} ${(styles as any)['orb_' + phase] || ''}`}
          style={{ ['--lv' as any]: lv }}
          onClick={tapOrb}
          aria-label={phase === 'speaking' ? 'Interrupt' : phase === 'paused' ? 'Keep talking' : 'Send now'}
        />
        <p className={styles.talkStatus} role="status">
          {status}
        </p>
        <div className={styles.talkCtrls}>
          {phase !== 'error' && (
            <button type="button" className={`${styles.talkCtl} ${muted ? styles.talkCtlOn : ''}`} onClick={toggleMute} aria-pressed={muted}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
                {muted && <path d="M3 3l18 18" />}
              </svg>
              <span>{muted ? 'Unmute' : 'Mute'}</span>
            </button>
          )}
          <button type="button" className={styles.talkEnd} onClick={close}>
            {phase === 'error' ? 'Close' : 'End'}
          </button>
        </div>
        {privacy && <small className={styles.talkPrivacy}>{privacy}</small>}
      </footer>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(ui, document.body);
}
