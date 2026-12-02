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

  return (
    <>
      <div className={styles.hero} style={{ paddingTop: 8 }}>
        <h1 className={styles.heroTitle} style={{ fontSize: 20 }}>
          Memory
        </h1>
        <p className={styles.heroSub}>
          Facts and standing instructions every crew member uses. Add them here, or say &quot;remember that...&quot; in chat.
        </p>
      </div>

      {error && <p className={styles.empty} style={{ color: '#E11D48' }}>{error}</p>}

      <form
        className={styles.actCard}
        style={{ display: 'flex', gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. We close at 9pm on Saturdays. Our main supplier is Dangote Depot, Ikeja."
          style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(0,0,0,0.12)', background: 'transparent', color: 'inherit', font: 'inherit' }}
          aria-label="New memory"
        />
        <button type="submit" className={styles.chip} disabled={busy || !draft.trim()}>
          Save
        </button>
      </form>

      <div className={styles.sectionLabel}>What the crew knows</div>
      {loading ? (
        <div aria-busy="true">
          <div className={`${styles.skeleton} ${styles.skelRow}`} />
          <div className={`${styles.skeleton} ${styles.skelRow}`} style={{ width: '90%' }} />
          <div className={`${styles.skeleton} ${styles.skelRow}`} style={{ width: '75%' }} />
        </div>
      ) : memories.length === 0 ? (
        <p className={styles.empty}>Nothing saved yet.</p>
      ) : (
        memories.map((m) => (
          <div key={m.id} className={styles.actCard} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              <strong style={{ fontWeight: 500 }}>{m.content}</strong>
              <div className={styles.meta}>{m.created_at ? new Date(m.created_at).toLocaleDateString() : ''}</div>
            </div>
            <button type="button" className={styles.chip} disabled={busy} onClick={() => remove(m.id)}>
              Forget
            </button>
          </div>
        ))
      )}
    </>
  );
}
