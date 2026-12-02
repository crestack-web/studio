'use client';

/**
 * Crew voice: talk to your crew and hear replies.
 *
 * While active, a panel covers the composer and always shows context:
 *  - Listening: who you're talking to, your words as you speak, Cancel / Send
 *  - Thinking: what was sent and to whom
 *  - Replying: who is speaking and the line being read, Stop / Talk
 *
 * Speech-to-text and text-to-speech use the browser's Web Speech APIs.
 * Requests go through the normal Crew chat path; voice never approves actions.
 * On by default; set NEXT_PUBLIC_CREW_VOICE=0 to hide the mic.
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

function Bars({ tone }: { tone: 'rec' | 'say' }) {
  return (
    <span className={`${styles.vBars} ${tone === 'rec' ? styles.vBarsRec : styles.vBarsSay}`} aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} style={{ animationDelay: `${i * 0.12}s` }} />
      ))}
    </span>
  );
}

export default function VoiceControl({
  messages,
  busy,
  onSend,
  nameFor,
  targetName,
}: {
  messages: Msg[];
  busy: boolean;
  onSend: (text: string) => Promise<void> | void;
  nameFor: (agentId: string) => string;
  targetName: string;
}) {
  const [supported, setSupported] = useState(false);
  const [mode, setMode] = useState<Mode>('off');
  const [heard, setHeard] = useState('');
  const [lastSent, setLastSent] = useState('');
  const [saying, setSaying] = useState<{ who: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<any>(null);
  const activeRef = useRef(false);
  const cancelRef = useRef(false);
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
    cancelRef.current = true;
    try {
      recRef.current?.abort();
    } catch {
      /* ignore */
    }
    window.speechSynthesis?.cancel();
    setHeard('');
    setSaying(null);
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
    cancelRef.current = false;

    rec.onresult = (e: any) => {
      let partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else partial += r[0].transcript;
      }
      setHeard((finalText + ' ' + partial).trim());
    };
    rec.onerror = (e: any) => {
      if (e?.error === 'no-speech' || e?.error === 'aborted') return;
      setError(
        e?.error === 'not-allowed' || e?.error === 'service-not-allowed'
          ? 'Microphone access is blocked. Allow it in your browser settings.'
          : 'Voice had a problem. You can keep typing.'
      );
      stopAll();
    };
    rec.onend = () => {
      const q = finalText.trim();
      if (cancelRef.current || !activeRef.current) return;
      if (!q || /^(stop|cancel|that's all|goodbye|bye)\b/i.test(q)) {
        stopAll();
        return;
      }
      awaitingRef.current = true;
      spokenRef.current = messagesRef.current.length + 1;
      setLastSent(q);
      setHeard('');
      setMode('thinking');
      void onSend(q);
    };

    recRef.current = rec;
    setError(null);
    setHeard('');
    setMode('listening');
    try {
      rec.start();
    } catch {
      /* already listening */
    }
  }

  // Read new crew replies aloud after a voice request completes.
  useEffect(() => {
    if (!awaitingRef.current || busy) return;
    const fresh = messages.slice(spokenRef.current).filter((m) => m.from !== 'me' && m.text);
    if (!fresh.length) return;
    awaitingRef.current = false;
    spokenRef.current = messages.length;

    const synth = window.speechSynthesis;
    synth.cancel();
    const voice = pickVoice();
    setMode('speaking');
    fresh.forEach((m, i) => {
      const text = speakable(m.text);
      const u = new SpeechSynthesisUtterance(text);
      if (voice) u.voice = voice;
      u.lang = voice?.lang || 'en-GB';
      u.rate = 1.03;
      u.onstart = () => setSaying({ who: nameFor(m.from), text });
      if (i === fresh.length - 1) {
        u.onend = () => {
          setSaying(null);
          if (activeRef.current) listen();
          else setMode('off');
        };
      }
      synth.speak(u);
    });
  }, [messages, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!supported) return null;

  const start = () => {
    activeRef.current = true;
    window.speechSynthesis?.cancel();
    listen();
  };

  return (
    <>
      {(mode !== 'off' || error) && (
        <div className={styles.vPanel} role="status" aria-live="polite">
          <div className={styles.vTop}>
            {mode === 'listening' && <Bars tone="rec" />}
            {mode === 'speaking' && <Bars tone="say" />}
            {mode === 'thinking' && <span className={styles.thinkOrb} aria-hidden />}
            <span className={styles.vContext}>
              {error
                ? 'Voice'
                : mode === 'listening'
                  ? `Listening · to ${targetName}`
                  : mode === 'thinking'
                    ? `Sent to ${targetName}`
                    : `${saying?.who || targetName} is replying`}
            </span>
          </div>
          <div className={styles.vText}>
            {error ? (
              error
            ) : mode === 'listening' ? (
              heard || <span className={styles.vHint}>Speak naturally. Tap send when you’re done.</span>
            ) : mode === 'thinking' ? (
              <>
                <span className={styles.vQuote}>“{lastSent}”</span>
                <span className={`${styles.vHint} ${styles.thinkShimmer}`}>Thinking…</span>
              </>
            ) : (
              <span className={styles.vSaying}>{saying?.text || '…'}</span>
            )}
          </div>
          <div className={styles.vActions}>
            {error ? (
              <button type="button" className={styles.vBtn} onClick={() => setError(null)}>
                Close
              </button>
            ) : mode === 'listening' ? (
              <>
                <button type="button" className={styles.vBtn} onClick={stopAll}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={`${styles.vBtn} ${styles.vBtnMain}`}
                  onClick={() => {
                    try {
                      recRef.current?.stop();
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  Send
                </button>
              </>
            ) : mode === 'speaking' ? (
              <>
                <button type="button" className={styles.vBtn} onClick={stopAll}>
                  Stop
                </button>
                <button
                  type="button"
                  className={`${styles.vBtn} ${styles.vBtnMain}`}
                  onClick={() => {
                    window.speechSynthesis.cancel();
                    setSaying(null);
                    listen();
                  }}
                >
                  Talk
                </button>
              </>
            ) : (
              <button type="button" className={styles.vBtn} onClick={stopAll}>
                End voice
              </button>
            )}
          </div>
        </div>
      )}
      <button
        type="button"
        className={`${styles.voiceBtn} ${mode !== 'off' ? styles.voiceBtnOn : ''}`}
        aria-label={mode === 'off' ? `Talk to ${targetName}` : 'End voice'}
        title={mode === 'off' ? `Talk to ${targetName}` : 'End voice'}
        disabled={busy && mode === 'off'}
        onClick={() => (mode === 'off' ? start() : stopAll())}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
        </svg>
      </button>
    </>
  );
}
