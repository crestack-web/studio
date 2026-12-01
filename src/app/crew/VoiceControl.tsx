'use client';

/**
 * Crew voice (v1, flag-gated): talk to the crew in English and hear replies.
 *
 * - Speech-to-text and text-to-speech use the browser's built-in Web Speech
 *   APIs, so there is no new vendor, key or per-minute cost in this version.
 * - Every spoken request goes through the same Crew chat path as typed
 *   messages (Crew HQ delegation, memory, approval tasks).
 * - Voice never approves anything. Actions that send, order or pay stay as
 *   approval tasks that the owner confirms by tapping in Tasks.
 *
 * On by default; disable with NEXT_PUBLIC_CREW_VOICE=0.
 */
import { useEffect, useRef, useState } from 'react';
import styles from './Crew.module.css';

type Msg = { from: string; text: string };
type Mode = 'off' | 'listening' | 'thinking' | 'speaking';

/** On by default; set NEXT_PUBLIC_CREW_VOICE=0 to hide the mic. */
export const VOICE_ENABLED = process.env.NEXT_PUBLIC_CREW_VOICE !== '0';

function recognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function speakable(text: string) {
  return text
    .replace(/\[(.+?)\]\((.+?)\)/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/[*_`#>|]/g, '')
    .replace(/\n+/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1500);
}

function pickVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === 'en-NG') ||
    voices.find((v) => v.lang === 'en-GB') ||
    voices.find((v) => v.lang?.startsWith('en')) ||
    null
  );
}

export default function VoiceControl({
  messages,
  busy,
  onSend,
  nameFor,
}: {
  messages: Msg[];
  busy: boolean;
  onSend: (text: string) => Promise<void> | void;
  nameFor: (agentId: string) => string;
}) {
  const [supported, setSupported] = useState(false);
  const [mode, setMode] = useState<Mode>('off');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<any>(null);
  const activeRef = useRef(false);
  const awaitingRef = useRef(false);
  const spokenRef = useRef(messages.length);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    setSupported(Boolean(recognitionCtor()) && typeof window !== 'undefined' && 'speechSynthesis' in window);
    return () => {
      activeRef.current = false;
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
      if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    };
  }, []);

  function stopAll() {
    activeRef.current = false;
    awaitingRef.current = false;
    try {
      recRef.current?.abort();
    } catch {
      /* ignore */
    }
    window.speechSynthesis?.cancel();
    setInterim('');
    setMode('off');
  }

  function listen() {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = '';

    rec.onresult = (e: any) => {
      let partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else partial += r[0].transcript;
      }
      setInterim((finalText + ' ' + partial).trim());
    };
    rec.onerror = (e: any) => {
      if (e?.error === 'no-speech' || e?.error === 'aborted') return;
      setError(
        e?.error === 'not-allowed' || e?.error === 'service-not-allowed'
          ? 'Microphone access is blocked. Allow it in your browser settings and try again.'
          : 'Voice had a problem. You can keep typing instead.'
      );
      stopAll();
    };
    rec.onend = () => {
      const q = finalText.trim();
      setInterim('');
      if (!activeRef.current) return;
      if (!q) {
        stopAll();
        return;
      }
      if (/^(stop|cancel|that's all|goodbye|bye)\b/i.test(q)) {
        stopAll();
        return;
      }
      awaitingRef.current = true;
      // Skip the owner's own message that ask() appends.
      spokenRef.current = messagesRef.current.length + 1;
      setMode('thinking');
      void onSend(q);
    };

    recRef.current = rec;
    setError(null);
    setMode('listening');
    try {
      rec.start();
    } catch {
      /* already listening */
    }
  }

  // Speak new crew replies after a voice request completes.
  useEffect(() => {
    if (!awaitingRef.current || busy) return;
    const fresh = messages.slice(spokenRef.current).filter((m) => m.from !== 'me' && m.text);
    if (!fresh.length) return;
    awaitingRef.current = false;
    spokenRef.current = messages.length;

    const synth = window.speechSynthesis;
    synth.cancel();
    const voice = pickVoice();
    const multi = new Set(fresh.map((m) => m.from)).size > 1;
    setMode('speaking');
    fresh.forEach((m, i) => {
      const u = new SpeechSynthesisUtterance(`${multi ? `${nameFor(m.from)}: ` : ''}${speakable(m.text)}`);
      if (voice) u.voice = voice;
      u.lang = voice?.lang || 'en-GB';
      u.rate = 1.03;
      if (i === fresh.length - 1) {
        u.onend = () => {
          if (activeRef.current) listen();
          else setMode('off');
        };
      }
      synth.speak(u);
    });
  }, [messages, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!supported) return null;

  const label =
    mode === 'off' ? 'Talk to your crew' : mode === 'speaking' ? 'Interrupt and speak' : 'Stop voice';

  return (
    <>
      {(mode !== 'off' || error) && (
        <div className={styles.voiceStatus} role="status" aria-live="polite">
          {error
            ? error
            : mode === 'listening'
              ? interim || 'Listening... say "stop" to end'
              : mode === 'thinking'
                ? 'Your crew is on it...'
                : 'Speaking. Tap the mic to interrupt.'}
        </div>
      )}
      <button
        type="button"
        className={`${styles.voiceBtn} ${mode !== 'off' ? styles.voiceBtnOn : ''}`}
        aria-label={label}
        title={label}
        disabled={busy && mode === 'off'}
        onClick={() => {
          if (mode === 'off') {
            activeRef.current = true;
            window.speechSynthesis?.cancel();
            listen();
          } else if (mode === 'speaking') {
            window.speechSynthesis.cancel();
            listen();
          } else {
            stopAll();
          }
        }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
        </svg>
      </button>
    </>
  );
}
