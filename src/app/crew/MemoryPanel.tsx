'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from './Crew.module.css';

type GetToken = () => Promise<string | null | undefined>;

async function crewApi(getToken: GetToken, init?: { method?: string; body?: any; query?: string }) {
  const t = await getToken();
  const res = await fetch(`/api/crew${init?.query ? `?${init.query}` : ''}`, {
    method: init?.method || 'GET',
    headers: {
      Authorization: `Bearer ${t || ''}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Request failed');
  return json;
}

type Memory = { id: string; agent_id: string; content: string; created_at: string };

export default function MemoryPanel({ getToken }: { getToken: GetToken }) {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      const json = await crewApi(getToken, { query: 'view=memories' });
      setMemories(json.memories || []);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load memory');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    const content = draft.trim();
    if (!content) return;
    setBusy(true);
    try {
      await crewApi(getToken, { method: 'POST', body: { action: 'memory_add', content } });
      setDraft('');
      await load();
    } catch (e: any) {
      setError(e?.message || 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await crewApi(getToken, { method: 'POST', body: { action: 'memory_delete', id } });
      setMemories((prev) => prev.filter((m) => m.id !== id));
    } catch (e: any) {
      setError(e?.message || 'Could not delete');
    } finally {
      setBusy(false);
    }
  }

  const shown = query.trim()
    ? memories.filter((m) => m.content.toLowerCase().includes(query.trim().toLowerCase()))
    : memories;
  const ideas = ['I prefer short, direct answers', 'We close at 9pm on Saturdays', 'My main supplier is in Ikeja', 'Call me by my first name'];

  return (
    <div className={styles.hHome}>
      <header className={styles.hHead}>
        <h1 className={styles.hTitle}>Memory</h1>
        <p className={styles.hSub}>What your crew knows about you and your business. Every teammate uses it when they answer.</p>
      </header>

      <form
        className={styles.hAsk}
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Teach your crew something to remember"
          aria-label="New memory"
          maxLength={500}
        />
        <button type="submit" className={styles.sendBtn} disabled={busy || !draft.trim()} aria-label="Save memory">
          +
        </button>
      </form>
      <p className={styles.memTip}>Tip: you can also say “remember that…” in any chat.</p>

      {error && <p className={styles.idError}>{error}</p>}

      {loading ? (
        <div aria-busy="true">
          <div className={`${styles.skeleton} ${styles.skelRow}`} />
          <div className={`${styles.skeleton} ${styles.skelRow}`} style={{ width: '85%' }} />
        </div>
      ) : memories.length === 0 ? (
        <div className={styles.tkEmpty}>
          <p style={{ margin: '0 0 10px' }}>Nothing saved yet. Try one of these:</p>
          <div className={styles.hIdeas} style={{ justifyContent: 'center', margin: 0 }}>
            {ideas.map((t) => (
              <button key={t} type="button" className={styles.hIdea} onClick={() => setDraft(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <section>
          <div className={styles.hLabel}>
            <span>
              {memories.length} thing{memories.length === 1 ? '' : 's'} remembered
            </span>
          </div>
          {memories.length > 5 && (
            <input className={styles.memSearch} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search memory" aria-label="Search memory" />
          )}
          <div className={styles.tkList}>
            {shown.map((m) => (
              <div key={m.id} className={styles.memRow}>
                <span className={styles.memDot} aria-hidden />
                <div className={styles.tBody}>
                  <div className={styles.memText}>{m.content}</div>
                  <div className={styles.tkMeta}>
                    {m.created_at ? new Date(m.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}
                  </div>
                </div>
                <button type="button" className={styles.memForget} disabled={busy} onClick={() => remove(m.id)} aria-label={`Forget: ${m.content}`}>
                  Forget
                </button>
              </div>
            ))}
            {shown.length === 0 && <p className={styles.meta}>No memories match “{query}”.</p>}
          </div>
        </section>
      )}
    </div>
  );
}
