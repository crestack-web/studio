'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { getOAuthCallbackUrl } from '@/lib/site-url';
import { CREW_AGENTS, getAgent, CREW_VOICES } from '@/lib/crew/agents';
import styles from './Crew.module.css';
import RoutinesPanel from './RoutinesPanel';
import MemoryPanel from './MemoryPanel';
import BottomNav from './BottomNav';
import CrewThinking from './CrewThinking';
import IdentityEditor from './IdentityEditor';
import Onboarding from './Onboarding';
import HireWizard from './HireWizard';
import AppsPanel from './AppsPanel';
import CrewDirectory from './CrewDirectory';
import InstallCrew from './InstallCrew';
import ConnectorsPanel from './ConnectorsPanel';
import RichText from './RichText';
import MsgActions from './MsgActions';
import { followUps } from '@/lib/crew/followups';
import DocumentPanel from './DocumentPanel';
import DocumentsList from './DocumentsList';
import { isHireId, hireAgentId, type CrewHire } from '@/lib/crew/hires-shared';
import { CHARACTERS } from '@/lib/crew/identity-shared';
import { resolveIdentity, type CrewIdentity } from '@/lib/crew/identity-shared';
import TalkMode, { VOICE_ENABLED, primeTalkAudio, TalkGlyph } from './TalkMode';
import ApprovalModal from './ApprovalModal';

type Tab = 'home' | 'chat' | 'tasks' | 'routines' | 'memory' | 'apps' | 'crew' | 'connectors' | 'docs' | 'activity' | 'settings';
type Msg = { from: string; text: string; fresh?: boolean; at?: number; files?: string[]; images?: string[] };
type Attachment = { name: string; text: string; image?: string; size?: number };

/** Shrink a photo on the device before sending (max 1600px JPEG). */
async function shrinkPhoto(file: File, max = 1600): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
type Session = { id: string; room: string; title: string; active?: boolean; threadId?: string; kind?: 'chat' | 'routine' };
type AuthPhase = 'checking' | 'gate' | 'ready';

function Icon({ name }: { name: string }) {
  const common = {
    width: 16,
    height: 16,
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
    case 'code':
      return (
        <svg {...common}>
          <path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13.5 6l-3 12" />
        </svg>
      );
    case 'doc':
      return (
        <svg {...common}>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5M8.5 13h7M8.5 16.5h5" />
        </svg>
      );
    case 'plug':
      return (
        <svg {...common}>
          <path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0V7zM12 17v5" />
        </svg>
      );
    case 'users':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" />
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
          <path d="M4 8h16M4 16h10" />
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


/** Swipeable row of crew characters on the sign-in screen (touch swipe, mouse drag, keyboard). */
function AuthCrewStrip({ agents }: { agents: Array<{ id: string; name: string; avatar: string }> }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const end = () => {
    drag.current = null;
    if (ref.current) delete ref.current.dataset.drag;
  };
  return (
    <div
      ref={ref}
      className={styles.authAvatars}
      role="list"
      aria-label="Meet the crew"
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse' || !ref.current) return;
        drag.current = { x: e.clientX, left: ref.current.scrollLeft };
        ref.current.dataset.drag = '1';
        ref.current.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current || !ref.current) return;
        ref.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {agents.map((a, i) => (
        <div key={a.id} role="listitem" className={styles.authCrewItem}>
          <img src={a.avatar} alt="" draggable={false} className={`${styles.animFloat} ${i % 3 === 1 ? styles.animDelay1 : ''} ${i % 3 === 2 ? styles.animDelay2 : ''}`} />
          <span>{a.name}</span>
        </div>
      ))}
    </div>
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
        <AuthCrewStrip agents={showcase} />
        {showcase.length > 5 && <p className={styles.authSwipeHint}>Swipe to meet the crew</p>}
        <h1 className={styles.authTitle}>Busmo Crew</h1>
        <p className={styles.authSub}>
          AI teammates that help with your business and your day. Sign in to meet your crew.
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
  const [taskFilter, setTaskFilter] = useState<'needs' | 'active' | 'done'>('needs');
  const [talkOpen, setTalkOpen] = useState(false);
  const [openDocId, setOpenDocId] = useState<string | null>(null);
  const [docsVersion, setDocsVersion] = useState(0);
  const [team, setTeam] = useState<string[] | null>(null);
  const [hires, setHires] = useState<CrewHire[]>([]);
  const [hiresAvailable, setHiresAvailable] = useState(false);
  const [showHire, setShowHire] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>('home');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    const valid: Tab[] = ['home', 'chat', 'tasks', 'routines', 'memory', 'apps', 'crew', 'connectors', 'docs', 'activity', 'settings'];
    if (t && (valid as string[]).includes(t)) setTab(t as Tab);
  }, []);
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
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const photoRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [attachMenu, setAttachMenu] = useState(false);

  async function addFiles(list: FileList | null) {
    setAttachError(null);
    if (!list) return;
    const next: Attachment[] = [];
    for (const f of Array.from(list).slice(0, 3)) {
      if (f.type.startsWith('image/')) {
        if (f.size > 20_000_000) {
          setAttachError(`${f.name} is too big.`);
          continue;
        }
        try {
          next.push({ name: f.name || `photo-${Date.now()}.jpg`, text: '', image: await shrinkPhoto(f), size: f.size });
        } catch {
          setAttachError(`Couldn't read ${f.name || 'that photo'}. Try a JPG or PNG.`);
        }
        continue;
      }
      const okType = /\.(txt|csv|md|json|tsv)$/i.test(f.name) || f.type.startsWith('text/') || f.type === 'application/json';
      if (!okType) {
        setAttachError('You can attach photos, text and spreadsheet (CSV) files.');
        continue;
      }
      if (f.size > 200_000) {
        setAttachError(`${f.name} is too big. Keep files under 200 KB.`);
        continue;
      }
      next.push({ name: f.name, text: await f.text(), size: f.size });
    }
    setAttachments((prev) => [...prev, ...next].slice(0, 3));
    for (const r of [fileRef, photoRef, cameraRef]) if (r.current) r.current.value = '';
  }
  const assignRef = useRef<HTMLInputElement | null>(null);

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

  async function teamAction(action: 'team_hire' | 'team_release', ids: string[]) {
    const t = await token();
    const res = await fetch('/api/crew', {
      method: 'POST',
      headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(action === 'team_hire' ? { action, agentIds: ids } : { action, agentId: ids[0] }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(j.agentIds)) setTeam(j.agentIds);
    else if (!res.ok) window.alert(j.error || 'Could not update your crew.');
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
        fetch('/api/crew?view=team', { headers: { Authorization: `Bearer ${t}` } })
          .then((r) => r.json())
          .then((j) => {
            if (Array.isArray(j?.agentIds)) setTeam(j.agentIds);
          })
          .catch(() => {
            /* team is optional */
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

  // Document cards in chat/Talk open the document panel.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent).detail?.id;
      if (id) setOpenDocId(String(id));
    };
    window.addEventListener('crew:open-doc', onOpen);
    return () => window.removeEventListener('crew:open-doc', onOpen);
  }, []);

  // Keep the newest message in view: jump when a chat opens, glide when you send
  // or while the crew is thinking, and show the start of long replies.
  const mainRef = useRef<HTMLElement | null>(null);
  const scrolledSessionRef = useRef<string | null>(null);
  const chatLen = (chat[sessionId] || []).length;
  useEffect(() => {
    if (tab !== 'chat') return;
    const main = mainRef.current;
    if (!main) return;
    const jump = scrolledSessionRef.current !== sessionId;
    scrolledSessionRef.current = sessionId;
    const raf = requestAnimationFrame(() => {
      const rows = main.querySelectorAll<HTMLElement>('[data-msg]');
      const last = rows[rows.length - 1];
      let top = main.scrollHeight;
      if (!jump && !busy && last && last.dataset.msg === 'crew' && last.offsetHeight > main.clientHeight * 0.6) {
        top = main.scrollTop + last.getBoundingClientRect().top - main.getBoundingClientRect().top - 64;
      }
      main.scrollTo({ top, behavior: jump ? 'auto' : 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [tab, sessionId, chatLen, busy]);

  // Stop iOS from rubber-banding the whole page (the header used to drift apart).
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = [html.style.overscrollBehavior, body.style.overscrollBehavior];
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';
    return () => {
      html.style.overscrollBehavior = prev[0];
      body.style.overscrollBehavior = prev[1];
    };
  }, []);

  async function ask(text: string, whichRoom = room, files: Attachment[] = [], opts: { voice?: boolean; signal?: AbortSignal } = {}): Promise<Msg[]> {
    const imgs = files.filter((f) => f.image).map((f) => f.image as string);
    const texts = files.filter((f) => !f.image);
    const q = text.trim() || (imgs.length ? 'Take a look at this photo.' : texts.length ? 'Take a look at the attached file.' : '');
    if (!q || busy) return [];
    const sid = sessionId;
    const fileBlock = texts
      .map((f) => `\n\n[Attached file: ${f.name}]\n${f.text.slice(0, Math.floor(12000 / Math.max(1, texts.length)))}`)
      .join('');
    setChat((c) => ({
      ...c,
      [sid]: [...(c[sid] || []), { from: 'me', text: q, at: Date.now(), files: texts.map((f) => f.name), images: imgs }],
    }));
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
        signal: opts.signal,
        body: JSON.stringify({
          action: 'chat',
          room: whichRoom,
          message: q + fileBlock,
          threadKey: sid,
          voice: opts.voice === true,
          images: imgs,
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
      setChat((c) => ({ ...c, [sid]: [...(c[sid] || []), ...replies.map((r) => ({ ...r, fresh: true, at: Date.now() }))] }));
      await refreshTasks().catch(() => undefined);
      return replies;
    } catch (e: any) {
      if (opts.signal?.aborted || e?.name === 'AbortError') {
        // Talk: the owner kept speaking, so drop this half-finished turn.
        setChat((c) => {
          const list = c[sid] || [];
          const i = list.map((m) => m.from).lastIndexOf('me');
          return i >= 0 ? { ...c, [sid]: list.filter((_, k) => k !== i) } : c;
        });
        return [];
      }
      throw e;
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

  // New approvals (from routines or other devices) show up without a reload.
  useEffect(() => {
    if (authPhase !== 'ready') return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshTasks().catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(id);
  }, [authPhase]); // eslint-disable-line react-hooks/exhaustive-deps

  async function refreshTasks() {
    const tkn = await token();
    const home = await fetch('/api/crew?view=tasks', {
      headers: { Authorization: `Bearer ${tkn}` },
    })
      .then((r) => r.json())
      .catch(() => ({}));
    if (Array.isArray(home.tasks)) setTasks(home.tasks);
  }

  function timeAgo(iso?: string) {
    if (!iso) return '';
    const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const h = Math.round(mins / 60);
    if (h < 24) return `${h}h ago`;
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  function renderTaskCard(tk: any) {
    const payload = tk.payload && typeof tk.payload === 'object' ? tk.payload : {};
    const findings = payload.findings || {};
    const detail = String(findings.detail || payload.summary || '');
    const waiting = tk.status === 'awaiting' || tk.status === 'draft';
    const status =
      tk.status === 'researching'
        ? { label: 'Working', tone: styles.tkWorking }
        : waiting
          ? { label: 'Needs you', tone: styles.tkNeeds }
          : tk.status === 'approved'
            ? { label: 'Approved', tone: styles.tkDone }
            : tk.status === 'rejected'
              ? { label: 'Rejected', tone: styles.tkMuted }
              : { label: 'Done', tone: styles.tkDone };
    return (
      <div key={tk.id} className={`${styles.tkRow} ${waiting ? styles.tkRowNeeds : ''}`}>
        <img src={avatarFor(tk.agent_id)} alt="" className={styles.tAvatar} />
        <div className={styles.tBody}>
          <div className={styles.tkHead}>
            <strong>{tk.title}</strong>
            <span className={`${styles.tkPill} ${status.tone}`}>{status.label}</span>
          </div>
          <div className={styles.tkMeta}>
            {displayName(tk.agent_id)}
            {tk.updated_at || tk.created_at ? ` · ${timeAgo(tk.updated_at || tk.created_at)}` : ''}
          </div>
          {detail && <p className={styles.tkDetail}>{detail}</p>}
          {waiting && (
            <div className={styles.tkActions}>
              <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={() => setTaskStatus(tk.id, 'approved')}>
                Approve
              </button>
              <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => setTaskStatus(tk.id, 'rejected')}>
                Not now
              </button>
            </div>
          )}
        </div>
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
          <span className={styles.thinkShimmer} style={{ fontWeight: 600 }}>Waking the crew...</span>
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

  const liveAgents = CREW_AGENTS.filter((a) => a.live && (!team || team.includes(a.id)));
  const roomAgent = room === 'mo' ? null : getAgent(room);
  const name = brief?.businessName || 'your business';
  const chatTitle = room === 'mo' ? 'Crew HQ' : displayName(room);
  const chatSub =
    room === 'mo' ? 'Manager · routes Tally, Bin, Ledger' : roomAgent?.role || '';

  return (
    <div className={styles.shell} data-theme={theme}>
      <div
        className={`${styles.overlay} ${sidebarOpen ? styles.overlayOpen : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden
      />

      <aside className={`${styles.sidebar} ${styles.sb} ${sidebarOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.sbHead}>
          <img src="/crew/mo.png" alt="" className={styles.sbLogo} />
          <div className={styles.sbBrand}>
            <strong>Busmo Crew</strong>
            <span>{name}</span>
          </div>
          <button type="button" className={`${styles.sbIcon} ${styles.closeSide}`} onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            <Icon name="close" />
          </button>
        </div>

        <button type="button" className={styles.sbNew} onClick={newChat}>
          <Icon name="compose" />
          <span>New chat</span>
        </button>

        <div className={`${styles.sideScroll} ${styles.sbScroll}`}>
          <nav className={styles.sbNav} aria-label="Crew">
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'home' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('home')}
            aria-current={tab === 'home' ? 'page' : undefined}
          >
            <Icon name="home" />
            <span>Home</span>
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'chat' && sessionId === 's-home' ? styles.sbItemAct : ''}`}
            onClick={() => openSession(sessions.find((x) => x.id === 's-home') || { id: 's-home', room: 'mo', title: 'Crew HQ' })}
            aria-current={tab === 'chat' && sessionId === 's-home' ? 'page' : undefined}
          >
            <Icon name="chat" />
            <span>Crew HQ</span>
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'crew' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('crew')}
            aria-current={tab === 'crew' ? 'page' : undefined}
          >
            <Icon name="users" />
            <span>Hire crew</span>
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'connectors' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('connectors')}
            aria-current={tab === 'connectors' ? 'page' : undefined}
          >
            <Icon name="plug" />
            <span>Tools &amp; connectors</span>
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'docs' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('docs')}
            aria-current={tab === 'docs' ? 'page' : undefined}
          >
            <Icon name="doc" />
            <span>Documents</span>
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'tasks' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('tasks')}
            aria-current={tab === 'tasks' ? 'page' : undefined}
          >
            <Icon name="tasks" />
            <span>Tasks</span>
            {awaitingCount > 0 && <span className={styles.sbCount}>{awaitingCount}</span>}
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'routines' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('routines')}
            aria-current={tab === 'routines' ? 'page' : undefined}
          >
            <Icon name="clock" />
            <span>Routines</span>
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'apps' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('apps')}
            aria-current={tab === 'apps' ? 'page' : undefined}
          >
            <Icon name="code" />
            <span>Apps</span>
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'memory' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('memory')}
            aria-current={tab === 'memory' ? 'page' : undefined}
          >
            <Icon name="memory" />
            <span>Memory</span>
          </button>
          <button
            type="button"
            className={`${styles.sbItem} ${tab === 'activity' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('activity')}
            aria-current={tab === 'activity' ? 'page' : undefined}
          >
            <Icon name="activity" />
            <span>Activity</span>
          </button>
          </nav>

          <div className={styles.sbSection}>
            <div className={styles.sbLabel}>
              <span>Your crew</span>
              {hiresAvailable && (
                <button type="button" className={styles.sbLabelBtn} onClick={() => setShowHire(true)} aria-label="Hire a crew member" title="Hire a crew member">
                  <Icon name="plus" />
                </button>
              )}
            </div>
            {[...liveAgents.map((x) => x.id), ...hires.map((h) => hireAgentId(h.id))].map((id) => (
              <button
                key={id}
                type="button"
                className={`${styles.sbPerson} ${room === id && tab === 'chat' ? styles.sbItemAct : ''}`}
                onClick={() => openAgent(id)}
                title={`Chat with ${displayName(id)}`}
              >
                <img src={avatarFor(id)} alt="" />
                <span>{displayName(id)}</span>
              </button>
            ))}
            {!CREW_AGENTS.some((x) => x.id === 'mo' && x.live) && (
              <button type="button" className={`${styles.sbPerson} ${room === 'mo' && tab === 'chat' ? styles.sbItemAct : ''}`} onClick={() => openAgent('mo')}>
                <img src={avatarFor('mo')} alt="" />
                <span>{displayName('mo')}</span>
              </button>
            )}
            <button type="button" className={styles.sbMore} onClick={() => goTab('crew')}>
              Browse all crew
              <Icon name="arrow" />
            </button>
          </div>

          {sessions.length > 0 && (
            <div className={styles.sbSection}>
              <div className={styles.sbLabel}>
                <span>Chats</span>
              </div>
              {sessions.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className={`${styles.sbChat} ${x.active && tab === 'chat' ? styles.sbItemAct : ''}`}
                  onClick={() => openSession(x)}
                  title={x.title}
                >
                  {x.title}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={styles.sbFoot}>
          <a className={styles.sbProfile} href="/owner" title="Your account">
            <span className={styles.sbInitial}>{(name || userEmail || 'Y').trim().slice(0, 1).toUpperCase()}</span>
            <span className={styles.sbWho}>
              <strong>{name}</strong>
              <small>{userEmail || 'Signed in'}</small>
            </span>
          </a>
          <button
            type="button"
            className={`${styles.sbIcon} ${tab === 'settings' ? styles.sbItemAct : ''}`}
            onClick={() => goTab('settings')}
            aria-label="Settings"
            title="Settings"
          >
            <Icon name="settings" />
          </button>
        </div>
      </aside>

      <div className={styles.stage}>
        <div className={styles.mobileBar}>
          <button type="button" className={styles.menuBtn} onClick={() => setSidebarOpen(true)} aria-label="Open menu">
            <Icon name="menu" />
          </button>
          <div className={styles.hdrTitle}>
            <img src={avatarFor(tab === 'chat' ? room : 'mo')} alt="" />
            <div>
              <strong>{tab === 'chat' ? chatTitle : 'Busmo Crew'}</strong>
              {tab === 'chat' && chatSub ? <span>{chatSub}</span> : null}
            </div>
          </div>
          {awaitingCount > 0 && (
            <button
              type="button"
              className={styles.menuBtn}
              onClick={() => goTab('tasks')}
              aria-label={`Approvals, ${awaitingCount} waiting`}
              title="Approvals"
              style={{ position: 'relative' }}
            >
              <Icon name="bell" />
              <span className={styles.headBadge}>{awaitingCount > 9 ? '9+' : awaitingCount}</span>
            </button>
          )}
          <button type="button" className={styles.menuBtn} onClick={newChat} aria-label="New chat" title="New chat">
            <Icon name="compose" />
          </button>
        </div>

        <main ref={mainRef} className={`${styles.main} ${styles.mainNav} ${tab === 'home' ? styles.mainWide : ''}`}>
          {error && <div className={styles.error}>{error}</div>}

          {loading ? (
            <div className={styles.skelHome} aria-busy="true" aria-label="Loading your crew">
              <div className={`${styles.skeleton} ${styles.skelHero}`} />
              <div className={styles.skelStories}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className={styles.skelStory}>
                    <div className={`${styles.skeleton} ${styles.skelCircle}`} />
                    <div className={`${styles.skeleton} ${styles.skelLine}`} style={{ width: 44 }} />
                  </div>
                ))}
              </div>
              <div className={`${styles.skeleton} ${styles.skelBlock}`} />
              <div className={`${styles.skeleton} ${styles.skelBlock}`} style={{ height: 120 }} />
              <p className={styles.skelCaption}>Your crew is opening the books...</p>
            </div>
          ) : brief?.error ? (
            <div className={styles.error}>{brief.error}</div>
          ) : null}

          {tab === 'home' && !loading && !brief?.error && (() => {
            const waiting = tasks.filter((t) => t.status === 'awaiting' || t.status === 'draft');
            const next = upNext
              .filter((r) => r.enabled && r.next_run_at)
              .sort((x, y) => String(x.next_run_at).localeCompare(String(y.next_run_at)))[0];
            const goHQ = (q: string) => {
              openSession(sessions.find((x) => x.id === 's-home') || { id: 's-home', room: 'mo', title: 'Crew HQ' });
              void ask(q, 'mo');
            };
            const hour = new Date().getHours();
            const crew = [
              { id: 'mo' },
              ...liveAgents.filter((x) => x.id !== 'mo').map((x) => ({ id: x.id })),
              ...hires.map((h) => ({ id: hireAgentId(h.id) })),
            ];
            const ideas = [
              'Plan my day',
              'How did my business do this week?',
              'Who owes me money?',
              'Write a WhatsApp status for my business',
            ];
            return (
              <div className={styles.hHome}>
                <header className={styles.hHead}>
                  <p className={styles.hDate}>
                    {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
                  </p>
                  <h1 className={styles.hTitle}>{hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}</h1>
                  <p className={styles.hSub}>What should your crew take on?</p>
                </header>

                <InstallCrew avatar={avatarFor('mo')} />

                <form
                  className={styles.hAsk}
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
                    placeholder="Ask anything, or give your crew a job"
                    aria-label="Message your crew"
                  />
                  <button type="submit" className={styles.sendBtn} disabled={!assignDraft.trim() || busy} aria-label="Send">
                    <Icon name="arrow" />
                  </button>
                </form>

                <div className={styles.hIdeas}>
                  {ideas.map((q) => (
                    <button key={q} type="button" className={styles.hIdea} disabled={busy} onClick={() => goHQ(q)}>
                      {q}
                    </button>
                  ))}
                </div>

                <section>
                  <div className={styles.hLabel}>Your crew</div>
                  <div className={styles.hCrew}>
                    {crew.map((c) => (
                      <button key={c.id} type="button" className={styles.hMember} onClick={() => openAgent(c.id)}>
                        <img src={avatarFor(c.id)} alt="" />
                        <span>{displayName(c.id)}</span>
                      </button>
                    ))}
                    {hiresAvailable && (
                      <button type="button" className={`${styles.hMember} ${styles.hHire}`} onClick={() => setShowHire(true)}>
                        <span className={styles.hPlus} aria-hidden>
                          +
                        </span>
                        <span>Hire</span>
                      </button>
                    )}
                  </div>
                </section>

                {waiting.length > 0 && (
                  <section>
                    <div className={styles.hLabel}>
                      Waiting for your OK
                      <button type="button" className={styles.pLink} onClick={() => goTab('tasks')}>
                        See all
                      </button>
                    </div>
                    {waiting.slice(0, 2).map((tk) => renderTaskCard(tk))}
                  </section>
                )}

                {next && (
                  <p className={styles.hNext}>
                    Next up: {next.name} at{' '}
                    {new Date(next.next_run_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                )}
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
                Shape each teammate around what you want: a name, a look, a personality and what they should do for you. Approval rules always stay on.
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
                <img src={avatarFor(room)} alt="" />
                <div>
                  <strong>{chatTitle}</strong>
                  <span>{chatSub}</span>
                </div>
              </div>

              <div className={`${styles.chatWrap} ${styles.tChat}`}>
                {(chat[sessionId] || []).map((m, i) => {
                  const mine = m.from === 'me';
                  return (
                    <div key={i} data-msg={mine ? 'me' : 'crew'} className={`${styles.tRow} ${!mine && m.fresh ? styles.msgFresh : ''}`}>
                      {mine ? (
                        <span className={styles.tMe} aria-hidden>
                          {(name || 'You').trim().slice(0, 1).toUpperCase()}
                        </span>
                      ) : (
                        <img className={styles.tAvatar} src={avatarFor(m.from)} alt="" />
                      )}
                      <div className={styles.tBody}>
                        <div className={styles.tHead}>
                          <strong>{mine ? 'You' : displayName(m.from)}</strong>
                          {m.at ? (
                            <time>{new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
                          ) : null}
                        </div>
                        <div className={styles.tText}>
                          <RichText text={m.text} />
                        </div>
                        {m.images && m.images.length > 0 && (
                          <div className={styles.tPhotos}>
                            {m.images.map((src, k) => (
                              <img key={k} src={src} alt="Your photo" className={styles.tPhoto} />
                            ))}
                          </div>
                        )}
                        {!mine && i > 0 && <MsgActions agent={m.from} text={m.text} getToken={token} />}
                        {m.files && m.files.length > 0 && (
                          <div className={styles.tFiles}>
                            {m.files.map((f) => (
                              <span key={f} className={styles.tFile}>
                                {f}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                {!busy &&
                  (() => {
                    const list = chat[sessionId] || [];
                    const last = list[list.length - 1];
                    if (!last || last.from === 'me' || list.length < 2) return null;
                    const chips = followUps(last.from, last.text);
                    return chips.length ? (
                      <div className={styles.tFollow}>
                        {chips.map((c) => (
                          <button key={c} type="button" className={styles.tFollowChip} onClick={() => ask(c, room)}>
                            {c}
                          </button>
                        ))}
                      </div>
                    ) : null;
                  })()}
                {busy &&
                  (() => {
                    const lastMine = [...(chat[sessionId] || [])].reverse().find((x) => x.from === 'me');
                    return (
                      <CrewThinking
                        room={room}
                        question={lastMine?.text || ''}
                        photos={lastMine?.images?.length || 0}
                        files={lastMine?.files || []}
                        nameFor={(id) => (id === 'mo' ? 'Mo' : displayName(id))}
                        avatarFor={avatarFor}
                      />
                    );
                  })()}
              </div>
            </>
          )}

          {tab === 'tasks' && (() => {
            const needs = tasks.filter((x) => x.status === 'awaiting' || x.status === 'draft');
            const active = tasks.filter((x) => x.status === 'researching');
            const done = tasks.filter((x) => x.status === 'done' || x.status === 'approved' || x.status === 'rejected');
            const lists = { needs, active, done };
            const shown = lists[taskFilter];
            const asks: Array<[string, string, string]> = [
              ['Check stock', 'bin', 'stock_check'],
              ['Plan a restock', 'bin', 'restock_research'],
              ['Who owes me', 'ledger', 'credit_check'],
              ['Draft follow-ups', 'ledger', 'debt_followups'],
              ['Review sales', 'tally', 'sales_review'],
            ];
            return (
              <div className={styles.hHome}>
                <header className={styles.hHead}>
                  <h1 className={styles.hTitle}>Tasks</h1>
                  <p className={styles.hSub}>What your crew is working on, and anything waiting for your OK.</p>
                </header>

                <div className={styles.seg} role="tablist" aria-label="Filter tasks">
                  {(
                    [
                      ['needs', 'Needs you', needs.length],
                      ['active', 'In progress', active.length],
                      ['done', 'Done', done.length],
                    ] as const
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={taskFilter === key}
                      className={`${styles.segBtn} ${taskFilter === key ? styles.segOn : ''}`}
                      onClick={() => setTaskFilter(key)}
                    >
                      {label}
                      {count > 0 && <span className={styles.segCount}>{count}</span>}
                    </button>
                  ))}
                </div>

                {busy && (
                  <div className={styles.thinkLine} role="status" style={{ alignSelf: 'flex-start' }}>
                    <span className={styles.thinkOrb} aria-hidden />
                    <span className={`${styles.thinkText} ${styles.thinkShimmer}`}>Your crew is on it</span>
                  </div>
                )}

                <div className={styles.tkList}>
                  {shown.length === 0 ? (
                    <p className={styles.tkEmpty}>
                      {taskFilter === 'needs'
                        ? "You're all caught up. Nothing is waiting for your OK."
                        : taskFilter === 'active'
                          ? 'Nothing in progress right now.'
                          : 'Finished tasks will show up here.'}
                    </p>
                  ) : (
                    shown.map((tk) => renderTaskCard(tk))
                  )}
                </div>

                <section>
                  <div className={styles.hLabel}>Ask the crew</div>
                  <div className={styles.hIdeas}>
                    {asks.map(([label, agent, kind]) => (
                      <button key={kind} type="button" className={styles.hIdea} disabled={busy} onClick={() => runTask(agent, kind as any)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            );
          })()}

          {tab === 'routines' && <RoutinesPanel getToken={token} onOpenThread={openThreadKey} />}

          {tab === 'memory' && <MemoryPanel getToken={token} />}

          {tab === 'apps' && <AppsPanel getToken={token} avatar={avatarFor('spark')} />}

          {openDocId && (
            <DocumentPanel
              id={openDocId}
              getToken={token}
              theme={theme}
              nameFor={(id) => (id === 'mo' ? 'Mo' : displayName(id))}
              onClose={() => {
                setOpenDocId(null);
                setDocsVersion((v) => v + 1);
              }}
            />
          )}

          {tab === 'docs' && (
            <DocumentsList
              getToken={token}
              refreshKey={docsVersion}
              onOpen={setOpenDocId}
              nameFor={(id) => (id === 'mo' ? 'Mo' : displayName(id))}
              onAsk={(q) => {
                setDraft(q);
                openAgent('mo');
              }}
            />
          )}

          {tab === 'connectors' && (
            <ConnectorsPanel
              getToken={token}
              onTry={(q) => {
                setDraft(q);
                openAgent('mo');
              }}
            />
          )}

          {tab === 'crew' && (
            <CrewDirectory
              team={team || liveAgents.map((a) => a.id)}
              avatarFor={avatarFor}
              nameFor={displayName}
              onChat={(id) => openAgent(id)}
              onHire={(id) => teamAction('team_hire', [id])}
              onRelease={(id) => teamAction('team_release', [id])}
            />
          )}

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
            onTeamSaved={(ids) => setTeam(ids)}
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
              className={`${styles.composerInner} ${styles.tComposer}`}
              onSubmit={(e) => {
                e.preventDefault();
                const files = attachments;
                setAttachments([]);
                ask(draft, room, files);
              }}
            >
              {(attachments.length > 0 || attachError) && (
                <div className={styles.attPreview} aria-label="Attachments to send">
                  {attachments.map((f, idx) =>
                    f.image ? (
                      <div key={`${f.name}-${idx}`} className={styles.attImg}>
                        <img src={f.image} alt={f.name} />
                        <button type="button" className={styles.attRemove} aria-label={`Remove ${f.name}`} onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}>
                          ×
                        </button>
                      </div>
                    ) : (
                      <div key={`${f.name}-${idx}`} className={styles.attDoc}>
                        <span className={styles.attDocIcon} aria-hidden>
                          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                            <path d="M14 3v5h5M8.5 13h7M8.5 16.5h5" />
                          </svg>
                        </span>
                        <span className={styles.attDocText}>
                          <strong>{f.name}</strong>
                          <span>
                            {(f.name.split('.').pop() || 'file').toUpperCase()}
                            {f.size ? ` · ${f.size < 1024 ? `${f.size} B` : `${Math.round(f.size / 1024)} KB`}` : ''}
                          </span>
                        </span>
                        <button type="button" className={styles.attRemove} aria-label={`Remove ${f.name}`} onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}>
                          ×
                        </button>
                      </div>
                    )
                  )}
                  {attachError && <span className={styles.tFileErr}>{attachError}</span>}
                </div>
              )}
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={room === 'mo' ? 'Message your crew…' : `Message ${displayName(room)}…`}
                disabled={busy}
                aria-label="Message"
              />
              <div className={styles.tBar}>
                <div className={styles.tLeft}>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".txt,.csv,.md,.json,.tsv,text/plain,text/csv,application/json"
                    multiple
                    hidden
                    onChange={(e) => void addFiles(e.target.files)}
                  />
                  <input ref={photoRef} type="file" accept="image/*" multiple hidden onChange={(e) => void addFiles(e.target.files)} />
                  <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void addFiles(e.target.files)} />
                  <div className={styles.attWrap}>
                    <button
                      type="button"
                      className={`${styles.tIconBtn} ${attachMenu ? styles.tIconOn : ''}`}
                      onClick={() => setAttachMenu((m) => !m)}
                      aria-label="Add a photo or file"
                      aria-expanded={attachMenu}
                      title="Add a photo or file"
                      disabled={busy || attachments.length >= 3}
                    >
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                      </svg>
                    </button>
                    {attachMenu && (
                      <>
                        <div className={styles.attScrim} onClick={() => setAttachMenu(false)} aria-hidden />
                        <div className={styles.attMenu} role="menu">
                          {(
                            [
                              ['Photo library', 'Choose photos', photoRef, 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15.5 9.5h.01'],
                              ['Take photo', 'Use your camera', cameraRef, 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'],
                              ['Files', 'Text or spreadsheet (CSV)', fileRef, 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5'],
                            ] as const
                          ).map(([label, sub, ref, d]) => (
                            <button
                              key={label}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setAttachMenu(false);
                                ref.current?.click();
                              }}
                            >
                              <span className={styles.attMenuIcon} aria-hidden>
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                                  <path d={d} />
                                </svg>
                              </span>
                              <span className={styles.attMenuText}>
                                <strong>{label}</strong>
                                <span>{sub}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                  <span className={styles.tHint}>{room === 'mo' ? 'Crew HQ' : displayName(room)}</span>
                </div>
                <div className={styles.tActions}>
                  {VOICE_ENABLED && !draft.trim() && attachments.length === 0 ? (
                    <button
                      type="button"
                      className={styles.talkPill}
                      disabled={busy}
                      onClick={() => {
                        primeTalkAudio();
                        setTalkOpen(true);
                      }}
                      aria-label={`Talk to ${room === 'mo' ? 'your crew' : displayName(room)}`}
                      title={`Talk to ${room === 'mo' ? 'your crew' : displayName(room)}`}
                    >
                      <TalkGlyph />
                      <span>Talk</span>
                    </button>
                  ) : (
                    <button className={styles.sendBtn} type="submit" disabled={busy || (!draft.trim() && attachments.length === 0)} aria-label="Send">
                      <Icon name="arrow" />
                    </button>
                  )}
                </div>
              </div>
            </form>
            {talkOpen && (
              <TalkMode
                agentId={room}
                agentName={room === 'mo' ? 'Mo' : displayName(room)}
                avatarFor={avatarFor}
                nameFor={(id) => (id === 'mo' ? 'Mo' : displayName(id))}
                getToken={token}
                onSend={(q, signal) => ask(q, room, [], { voice: true, signal })}
                onClose={() => setTalkOpen(false)}
                theme={theme}
              />
            )}
          </div>
        )}
      </div>
      <ApprovalModal
        tasks={tasks}
        suppressed={talkOpen || showOnboarding}
        avatarFor={avatarFor}
        nameFor={(id) => (id === 'mo' ? 'Mo' : displayName(id))}
        onDecide={(id, status) => setTaskStatus(id, status)}
        onOpenTasks={() => goTab('tasks')}
      />
    </div>
  );
}
