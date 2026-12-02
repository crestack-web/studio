'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import styles from './Crew.module.css';
import RichText from './RichText';

type Task = {
  id: string;
  agent_id: string;
  title: string;
  status: string;
  payload?: any;
  created_at?: string;
  updated_at?: string;
};

const LATER_KEY = 'busmo.crew.approvalLater';
const SNOOZE_MS = 6 * 60 * 60 * 1000; // "Later" hides it from the pop-up for 6 hours; it stays in Tasks.

function readLater(): Record<string, number> {
  try {
    const v = JSON.parse(window.localStorage.getItem(LATER_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function when(t: Task) {
  return new Date(t.updated_at || t.created_at || 0).getTime() || 0;
}

export function isWaiting(t: { status?: string }) {
  return t.status === 'awaiting' || t.status === 'draft';
}

/** Town-style approval: a clean pop-up whenever the crew needs the owner's sign-off. */
export default function ApprovalModal({
  tasks,
  suppressed,
  avatarFor,
  nameFor,
  onDecide,
  onOpenTasks,
}: {
  tasks: Task[];
  suppressed?: boolean;
  avatarFor: (id: string) => string;
  nameFor: (id: string) => string;
  onDecide: (id: string, status: 'approved' | 'rejected') => Promise<void>;
  onOpenTasks: () => void;
}) {
  const [later, setLater] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<'approved' | 'rejected' | null>(null);
  const [expanded, setExpanded] = useState(false);
  const approveRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setLater(readLater()), []);

  const queue = useMemo(
    () =>
      tasks
        .filter((t) => isWaiting(t) && !(later[t.id] && Date.now() - later[t.id] < SNOOZE_MS))
        .sort((a, b) => when(b) - when(a)),
    [tasks, later]
  );
  const tk = suppressed ? undefined : queue[0];

  useEffect(() => {
    setExpanded(false);
    if (tk) window.setTimeout(() => approveRef.current?.focus(), 60);
  }, [tk?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function snooze(id: string) {
    const next = { ...readLater(), [id]: Date.now() };
    for (const k of Object.keys(next)) if (Date.now() - next[k] > SNOOZE_MS) delete next[k];
    try {
      window.localStorage.setItem(LATER_KEY, JSON.stringify(next));
    } catch {
      /* private mode */
    }
    setLater(next);
  }

  async function decide(status: 'approved' | 'rejected') {
    if (!tk || busy) return;
    setBusy(status);
    try {
      await onDecide(tk.id, status);
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (!tk) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') snooze(tk.id);
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void decide('approved');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // re-bind with the current task each render

  if (!tk) return null;

  const payload = tk.payload && typeof tk.payload === 'object' ? tk.payload : {};
  const detail = String(payload.findings?.detail || payload.summary || '').trim();
  const long = detail.length > 420;
  const who = nameFor(tk.agent_id);

  return (
    <div className={styles.apOverlay} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && snooze(tk.id)}>
      <div className={styles.apCard} role="dialog" aria-modal="true" aria-labelledby="ap-title" aria-describedby="ap-desc">
        <div className={styles.apTop}>
          <span className={styles.apBadge}>
            <ShieldCheck size={14} aria-hidden /> Needs your approval
          </span>
          {queue.length > 1 && <span className={styles.apCount}>1 of {queue.length}</span>}
          <button type="button" className={styles.apClose} onClick={() => snooze(tk.id)} aria-label="Decide later">
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className={styles.apWho}>
          <img src={avatarFor(tk.agent_id)} alt="" />
          <div>
            <strong>{who}</strong>
            <span>wants to go ahead with</span>
          </div>
        </div>

        <h2 id="ap-title" className={styles.apTitle}>
          {tk.title}
        </h2>

        {detail && (
          <div id="ap-desc" className={`${styles.apDetail} ${long && !expanded ? styles.apDetailClamp : ''}`}>
            <RichText text={detail} />
          </div>
        )}
        {long && (
          <button type="button" className={styles.apMore} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show less' : 'Show everything'}
          </button>
        )}

        <p className={styles.apNote}>Nothing is sent, ordered or paid unless you approve.</p>

        <div className={styles.apActions}>
          <button type="button" className={styles.apLater} onClick={() => snooze(tk.id)} disabled={!!busy}>
            Later
          </button>
          <span className={styles.apGrow} />
          <button type="button" className={styles.apReject} onClick={() => decide('rejected')} disabled={!!busy}>
            {busy === 'rejected' ? 'Rejecting…' : 'Reject'}
          </button>
          <button ref={approveRef} type="button" className={styles.apApprove} onClick={() => decide('approved')} disabled={!!busy}>
            {busy === 'approved' ? 'Approving…' : 'Approve'}
          </button>
        </div>

        <button
          type="button"
          className={styles.apLink}
          onClick={() => {
            snooze(tk.id);
            onOpenTasks();
          }}
        >
          See all in Tasks
        </button>
      </div>
    </div>
  );
}
