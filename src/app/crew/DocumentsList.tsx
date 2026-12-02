'use client';

/** Documents page: everything your crew has written, newest first. */
import { useEffect, useState } from 'react';
import styles from './Crew.module.css';
import { DocGlyph } from './DocumentPanel';
import type { DocSummary } from '@/lib/crew/doc-shared';

export default function DocumentsList({
  getToken,
  onOpen,
  onAsk,
  nameFor,
  refreshKey,
}: {
  getToken: () => Promise<string>;
  onOpen: (id: string) => void;
  onAsk: (q: string) => void;
  nameFor: (agentId: string) => string;
  refreshKey?: number;
}) {
  const [docs, setDocs] = useState<DocSummary[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [q, setQ] = useState('');

  useEffect(() => {
    (async () => {
      const t = await getToken();
      const res = await fetch('/api/crew?view=documents', { headers: { Authorization: `Bearer ${t}` } });
      const j: any = await res.json().catch(() => ({}));
      setDocs(Array.isArray(j.documents) ? j.documents : []);
      if (typeof j.available === 'boolean') setAvailable(j.available);
    })().catch(() => setDocs([]));
  }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = (docs || []).filter((d) => !q.trim() || d.title.toLowerCase().includes(q.trim().toLowerCase()));
  const ideas = ['Make a quote for a customer', 'Create an invoice', 'Write this week’s sales report', 'Make a price list spreadsheet'];

  return (
    <div className={styles.hHome}>
      <header className={styles.hHead}>
        <h1 className={styles.hTitle}>Documents</h1>
        <p className={styles.hSub}>Quotes, invoices, reports and sheets your crew made. Open, edit, or download as PDF or Word.</p>
      </header>
      {!available && <p className={styles.connWarn}>Documents need database update 0045.</p>}
      <div className={styles.docIdeas}>
        {ideas.map((i) => (
          <button key={i} type="button" className={styles.hIdea} onClick={() => onAsk(i)}>
            {i}
          </button>
        ))}
      </div>
      {docs && docs.length > 4 && (
        <input className={styles.docSearch} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search documents" aria-label="Search documents" />
      )}
      {docs === null ? (
        <p className={styles.connMuted}>Loading…</p>
      ) : shown.length === 0 ? (
        <p className={styles.connMuted}>{docs.length ? 'No matches.' : 'No documents yet. Ask any crew member to make one.'}</p>
      ) : (
        <ul className={styles.docList}>
          {shown.map((d) => (
            <li key={d.id}>
              <button type="button" className={styles.docRow} onClick={() => onOpen(d.id)}>
                <span className={styles.docIcon}>
                  <DocGlyph sheet={d.kind === 'spreadsheet'} />
                </span>
                <span className={styles.docRowText}>
                  <strong>{d.title}</strong>
                  <span>
                    {d.kind === 'spreadsheet' ? 'Spreadsheet' : 'Document'} · {nameFor(d.agent)} ·{' '}
                    {d.updatedAt ? new Date(d.updatedAt).toLocaleDateString([], { day: 'numeric', month: 'short' }) : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
