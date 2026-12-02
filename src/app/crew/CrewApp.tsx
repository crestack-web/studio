'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { getOAuthCallbackUrl } from '@/lib/site-url';
import { CREW_AGENTS, getAgent, CREW_VOICES } from '@/lib/crew/agents';
import styles from './Crew.module.css';
import RoutinesPanel from './RoutinesPanel';
import MemoryPanel from './MemoryPanel';
import BottomNav from './BottomNav';
import IdentityEditor from './IdentityEditor';
import Onboarding from './Onboarding';
import HireWizard from './HireWizard';
import { isHireId, hireAgentId, type CrewHire } from '@/lib/crew/hires-shared';
import { CHARACTERS } from '@/lib/crew/identity-shared';
import { resolveIdentity, type CrewIdentity } from '@/lib/crew/identity-shared';
import VoiceControl, { VOICE_ENABLED } from './VoiceControl';

type Tab = 'home' | 'chat' | 'tasks' | 'routines' | 'memory' | 'activity' | 'settings';
type Msg = { from: string; text: string };
type Session = { id: string; room: string; title: string; active?: boolean; threadId?: string; kind?: 'chat' | 'routine' };
type AuthPhase = 'checking' | 'gate' | 'ready';

function Icon({ name }: { name: string }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  switch (name) {
    case 'settings':
      return (
        <svg {...common}>
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...common}>
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2.5M9 2h6" />
        </svg>
      );
    case 'memory':
      return (
        <svg {...common}>
          <path d="M4 19.5V5a2 2 0 0 1 2-2h13v16H6.5A2.5 2.5 0 0 0 4 21.5v-2z" />
          <path d="M8 7h7M8 11h5" />
        </svg>
      );
    case 'chat':
      return (
        <svg {...common}>
          <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
        </svg>
      );
    case 'compose':
      return (
        <svg {...common}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
        </svg>
      );
    case 'logout':
      return (
        <svg {...common}>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...common}>
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
      );
    case 'arrow':
      return (
        <svg {...common}>
          <path d="M5 12h14M13 5l7 7-7 7" />
        </svg>
      );
    case 'home':
      return (
        <svg {...common}>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 10v10h14V10" />
        </svg>
      );
    case 'tasks':
      return (
        <svg {...common}>
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      );
    case 'activity':
      return (
        <svg {...common}>
          <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
        </svg>
      );
    case 'search':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
      );
    case 'menu':
      return (
        <svg {...common}>
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      );
    case 'plus':
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case 'chevUp':
      return (
        <svg {...common} width={14} height={14}>
          <path d="M6 14l6-6 6 6" />
        </svg>
      );
    case 'chevDown':
      return (
        <svg {...common} width={14} height={14}>
          <path d="M6 10l6 6 6-6" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...common}>
          <path d="M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5z" />
        </svg>
      );
    case 'sun':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      );
    case 'edit':
      return (
        <svg {...common} width={14} height={14}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
        </svg>
      );
    case 'close':
      return (
        <svg {...common}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    default:
      return null;
  }
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.2 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.5-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.2 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.3 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.6 39.6 16.3 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.1 5.6l.0.0 6.2 5.2C39.2 36.3 44 31 44 24c0-1.3-.1-2.5-.4-3.5z" />
    </svg>
  );
}

const GREETING: Record<string, string> = {
  mo: CREW_VOICES.mo.greeting,
};

function greetingFor(room: string) {
  if (room === 'mo') return GREETING.mo;
  const a = getAgent(room);
  if (!a) return GREETING.mo;
  if (!a.live) return `${a.name} joins in a later phase. Tally, Bin and Ledger are on duty now.`;
  return CREW_VOICES[a.id]?.greeting || `I'm ${a.name}. ${a.blurb}`;
}

function sessionTitle(room: string, firstUserMsg?: string) {
  if (firstUserMsg) return firstUserMsg.slice(0, 36) + (firstUserMsg.length > 36 ? '…' : '');
  if (room === 'mo') return 'Crew HQ';
  return getAgent(room)?.name || 'Chat';
}

function TypingDots() {
  return (
    <span className={styles.typing} aria-label="Thinking">
      <span />
      <span />
      <span />
    </span>
  );
}

function AuthGate({
  onBusmo,
  onGoogle,
  googleLoading,
  error,
}: {
  onBusmo: () => void;
  onGoogle: () => void;
  googleLoading: boolean;
  error: string | null;
}) {
  const showcase = CREW_AGENTS.filter((a) => a.live);
  return (
    <div className={styles.authShell}>
      <div className={styles.authCard}>
        <div className={styles.authAvatars}>
          {showcase.map((a, i) => (
            <img
              key={a.id}
              src={a.avatar}
              alt={a.name}
              className={`${styles.animFloat} ${i === 1 ? styles.animDelay1 : ''} ${i === 2 ? styles.animDelay2 : ''}`}
              style={{ width: i === 1 ? 64 : 48, height: i === 1 ? 64 : 48 }}
            />
          ))}
        </div>
        <h1 className={styles.authTitle}>Busmo Crew</h1>
        <p className={styles.authSub}>
          Your AI teammates for sales, stock and credit. Sign in to connect them to your real books.
        </p>
        {error && <div className={styles.authError}>{error}</div>}
        <button type="button" className={`${styles.authBtn} ${styles.authBtnPrimary}`} onClick={onBusmo}>
          Continue with Busmo
        </button>
        <div className={styles.authDivider}>or</div>
        <button
          type="button"
          className={`${styles.authBtn} ${styles.authBtnGoogle}`}
          onClick={onGoogle}
          disabled={googleLoading}
        >
          {googleLoading ? <span className={`${styles.spinner} ${styles.spinnerSm}`} /> : <GoogleMark />}
          {googleLoading ? 'Connecting…' : 'Continue with Google'}
        </button>
        <p className={styles.authFoot}>
          Already run your business on Busmo?{' '}
          <a href="/owner">Open dashboard</a>
        </p>
      </div>
    </div>
  );
}

export default function CrewApp() {
  const [authPhase, setAuthPhase] = useState<AuthPhase>('checking');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [botNames, setBotNames] = useState<Record<string, string>>({});
  const [identities, setIdentities] = useState<CrewIdentity[]>([]);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [hires, setHires] = useState<CrewHire[]>([]);
  const [hiresAvailable, setHiresAvailable] = useState(false);
  const [showHire, setShowHire] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>('home');
  const [room, setRoom] = useState<string>('mo');
  const [sessionId, setSessionId] = useState<string>('s-home');
  const [brief, setBrief] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [chat, setChat] = useState<Record<string, Msg[]>>({
    's-home': [{ from: 'mo', text: GREETING.mo }],
  });
  const [sessions, setSessions] = useState<Session[]>([
    { id: 's-home', room: 'mo', title: 'Crew HQ', active: true },
  ]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<any[]>([]);
  const awaitingCount = tasks.filter((t: any) => t.status === 'awaiting' || t.status === 'draft').length;
  const [activities, setActivities] = useState<any[]>([]);
  const [upNext, setUpNext] = useState<any[]>([]);
  const [assignDraft, setAssignDraft] = useState('');
  const todayKey = new Date().toISOString().slice(0, 10);
  const [movesDone, setMovesDone] = useState<string[]>([]);
  const [streak, setStreak] = useState(1);
  const assignRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('busmo_crew_moves') || '{}');
      setMovesDone(saved.date === todayKey && Array.isArray(saved.done) ? saved.done : []);
      const s = JSON.parse(localStorage.getItem('busmo_crew_streak') || '{}');
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const count = s.date === todayKey ? s.count || 1 : s.date === yesterday ? (s.count || 0) + 1 : 1;
      localStorage.setItem('busmo_crew_streak', JSON.stringify({ date: todayKey, count }));
      setStreak(count);
    } catch {
      /* storage unavailable */
    }
  }, [todayKey]);

  function markMove(id: string) {
    setMovesDone((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id];
      try {
        localStorage.setItem('busmo_crew_moves', JSON.stringify({ date: todayKey, done: next }));
      } catch {
        /* ignore */
      }
      return next;
    });
  }
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [teammatesOpen, setTeammatesOpen] = useState(true);
  const [sessionsOpen, setSessionsOpen] = useState(true);
  const [userEmail, setUserEmail] = useState('');

  const token = useCallback(async () => {
    const { data } = await getSupabase().auth.getSession();
    const email = data.session?.user?.email || '';
    if (email) setUserEmail(email);
    return data.session?.access_token || '';
  }, []);

  // Theme + custom bot names
  useEffect(() => {
    try {
      const saved = localStorage.getItem('busmo_crew_theme');
      if (saved === 'dark' || saved === 'light') setTheme(saved);
      else if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) setTheme('dark');
    } catch { /* ignore */ }
    try {
      const raw = localStorage.getItem('busmo_crew_names');
      if (raw) setBotNames(JSON.parse(raw) || {});
    } catch { /* ignore */ }
  }, []);

  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('busmo_crew_theme', next); } catch { /* ignore */ }
      return next;
    });
  }

  function hireFor(id: string) {
    return isHireId(id) ? hires.find((h) => hireAgentId(h.id) === id) : undefined;
  }

  function displayName(id: string) {
    const hired = hireFor(id);
    if (hired) return hired.name;
    const saved = identities.find((i) => i.agent_id === (id === 'crew' ? 'mo' : id))?.display_name;
    if (saved) return saved;
    if (id === 'mo' || id === 'crew') return 'Mo';
    return botNames[id] || getAgent(id)?.name || id;
  }

  function defaultAvatar(id: string) {
    if (id === 'mo' || id === 'crew') return '/crew/mo.png';
    return getAgent(id)?.avatar || '/crew/mo.png';
  }

  function avatarFor(id: string) {
    const hired = hireFor(id);
    if (hired) return CHARACTERS.find((c) => c.key === hired.character_key)?.src || '/crew/mo.png';
    return resolveIdentity(id, identities).avatar || defaultAvatar(id);
  }

  function saveBotName(id: string, name: string) {
    const cleaned = name.trim().slice(0, 24);
    setBotNames((prev) => {
      const next = { ...prev };
      if (!cleaned || cleaned === getAgent(id)?.name) delete next[id];
      else next[id] = cleaned;
      try { localStorage.setItem('busmo_crew_names', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    setRenamingId(null);
    setRenameDraft('');
  }

  // Own auth gate for Crew
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!isSupabaseConfigured()) {
          if (!cancelled) setAuthPhase('gate');
          return;
        }
        const { data } = await getSupabase().auth.getSession();
        if (cancelled) return;
        if (data.session?.access_token) {
          setUserEmail(data.session.user?.email || '');
          setAuthPhase('ready');
        } else {
          setAuthPhase('gate');
        }
      } catch {
        if (!cancelled) setAuthPhase('gate');
      }
    })();
    const { data: sub } = getSupabase().auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) {
        setUserEmail(session.user?.email || '');
        setAuthPhase('ready');
      } else {
        setAuthPhase('gate');
      }
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const loadHome = useCallback(async () => {
    if (authPhase !== 'ready') return;
    setError(null);
    setLoading(true);
    try {
      const t = await token();
      if (!t) {
        setAuthPhase('gate');
        setLoading(false);
        return;
      }
      const res = await fetch('/api/crew', { headers: { Authorization: `Bearer ${t}` } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBrief({ error: json.error || 'Could not load your business' });
      } else {
        setBrief(json);
        setTasks(Array.isArray(json.tasks) ? json.tasks : []);
        setActivities(Array.isArray(json.activities) ? json.activities : []);
        void loadThreads(t);
        fetch('/api/crew?view=profile', { headers: { Authorization: `Bearer ${t}` } })
          .then((r) => r.json())
          .then((j) => {
            let skipped = false;
            try {
              skipped = sessionStorage.getItem('busmo_crew_onboarding_skipped') === '1';
            } catch {
              /* ignore */
            }
            if (j?.available && !j?.profile && !skipped) setShowOnboarding(true);
          })
          .catch(() => {
            /* onboarding is optional */
          });
        fetch('/api/crew?view=hires', { headers: { Authorization: `Bearer ${t}` } })
          .then((r) => r.json())
          .then((j) => {
            setHiresAvailable(Boolean(j?.available));
            if (Array.isArray(j?.hires)) setHires(j.hires);
          })
          .catch(() => {
            /* hiring is optional */
          });
        fetch('/api/crew?view=identities', { headers: { Authorization: `Bearer ${t}` } })
          .then((r) => r.json())
          .then((j) => {
            if (Array.isArray(j?.identities)) setIdentities(j.identities);
          })
          .catch(() => {
            /* defaults are fine */
          });
      }
    } catch (e: any) {
      setBrief({ error: e?.message || 'Network error' });
    } finally {
      setLoading(false);
    }
  }, [token, authPhase]);

  useEffect(() => {
    if (authPhase === 'ready') loadHome();
  }, [authPhase, loadHome]);

  async function handleGoogle() {
    setAuthError(null);
    setGoogleLoading(true);
    try {
      if (!isSupabaseConfigured()) throw new Error('Authentication is not configured');
      const redirectTo = getOAuthCallbackUrl('/crew');
      if (typeof window !== 'undefined' && /localhost|127\.0\.0\.1/i.test(redirectTo)) {
        throw new Error(
          'Google sign-in is misconfigured (redirect points to localhost). Set NEXT_PUBLIC_APP_URL to your live domain.'
        );
      }
      const { error: oauthError } = await getSupabase().auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: false,
          queryParams: { prompt: 'select_account', access_type: 'online' },
          scopes: 'openid email profile',
        },
      });
      if (oauthError) throw oauthError;
    } catch (err: any) {
      setAuthError(err?.message || 'Google sign-in failed. Please try again.');
      setGoogleLoading(false);
    }
  }

  function handleBusmo() {
    // Continue with existing Busmo account — go through owner login, then return to crew
    const next = encodeURIComponent('/crew');
    window.location.href = `/login/form?next=${next}`;
  }

  function newChat() {
    const id = `s-${Date.now()}`;
    setSessionId(id);
    setRoom('mo');
    setTab('chat');
    setChat((c) => ({
      ...c,
      [id]: [{ from: 'mo', text: GREETING.mo }],
    }));
    setSessions((prev) => [
      { id, room: 'mo', title: 'New chat', active: true },
      ...prev.map((s) => ({ ...s, active: false })),
    ]);
    setDraft('');
    setSidebarOpen(false);
  }

  useEffect(() => {
    if (tab !== 'home' || authPhase !== 'ready') return;
    let cancelled = false;
    (async () => {
      try {
        const t = await token();
        const res = await fetch('/api/crew?view=routines', { headers: { Authorization: `Bearer ${t}` } });
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && Array.isArray(json.routines)) setUpNext(json.routines);
      } catch {
        /* optional panel */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, authPhase, token]);

  async function loadThreads(existingToken?: string | null) {
    try {
      const t = existingToken || (await token());
      const res = await fetch('/api/crew?view=threads', { headers: { Authorization: `Bearer ${t}` } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(json.threads)) return;
      const remote: Session[] = json.threads.map((th: any) => ({
        id: String(th.client_key || th.id),
        room: String(th.agent_id || 'mo'),
        title: String(th.title || 'Chat'),
        threadId: String(th.id),
        kind: th.kind === 'routine' ? 'routine' : 'chat',
      }));
      setSessions((prev) => {
        const known = new Set(prev.map((p) => p.id));
        const merged = prev.map((p) => {
          const r = remote.find((x) => x.id === p.id);
          return r ? { ...p, threadId: r.threadId, title: r.title, kind: r.kind } : p;
        });
        return [...merged, ...remote.filter((r) => !known.has(r.id))];
      });
    } catch {
      /* threads are an enhancement; chat still works without them */
    }
  }

  async function loadMessages(key: string) {
    try {
      const t = await token();
      const res = await fetch(`/api/crew?view=messages&threadKey=${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(json.messages) || json.messages.length === 0) return;
      const msgs: Msg[] = json.messages.map((m: any) => ({
        from: m.role === 'user' ? 'me' : String(m.agent_id || 'mo'),
        text: String(m.content || ''),
      }));
      setChat((c) => ({ ...c, [key]: msgs }));
    } catch {
      /* keep whatever is on screen */
    }
  }

  function openSession(s: Session) {
    setSessionId(s.id);
    setRoom(s.room);
    setTab('chat');
    setSessions((prev) => prev.map((x) => ({ ...x, active: x.id === s.id })));
    setSidebarOpen(false);
    if (s.threadId || s.kind === 'routine' || !chat[s.id]) void loadMessages(s.id);
  }

  function openThreadKey(key: string, title: string, agentId: string) {
    setSessions((prev) => {
      const exists = prev.some((p) => p.id === key);
      const next = prev.map((p) => ({ ...p, active: p.id === key }));
      return exists ? next : [{ id: key, room: agentId, title, active: true, kind: 'routine' }, ...next];
    });
    setSessionId(key);
    setRoom(agentId);
    setTab('chat');
    setSidebarOpen(false);
    void loadMessages(key);
  }

  async function ask(text: string, whichRoom = room) {
    const q = text.trim();
    if (!q || busy) return;
    const sid = sessionId;
    setChat((c) => ({ ...c, [sid]: [...(c[sid] || []), { from: 'me', text: q }] }));
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sid
          ? {
              ...s,
              title:
                s.title === 'New chat'
                  ? sessionTitle(whichRoom, q)
                  : s.title,
              room: whichRoom,
            }
          : s
      )
    );
    setDraft('');
    setBusy(true);
    try {
      const t = await token();
      const res = await fetch('/api/crew', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${t}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'chat',
          room: whichRoom,
          message: q,
          threadKey: sid,
          title: (() => {
            const current = sessions.find((s) => s.id === sid);
            return !current || current.title === 'New chat'
              ? sessionTitle(whichRoom, q)
              : current.title;
          })(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      const replies: Msg[] = (json.replies || [
        { agent: 'mo', text: json.error || 'I could not check the books just now.' },
      ]).map((r: any) => ({ from: r.agent, text: r.text }));
      setChat((c) => ({ ...c, [sid]: [...(c[sid] || []), ...replies] }));
      await refreshTasks();
    } finally {
      setBusy(false);
    }
  }

  async function setTaskStatus(taskId: string, status: string) {
    const t = await token();
    const res = await fetch('/api/crew', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${t}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'update_task', taskId, status }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.task) {
      setTasks((prev) => prev.map((x) => (x.id === taskId ? json.task : x)));
    } else {
      setError(json.error || 'Could not update task');
    }
  }

  function openAgent(id: string) {
    const sid = `s-${id}-${Date.now()}`;
    setSessionId(sid);
    setRoom(id);
    setChat((c) => ({
      ...c,
      [sid]: [
        {
          from: id,
          text: hireFor(id)
            ? `Hi, I'm ${hireFor(id)!.name}, your ${hireFor(id)!.job_title.toLowerCase()}. What would you like me to start with?`
            : greetingFor(id),
        },
      ],
    }));
    setSessions((prev) => [
      { id: sid, room: id, title: displayName(id), active: true },
      ...prev.map((s) => ({ ...s, active: false })),
    ]);
    setTab('chat');
    setSidebarOpen(false);
  }


  async function runTask(agentId: string, kind: string) {
    setBusy(true);
    setError(null);
    try {
      const tkn = await token();
      const res = await fetch('/api/crew', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tkn}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'run_task', agentId, kind }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Task failed');
      } else {
        await refreshTasks();
        setTab('tasks');
      }
    } finally {
      setBusy(false);
    }
  }

  async function refreshTasks() {
    const tkn = await token();
    const home = await fetch('/api/crew?view=tasks', {
      headers: { Authorization: `Bearer ${tkn}` },
    })
      .then((r) => r.json())
      .catch(() => ({}));
    if (Array.isArray(home.tasks)) setTasks(home.tasks);
  }

  function renderTaskCard(tk: any) {
    const a = getAgent(tk.agent_id);
    const payload = tk.payload && typeof tk.payload === 'object' ? tk.payload : {};
    const findings = payload.findings || {};
    const detail = findings.detail || payload.summary || '';
    const stage =
      tk.status === 'researching'
        ? 'Researching'
        : tk.status === 'awaiting' || tk.status === 'draft'
          ? 'Needs your approval'
          : tk.status === 'approved'
            ? 'Approved'
            : tk.status === 'rejected'
              ? 'Rejected'
              : 'Done';
    return (
      <div key={tk.id} className={styles.taskCard}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6 }}>
          <img src={avatarFor(tk.agent_id)} alt="" style={{ width: 36, height: 36, objectFit: 'contain' }} />
          <div style={{ flex: 1 }}>
            <strong>{tk.title}</strong>
            <div className={styles.meta}>
              {displayName(tk.agent_id)} · {stage}
            </div>
          </div>
        </div>
        {detail && (
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13, margin: '8px 0', fontFamily: 'inherit', color: 'var(--crew-text-2, #334155)' }}>
            {detail}
          </pre>
        )}
        {(tk.status === 'awaiting' || tk.status === 'draft') && (
          <div className={styles.rowActions}>
            <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={() => setTaskStatus(tk.id, 'approved')}>
              Approve
            </button>
            <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => setTaskStatus(tk.id, 'rejected')}>
              Reject
            </button>
          </div>
        )}
      </div>
    );
  }

  function goTab(id: Tab) {
    setTab(id);
    setSidebarOpen(false);
  }

  if (authPhase === 'checking') {
    return (
      <div className={styles.authShell} data-theme={theme} style={{ background: theme === 'dark' ? '#0b0f14' : undefined, color: theme === 'dark' ? '#f1f5f9' : undefined }}>
        <div className={styles.loadingCenter}>
          <div className={styles.authAvatars}>
            {CREW_AGENTS.filter((a) => a.live).map((a, i) => (
              <img
                key={a.id}
                src={a.avatar}
                alt=""
                className={styles.animBob}
                style={{ animationDelay: `${i * 0.15}s`, width: 48, height: 48 }}
              />
            ))}
          </div>
          <span className={styles.spinner} />
          <span>Waking the crew…</span>
        </div>
      </div>
    );
  }

  if (authPhase === 'gate') {
    return (
      <div data-theme={theme} style={{ minHeight: '100dvh', background: theme === 'dark' ? '#0b0f14' : '#f7f8fa' }}>
      <AuthGate
        onBusmo={handleBusmo}
        onGoogle={handleGoogle}
        googleLoading={googleLoading}
        error={authError}
      />
      </div>
    );
  }

  const liveAgents = CREW_AGENTS.filter((a) => a.live);
  const roomAgent = room === 'mo' ? null : getAgent(room);
  const name = brief?.businessName || 'your business';
  const chatTitle = room === 'mo' ? 'Crew' : displayName(room);
  const chatSub =
    room === 'mo' ? 'Manager · routes Tally, Bin, Ledger' : roomAgent?.role || '';

  return (
    <div className={styles.shell} data-theme={theme}>
      <div
        className={`${styles.overlay} ${sidebarOpen ? styles.overlayOpen : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden
      />

      <aside className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.sideHead}>
          <button type="button" className={styles.headIcon} onClick={() => goTab('settings')} title="Settings" aria-label="Settings">
            <Icon name="settings" />
          </button>
          <button
            type="button"
            className={styles.headIcon}
            onClick={() => {
              goTab('tasks');
              loadHome();
            }}
            title="Approvals"
            aria-label={`Approvals${awaitingCount ? `, ${awaitingCount} waiting` : ''}`}
            style={{ position: 'relative' }}
          >
            <Icon name="bell" />
            {awaitingCount > 0 && <span className={styles.headBadge}>{awaitingCount > 9 ? '9+' : awaitingCount}</span>}
          </button>
          <a className={styles.headIcon} href="/owner" title="Profile" aria-label="Profile" style={{ marginLeft: 'auto' }}>
            <span style={{ fontSize: 12, fontWeight: 800 }}>
              {(userEmail || 'P').slice(0, 1).toUpperCase()}
            </span>
          </a>
          <button
            type="button"
            className={`${styles.headIcon} ${styles.closeSide}`}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className={styles.sideScroll}>
          <button
            type="button"
            className={`${styles.navItem} ${tab === 'home' ? styles.navItemAct : ''}`}
            onClick={() => goTab('home')}
            aria-current={tab === 'home' ? 'page' : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="home" />
            </span>
            Home
          </button>
          <button
            type="button"
            className={`${styles.navItem} ${tab === 'chat' && sessionId === 's-home' ? styles.navItemAct : ''}`}
            onClick={() => openSession(sessions.find((x) => x.id === 's-home') || { id: 's-home', room: 'mo', title: 'Crew HQ' })}
            aria-current={tab === 'chat' && sessionId === 's-home' ? 'page' : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="chat" />
            </span>
            Crew HQ
          </button>
          <button
            type="button"
            className={`${styles.navItem} ${tab === 'tasks' ? styles.navItemAct : ''}`}
            onClick={() => goTab('tasks')}
            aria-current={tab === 'tasks' ? 'page' : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="tasks" />
            </span>
            Tasks
            {awaitingCount > 0 && <span className={styles.navCount}>{awaitingCount}</span>}
          </button>
          <button
            type="button"
            className={`${styles.navItem} ${tab === 'routines' ? styles.navItemAct : ''}`}
            onClick={() => goTab('routines')}
            aria-current={tab === 'routines' ? 'page' : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="clock" />
            </span>
            Routines
          </button>
          <button
            type="button"
            className={`${styles.navItem} ${tab === 'memory' ? styles.navItemAct : ''}`}
            onClick={() => goTab('memory')}
            aria-current={tab === 'memory' ? 'page' : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="memory" />
            </span>
            Memory
          </button>
          <button
            type="button"
            className={`${styles.navItem} ${tab === 'activity' ? styles.navItemAct : ''}`}
            onClick={() => goTab('activity')}
            aria-current={tab === 'activity' ? 'page' : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="activity" />
            </span>
            Activity
          </button>
          <button
            type="button"
            className={`${styles.navItem} ${tab === 'settings' ? styles.navItemAct : ''}`}
            onClick={() => goTab('settings')}
            aria-current={tab === 'settings' ? 'page' : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="settings" />
            </span>
            Settings
          </button>

          <div className={styles.section}>
            <button type="button" className={styles.sectionHead} onClick={() => setTeammatesOpen((v) => !v)}>
              <span className={styles.sectionTitle}>Teammates</span>
              <span className={styles.chev}>
                <Icon name={teammatesOpen ? 'chevUp' : 'chevDown'} />
              </span>
            </button>

            {teammatesOpen && (
              <>
                <div className={styles.teammateCard}>
                  <h4>Your AI crew</h4>
                  <p>They work from your real Busmo books, and nothing is sent, ordered or paid without your OK.</p>
                  <button type="button" className={styles.teammateBtn} onClick={newChat}>
                    Start a chat with Mo
                  </button>
                </div>

                {hiresAvailable && (
                  <button type="button" className={styles.hireBtn} onClick={() => setShowHire(true)}>
                    + Hire a crew member
                  </button>
                )}
                {hires.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className={`${styles.agentRow} ${room === hireAgentId(h.id) && tab === 'chat' ? styles.agentRowAct : ''}`}
                    onClick={() => openAgent(hireAgentId(h.id))}
                    title={`Chat with ${h.name}`}
                  >
                    <img src={avatarFor(hireAgentId(h.id))} alt="" />
                    <div>
                      <strong>{h.name}</strong>
                      <span>{h.job_title}</span>
                    </div>
                    <span className={styles.liveDot} title="Hired" />
                  </button>
                ))}

                {CREW_AGENTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`${styles.agentRow} ${room === a.id && tab === 'chat' ? styles.agentRowAct : ''} ${a.live ? '' : styles.agentRowSoon}`}
                    onClick={() => a.live && openAgent(a.id)}
                    disabled={!a.live}
                    title={a.live ? `Chat with ${displayName(a.id)}` : `${a.name} is joining the crew soon`}
                  >
                    <img src={a.live ? avatarFor(a.id) : a.avatar} alt="" />
                    <div>
                      <strong>{displayName(a.id)}</strong>
                      <span>{a.role}</span>
                    </div>
                    {a.live ? <span className={styles.liveDot} title="On duty" /> : <span className={styles.soonTag}>Soon</span>}
                  </button>
                ))}
              </>
            )}
          </div>

          <div className={styles.section}>
            <button type="button" className={styles.sectionHead} onClick={() => setSessionsOpen((v) => !v)}>
              <span className={styles.sectionTitle}>Chats</span>
              <span className={styles.chev}>
                <Icon name={sessionsOpen ? 'chevUp' : 'chevDown'} />
              </span>
            </button>
            {sessionsOpen &&
              sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`${styles.sessionRow} ${s.active && tab === 'chat' ? styles.sessionRowAct : ''}`}
                  onClick={() => openSession(s)}
                >
                  <span className={`${styles.sessionDot} ${s.active ? '' : styles.sessionDotIdle}`} />
                  {s.title}
                </button>
              ))}
          </div>
        </div>

        <div className={styles.sideFoot}>
          <button type="button" className={styles.newBtn} onClick={newChat} style={{ flex: 1 }}>
            <Icon name="compose" /> New chat
          </button>
        </div>
      </aside>

      <div className={styles.stage}>
        <div className={styles.mobileBar}>
          <button
            type="button"
            className={styles.menuBtn}
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
          >
            <Icon name="menu" />
          </button>
          <strong style={{ flex: 1, fontSize: 15 }}>{tab === 'chat' ? chatTitle : 'Busmo Crew'}</strong>
          <button type="button" className={styles.menuBtn} onClick={newChat} aria-label="New chat" title="New chat">
            <Icon name="compose" />
          </button>
        </div>

        <main className={`${styles.main} ${styles.mainNav} ${tab === 'home' ? styles.mainWide : ''}`}>
          {error && <div className={styles.error}>{error}</div>}

          {loading ? (
            <div className={styles.loadingCenter}>
              <div className={styles.authAvatars}>
                {liveAgents.map((a, i) => (
                  <img
                    key={a.id}
                    src={a.avatar}
                    alt=""
                    className={styles.animFloat}
                    style={{ animationDelay: `${i * 0.12}s`, width: 44, height: 44 }}
                  />
                ))}
              </div>
              <span className={styles.spinner} />
              <span>Loading your books…</span>
              <div style={{ width: '100%', maxWidth: 360, marginTop: 8 }}>
                <div className={`${styles.skeleton} ${styles.skelCard}`} />
                <div className={`${styles.skeleton} ${styles.skelLine}`} style={{ width: '80%' }} />
                <div className={`${styles.skeleton} ${styles.skelLine}`} style={{ width: '60%' }} />
              </div>
            </div>
          ) : brief?.error ? (
            <div className={styles.error}>{brief.error}</div>
          ) : null}

          {tab === 'home' && !loading && !brief?.error && (() => {
            const signals: any[] = brief?.signals || [];
            const isAlert = (st: string) => ['alert', 'bad', 'critical', 'danger'].includes(st);
            const isWarn = (st: string) => ['warning', 'warn', 'watch'].includes(st);
            const alerts = signals.filter((x) => isAlert(x.status)).length;
            const warns = signals.filter((x) => isWarn(x.status)).length;
            const health = Math.max(35, 100 - alerts * 18 - warns * 8);
            const healthLabel = health >= 85 ? 'Looking strong' : health >= 65 ? 'A few things to fix' : 'Needs attention';
            const todayText: string = brief?.sales?.data?.text?.today || '';
            const revMatch = /Today:\s*([^,]+?)\s+revenue/i.exec(todayText);
            const salesMatch = /(\d+)\s+sales/i.exec(todayText);
            const profitMatch = /,\s*([^,]+?)\s+profit/i.exec(todayText);
            const waiting = tasks.filter((t) => t.status === 'awaiting' || t.status === 'draft');
            const next = upNext
              .filter((r) => r.enabled && r.next_run_at)
              .sort((x, y) => String(x.next_run_at).localeCompare(String(y.next_run_at)))[0];
            const fill = [
              { id: 'm-week', agent: 'tally', title: 'See how the week is going', detail: 'Tally compares this week with last week.', prompt: 'How is this week going compared to last week?' },
              { id: 'm-stock', agent: 'bin', title: 'Make sure nothing runs out', detail: 'Bin checks your shelves for low stock.', prompt: 'What is running low and what should I restock?' },
              { id: 'm-debt', agent: 'ledger', title: 'Bring some money home', detail: 'Ledger picks who to follow up with today.', prompt: 'Who owes me money and who should I follow up with today?' },
            ];
            const moves: Array<{ id: string; agent: string; title: string; detail: string; prompt: string; urgent?: boolean }> = [];
            for (const sg of signals) {
              if (moves.length >= 3) break;
              if (!isAlert(sg.status) && !isWarn(sg.status)) continue;
              moves.push({ id: `sig-${sg.agent}-${sg.title}`, agent: sg.agent, title: sg.title, detail: sg.detail, prompt: `${sg.title}: ${sg.detail}. What should I do about it?`, urgent: true });
            }
            for (const f of fill) if (moves.length < 3 && !moves.some((m) => m.agent === f.agent)) moves.push(f);
            for (const f of fill) if (moves.length < 3 && !moves.some((m) => m.id === f.id)) moves.push(f);
            const doneCount = moves.filter((m) => movesDone.includes(m.id)).length;
            const goHQ = (q: string) => {
              openSession(sessions.find((x) => x.id === 's-home') || { id: 's-home', room: 'mo', title: 'Crew HQ' });
              void ask(q, 'mo');
            };
            const crew = [
              { id: 'mo', name: 'Mo', role: 'Manager', avatar: avatarFor('mo'), color: '#0f766e' },
              ...liveAgents.filter((x) => x.id !== 'mo'),
              ...hires.map((h) => ({ id: hireAgentId(h.id), name: h.name, role: h.job_title, avatar: avatarFor(hireAgentId(h.id)), color: '#7c3aed' })),
            ];
            const hour = new Date().getHours();
            return (
              <div className={styles.pulse}>
                <section className={styles.pHero}>
                  <div className={styles.pHeroTop}>
                    <div>
                      <p className={styles.pEyebrow}>
                        {hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'} · {new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
                      </p>
                      <h1 className={styles.pBusiness}>{name}</h1>
                    </div>
                    <span className={styles.pStreak} title="Days in a row you checked in with your crew">
                      <span className={styles.pFlame} aria-hidden />
                      {streak}-day streak
                    </span>
                  </div>
                  <div className={styles.pHeroBody}>
                    <div className={styles.pMetric}>
                      <span className={styles.pMetricLabel}>Today's sales</span>
                      <strong className={styles.pMetricValue}>{revMatch ? revMatch[1] : '—'}</strong>
                      <span className={styles.pMetricSub}>
                        {revMatch
                          ? `${salesMatch ? `${salesMatch[1]} sales` : ''}${profitMatch ? ` · ${profitMatch[1]} profit` : ''}`
                          : 'No sales recorded yet today'}
                      </span>
                    </div>
                    <div className={styles.pRing} aria-label={`Business health ${health} out of 100`}>
                      <svg viewBox="0 0 42 42">
                        <circle cx="21" cy="21" r="17" className={styles.pRingTrack} />
                        <circle cx="21" cy="21" r="17" className={styles.pRingFill} strokeDasharray={`${(health / 100) * 106.8} 106.8`} />
                      </svg>
                      <div className={styles.pRingText}>
                        <strong>{health}</strong>
                        <small>health</small>
                      </div>
                    </div>
                  </div>
                  <p className={styles.pHealthLine}>
                    {healthLabel}
                    {next ? ` · Next up: ${next.name} at ${new Date(next.next_run_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}
                  </p>
                  <form
                    className={styles.pAsk}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const q = assignDraft.trim();
                      if (!q || busy) return;
                      setAssignDraft('');
                      goHQ(q);
                    }}
                  >
                    <input
                      ref={assignRef}
                      value={assignDraft}
                      onChange={(e) => setAssignDraft(e.target.value)}
                      placeholder="Give your crew a job..."
                      aria-label="Assign a job to the crew"
                    />
                    <button type="submit" disabled={!assignDraft.trim() || busy}>
                      Assign
                    </button>
                  </form>
                </section>

                <section className={styles.pStories} aria-label="Your crew">
                  {crew.map((ag: any) => {
                    const pending = tasks.filter((t) => t.agent_id === ag.id && (t.status === 'awaiting' || t.status === 'draft')).length;
                    return (
                      <button key={ag.id} type="button" className={styles.pStory} style={{ ['--agent' as any]: ag.color || '#0f766e' }} onClick={() => openAgent(ag.id)}>
                        <span className={styles.pStoryRing}>
                          <img src={avatarFor(ag.id)} alt="" />
                          {pending > 0 && <span className={styles.pStoryDot}>{pending}</span>}
                        </span>
                        <span className={styles.pStoryName}>{ag.id === 'mo' ? 'Mo' : displayName(ag.id)}</span>
                        <span className={styles.pStoryRole}>{ag.role}</span>
                      </button>
                    );
                  })}
                </section>

                <section className={styles.pCard}>
                  <div className={styles.pCardHead}>
                    <div>
                      <strong>Today's 3 moves</strong>
                      <small>{doneCount === moves.length ? 'All done. Your crew is proud of you.' : `${doneCount} of ${moves.length} done`}</small>
                    </div>
                    <span className={styles.pProgress}>
                      <span style={{ width: `${(doneCount / Math.max(1, moves.length)) * 100}%` }} />
                    </span>
                  </div>
                  {moves.map((m) => {
                    const done = movesDone.includes(m.id);
                    const ag = m.agent === 'mo' ? null : getAgent(m.agent);
                    return (
                      <div key={m.id} className={`${styles.pMove} ${done ? styles.pMoveDone : ''}`}>
                        <button type="button" className={styles.pCheck} onClick={() => markMove(m.id)} aria-label={done ? 'Done' : 'Mark as done'}>
                          {done && (
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M5 12l5 5L20 7" />
                            </svg>
                          )}
                        </button>
                        <div className={styles.pMoveText}>
                          <strong>{m.title}</strong>
                          <small>
                            {ag ? displayName(ag.id) : 'Mo'} · {m.detail}
                          </small>
                        </div>
                        {!done && (
                          <button
                            type="button"
                            className={`${styles.pGo} ${m.urgent ? styles.pGoUrgent : ''}`}
                            disabled={busy}
                            onClick={() => {
                              markMove(m.id);
                              goHQ(m.prompt);
                            }}
                          >
                            Do it
                          </button>
                        )}
                      </div>
                    );
                  })}
                </section>

                {waiting.length > 0 && (
                  <section className={styles.pCard}>
                    <div className={styles.pCardHead}>
                      <div>
                        <strong>Waiting for your OK</strong>
                        <small>Nothing is sent, ordered or paid until you approve.</small>
                      </div>
                      <button type="button" className={styles.pLink} onClick={() => goTab('tasks')}>
                        All
                      </button>
                    </div>
                    {waiting.slice(0, 3).map((tk) => renderTaskCard(tk))}
                  </section>
                )}

                <section className={styles.pCard}>
                  <div className={styles.pCardHead}>
                    <div>
                      <strong>Crew feed</strong>
                      <small>What your team has been up to</small>
                    </div>
                    <button type="button" className={styles.pLink} onClick={() => goTab('activity')}>
                      See all
                    </button>
                  </div>
                  {activities.length === 0 ? (
                    <p className={styles.pEmpty}>Quiet so far. Tap "Do it" on a move above to get the crew working.</p>
                  ) : (
                    <ol className={styles.pFeed}>
                      {activities.slice(0, 5).map((ac) => (
                        <li key={ac.id}>
                          <img src={avatarFor(ac.agent_id || 'mo')} alt="" />
                          <div>
                            <strong>{ac.summary}</strong>
                            <small>
                              {ac.agent_id === 'mo' ? 'Mo' : getAgent(ac.agent_id)?.name || 'Crew'}
                              {ac.created_at ? ` · ${new Date(ac.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            );
          })()}

          {tab === 'settings' && (
            <>
              <div className={styles.hero} style={{ paddingTop: 8 }}>
                <h1 className={styles.heroTitle} style={{ fontSize: 20 }}>
                  Settings
                </h1>
                <p className={styles.heroSub}>Your account, appearance and teammate names.</p>
              </div>

              <div className={styles.sectionLabel}>Account</div>
              <div className={styles.taskCard} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <strong>{name}</strong>
                  <div className={styles.meta} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {userEmail || 'Signed in'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`${styles.btnSm} ${styles.btnGhost}`}
                  onClick={async () => {
                    try {
                      await getSupabase().auth.signOut();
                    } catch {
                      /* leave anyway */
                    }
                    window.location.href = '/crew';
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <Icon name="logout" /> Sign out
                </button>
              </div>

              <div className={styles.sectionLabel}>Appearance</div>
              <div className={styles.taskCard} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <strong>Dark mode</strong>
                  <div className={styles.meta}>{theme === 'dark' ? 'On' : 'Off'}</div>
                </div>
                <button type="button" className={styles.themeBtn} onClick={toggleTheme} aria-label="Toggle theme">
                  <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
                </button>
              </div>

              <div className={styles.sectionLabel}>Setup</div>
              <div className={styles.taskCard} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <strong>Crew setup</strong>
                  <div className={styles.meta}>Change what your crew helps with and who you want on it.</div>
                </div>
                <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => setShowOnboarding(true)}>
                  Redo setup
                </button>
              </div>

              {hiresAvailable && (
                <>
                  <div className={styles.sectionLabel}>Hired crew</div>
                  {hires.length === 0 && <p className={styles.meta}>No hires yet. Use "Hire a crew member" in the sidebar.</p>}
                  {hires.map((h) => (
                    <div key={h.id} className={styles.taskCard} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <img src={avatarFor(hireAgentId(h.id))} alt="" style={{ width: 36, height: 36, objectFit: 'contain' }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong>{h.name}</strong>
                        <div className={styles.meta}>{h.job_title}</div>
                      </div>
                      <button
                        type="button"
                        className={`${styles.btnSm} ${styles.btnGhost}`}
                        onClick={async () => {
                          if (!window.confirm(`Let ${h.name} go? Their scheduled routines will be removed. Chat history stays.`)) return;
                          const t = await token();
                          const res = await fetch('/api/crew', {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'hire_delete', id: h.id }),
                          });
                          if (res.ok) setHires((prev) => prev.filter((x) => x.id !== h.id));
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </>
              )}

              <div className={styles.sectionLabel}>Your crew</div>
              <p className={styles.meta} style={{ margin: '0 0 8px' }}>
                Give each teammate a name, a look and a personality. Their job and the approval rules stay the same.
              </p>
              <IdentityEditor
                agents={[{ id: 'mo', role: 'Crew manager' }, ...CREW_AGENTS.filter((x) => x.live && x.id !== 'mo').map((x) => ({ id: x.id, role: x.role }))]}
                identities={identities}
                getToken={token}
                defaultAvatar={defaultAvatar}
                onChange={setIdentities}
              />
              {CREW_AGENTS.some((x) => !x.live) && (
                <p className={styles.meta} style={{ marginTop: 4 }}>
                  Joining soon: {CREW_AGENTS.filter((x) => !x.live).map((x) => x.name).join(', ')}.
                </p>
              )}
            </>
          )}

          {tab === 'chat' && (
            <>
              <div className={styles.chatHeader}>
                <img src={avatarFor(room)} alt="" className={styles.animPulse} />
                <div>
                  <strong>{chatTitle}</strong>
                  <span>{chatSub}</span>
                </div>
              </div>

              <div className={styles.chatWrap}>
                {(chat[sessionId] || []).map((m, i) => {
                  const mine = m.from === 'me';
                  const ag = getAgent(m.from);
                  return (
                    <div key={i} className={`${styles.msgRow} ${mine ? styles.msgRowMe : ''}`}>
                      {!mine && (
                        <img className={styles.msgAvatar} src={avatarFor(m.from)} alt="" />
                      )}
                      <div className={`${styles.msgBubble} ${mine ? styles.msgBubbleMe : ''}`}>
                        {!mine && (
                          <span className={styles.agentTag}>
                            {m.from === 'mo' ? 'Mo' : displayName(m.from)}
                          </span>
                        )}
                        {m.text}
                      </div>
                    </div>
                  );
                })}
                {busy && (
                  <div className={styles.msgRow}>
                    <img
                      className={`${styles.msgAvatar} ${styles.animBob}`}
                      src={avatarFor(room)}
                      alt=""
                    />
                    <div className={styles.msgBubble}>
                      <TypingDots />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'tasks' && (
            <>
              <div className={styles.hero} style={{ paddingTop: 8 }}>
                <h1 className={styles.heroTitle} style={{ fontSize: 20 }}>
                  Tasks
                </h1>
                <p className={styles.heroSub}>
                  Research runs on your real books. Anything that sends messages or changes stock waits for your approval.
                </p>
              </div>

              <div className={styles.sectionLabel}>Start a task</div>
              <div className={styles.chips} style={{ justifyContent: 'flex-start', marginBottom: 8 }}>
                <button type="button" className={styles.chip} disabled={busy} onClick={() => runTask('bin', 'stock_check')}>
                  Stock check
                </button>
                <button type="button" className={styles.chip} disabled={busy} onClick={() => runTask('bin', 'restock_research')}>
                  Restock research
                </button>
                <button type="button" className={styles.chip} disabled={busy} onClick={() => runTask('ledger', 'credit_check')}>
                  Who owes me
                </button>
                <button type="button" className={styles.chip} disabled={busy} onClick={() => runTask('ledger', 'debt_followups')}>
                  Draft follow-ups
                </button>
                <button type="button" className={styles.chip} disabled={busy} onClick={() => runTask('tally', 'sales_review')}>
                  Sales review
                </button>
              </div>
              {busy && (
                <div className={styles.loadingCenter} style={{ padding: 16 }}>
                  <span className={styles.spinner} />
                  <span>Researching your books…</span>
                </div>
              )}

              <div className={styles.sectionLabel}>Open</div>
              {tasks.filter((x) => x.status === 'researching' || x.status === 'awaiting' || x.status === 'draft').length === 0 && !busy ? (
                <p className={styles.empty}>
                  No open tasks. Ask in chat (e.g. “prepare a restock list”) or use a button above.
                </p>
              ) : (
                tasks
                  .filter((x) => x.status === 'researching' || x.status === 'awaiting' || x.status === 'draft')
                  .map((tk) => renderTaskCard(tk))
              )}

              <div className={styles.sectionLabel}>Done</div>
              {tasks.filter((x) => x.status === 'done' || x.status === 'approved' || x.status === 'rejected').length === 0 ? (
                <p className={styles.empty}>Nothing completed yet.</p>
              ) : (
                tasks
                  .filter((x) => x.status === 'done' || x.status === 'approved' || x.status === 'rejected')
                  .map((tk) => renderTaskCard(tk))
              )}
            </>
          )}

          {tab === 'routines' && <RoutinesPanel getToken={token} onOpenThread={openThreadKey} />}

          {tab === 'memory' && <MemoryPanel getToken={token} />}

          {tab === 'activity' && (
            <>
              <div className={styles.hero} style={{ paddingTop: 8 }}>
                <h1 className={styles.heroTitle} style={{ fontSize: 20 }}>
                  Activity
                </h1>
                <p className={styles.heroSub}>What the crew has been doing — nothing silent.</p>
              </div>
              {activities.length === 0 ? (
                <p className={styles.empty}>No activity logged yet.</p>
              ) : (
                activities.map((a) => (
                  <div key={a.id} className={styles.actCard}>
                    <strong>{a.summary}</strong>
                    <div className={styles.meta}>
                      {getAgent(a.agent_id)?.name || a.agent_id || 'Crew'} · {a.type} ·{' '}
                      {a.created_at ? new Date(a.created_at).toLocaleString() : ''}
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </main>

        {showHire && (
          <HireWizard
            getToken={token}
            onClose={() => setShowHire(false)}
            onHired={(hire) => {
              setHires((prev) => [...prev, hire]);
              setShowHire(false);
              const id = hireAgentId(hire.id);
              const sid = `s-${id}-${Date.now()}`;
              setSessionId(sid);
              setRoom(id);
              setChat((c) => ({
                ...c,
                [sid]: [{ from: id, text: `Hi, I'm ${hire.name}, your new ${hire.job_title.toLowerCase()}. Tell me anything I should know, or ask me to start now.` }],
              }));
              setSessions((prev) => [{ id: sid, room: id, title: hire.name, active: true }, ...prev.map((s) => ({ ...s, active: false }))]);
              setTab('chat');
            }}
          />
        )}
        {showOnboarding && (
          <Onboarding
            getToken={token}
            avatarFor={avatarFor}
            nameFor={(id) => displayName(id)}
            roleFor={(id) => (id === 'mo' ? 'Crew lead' : getAgent(id)?.role || '')}
            onIdentitySaved={(identity) => {
              if (identity) setIdentities((prev) => [...prev.filter((i) => i.agent_id !== identity.agent_id), identity]);
            }}
            onSkip={() => {
              try {
                sessionStorage.setItem('busmo_crew_onboarding_skipped', '1');
              } catch {
                /* ignore */
              }
              setShowOnboarding(false);
            }}
            onDone={(_profile, firstJob) => {
              setShowOnboarding(false);
              if (firstJob) {
                openSession(sessions.find((x) => x.id === 's-home') || { id: 's-home', room: 'mo', title: 'Crew HQ' });
                void ask(firstJob, 'mo');
              }
            }}
          />
        )}
        <BottomNav
          tab={tab}
          onTab={(t) => {
            if (t === 'chat') {
              openSession(sessions.find((x) => x.id === sessionId) || sessions.find((x) => x.id === 's-home') || { id: 's-home', room: 'mo', title: 'Crew HQ' });
            } else {
              goTab(t);
            }
          }}
          onAssign={() => {
            if (tab === 'home') {
              assignRef.current?.focus();
            } else {
              openSession(sessions.find((x) => x.id === 's-home') || { id: 's-home', room: 'mo', title: 'Crew HQ' });
            }
          }}
          waiting={tasks.filter((t) => t.status === 'awaiting' || t.status === 'draft').length}
        />
        {tab === 'chat' && (
          <div className={`${styles.composer} ${styles.composerNav}`}>
            <form
              className={styles.composerInner}
              onSubmit={(e) => {
                e.preventDefault();
                if (tab !== 'chat') {
                  newChat();
                  setTimeout(() => ask(draft, 'mo'), 0);
                  return;
                }
                ask(draft, room);
              }}
            >
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  roomAgent ? `Message ${displayName(room)}…` : 'Ask the crew about sales, stock, credit…'
                }
                disabled={busy}
                aria-label="Message"
              />
              {VOICE_ENABLED && (
                <VoiceControl
                  messages={chat[sessionId] || []}
                  busy={busy}
                  onSend={(q) => ask(q, room)}
                  nameFor={(id) => (id === 'mo' ? 'Mo' : displayName(id))}
                />
              )}
              <button
                className={styles.sendBtn}
                type="submit"
                disabled={busy || !draft.trim()}
                aria-label="Send"
              >
                {busy ? <span className={`${styles.spinner} ${styles.spinnerSm}`} style={{ borderTopColor: '#fff', borderColor: 'rgba(255,255,255,0.3)' }} /> : <Icon name="arrow" />}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
