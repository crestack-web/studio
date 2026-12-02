'use client';

/**
 * Town-style document panel in the Busmo Crew theme: opens from a document card
 * in chat or from Documents. Read, edit, and download as PDF, Word, Markdown or CSV.
 * Side panel on desktop, full-screen sheet on phones.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styles from './Crew.module.css';
import { parseCsv, wordHtml, fileBase, docWordCount, type CrewDocument } from '@/lib/crew/doc-shared';

function download(name: string, data: BlobPart, type: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function DocGlyph({ size = 18, sheet = false }: { size?: number; sheet?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      {sheet ? <path d="M8.5 12.5h7M8.5 16h7M12 11v7" /> : <path d="M8.5 13h7M8.5 16.5h5" />}
    </svg>
  );
}

export default function DocumentPanel({
  id,
  getToken,
  nameFor,
  theme,
  onClose,
}: {
  id: string;
  getToken: () => Promise<string>;
  nameFor: (agentId: string) => string;
  theme?: string;
  onClose: () => void;
}) {
  const [doc, setDoc] = useState<CrewDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<number | null>(null);

  async function api(init?: Record<string, unknown>) {
    const t = await getToken();
    const res = init
      ? await fetch('/api/crew', {
          method: 'POST',
          headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(init),
        })
      : await fetch(`/api/crew?view=document&id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${t}` } });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Something went wrong.');
    return j;
  }

  useEffect(() => {
    setDoc(null);
    setError(null);
    setEditing(false);
    api()
      .then((j) => {
        setDoc(j.document);
        setDraft(j.document.content);
        setTitle(j.document.title);
      })
      .catch((e) => setError(e.message));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  function flash(msg: string) {
    setNote(msg);
    if (noteTimer.current) window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(null), 2200);
  }

  async function save() {
    if (!doc) return;
    setSaving(true);
    try {
      const j = await api({ action: 'document_update', id: doc.id, title, content: draft });
      setDoc(j.document);
      setEditing(false);
      flash('Saved');
    } catch (e: any) {
      flash(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!doc || !window.confirm(`Delete "${doc.title}"? This can't be undone.`)) return;
    try {
      await api({ action: 'document_delete', id: doc.id });
      onClose();
    } catch (e: any) {
      flash(e.message);
    }
  }

  /** Brand kit details for downloads (logo + contact line). */
  async function brandForExport(): Promise<{ logoUrl?: string; footer: string; logo?: Uint8Array }> {
    try {
      const t = await getToken();
      const res = await fetch('/api/crew?view=brand', { headers: { Authorization: `Bearer ${t}` } });
      const j: any = await res.json().catch(() => ({}));
      const b = j.brand || {};
      const footer = [b.name, b.phone, b.email, b.website, b.address].filter(Boolean).join('  ·  ');
      let logo: Uint8Array | undefined;
      if (b.logoUrl) {
        const r = await fetch(b.logoUrl).catch(() => null);
        if (r && r.ok) logo = new Uint8Array(await r.arrayBuffer());
      }
      return { logoUrl: b.logoUrl, footer, logo };
    } catch {
      return { footer: '' };
    }
  }

  async function exportAs(kind: 'pdf' | 'word' | 'text') {
    if (!doc) return;
    setMenu(false);
    const content = editing ? draft : doc.content;
    const name = fileBase(editing ? title : doc.title);
    try {
      if (kind === 'pdf') {
        flash('Preparing PDF…');
        const [{ buildPdf }, brand] = await Promise.all([import('@/lib/crew/doc-pdf'), brandForExport()]);
        const bytes = await buildPdf({
          logo: brand.logo,
          footer: brand.footer,
          title: editing ? title : doc.title,
          content,
          kind: doc.kind,
          byline: `Prepared by ${nameFor(doc.agent)} · Busmo Crew · ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        });
        download(`${name}.pdf`, bytes.slice().buffer as ArrayBuffer, 'application/pdf');
        flash('PDF downloaded');
      } else if (kind === 'word') {
        const brand = await brandForExport();
        download(`${name}.doc`, wordHtml(editing ? title : doc.title, content, doc.kind, { logoUrl: brand.logoUrl, footer: brand.footer }), 'application/msword');
        flash('Document downloaded');
      } else {
        download(`${name}.${doc.kind === 'spreadsheet' ? 'csv' : 'md'}`, content, doc.kind === 'spreadsheet' ? 'text/csv' : 'text/markdown');
        flash('Downloaded');
      }
    } catch {
      flash('Download failed. Try again.');
    }
  }

  async function copy() {
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(editing ? draft : doc.content);
      flash('Copied');
    } catch {
      flash('Copy failed');
    }
  }

  const rows = useMemo(() => (doc?.kind === 'spreadsheet' ? parseCsv(editing ? draft : doc.content) : []), [doc, editing, draft]);
  const updated = doc?.updatedAt ? new Date(doc.updatedAt) : null;

  const ui = (
    <div className={`${styles.talkRoot} ${styles.docWrap}`} data-theme={theme} onClick={onClose}>
      <aside className={styles.docPanel} role="dialog" aria-modal="true" aria-label={doc?.title || 'Document'} onClick={(e) => e.stopPropagation()}>
        <header className={styles.docHead}>
          <span className={styles.docIcon}>
            <DocGlyph sheet={doc?.kind === 'spreadsheet'} />
          </span>
          <div className={styles.docTitleBox}>
            {editing ? (
              <input className={styles.docTitleInput} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
            ) : (
              <strong className={styles.docTitle}>{doc?.title || 'Loading…'}</strong>
            )}
            {doc && (
              <span className={styles.docMeta}>
                {doc.kind === 'spreadsheet' ? 'Spreadsheet' : 'Document'} · by {nameFor(doc.agent)}
                {updated ? ` · ${updated.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${updated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}
                {doc.kind === 'document' ? ` · ${docWordCount(doc.content)} words` : ''}
              </span>
            )}
          </div>
          <div className={styles.docActions}>
            {doc &&
              (editing ? (
                <>
                  <button
                    type="button"
                    className={`${styles.btnSm} ${styles.btnGhost}`}
                    onClick={() => {
                      setEditing(false);
                      setDraft(doc.content);
                      setTitle(doc.title);
                    }}
                  >
                    Cancel
                  </button>
                  <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={save} disabled={saving}>
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => setEditing(true)}>
                    Edit
                  </button>
                  <div className={styles.docMenuWrap}>
                    <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={() => setMenu((m) => !m)} aria-expanded={menu}>
                      Download
                    </button>
                    {menu && (
                      <div className={styles.docMenu} role="menu">
                        <button type="button" role="menuitem" onClick={() => exportAs('pdf')}>
                          <strong>PDF</strong>
                          <span>Ready to send or print</span>
                        </button>
                        <button type="button" role="menuitem" onClick={() => exportAs('word')}>
                          <strong>Editable document (.doc)</strong>
                          <span>Opens in any word processor</span>
                        </button>
                        <button type="button" role="menuitem" onClick={() => exportAs('text')}>
                          <strong>{doc.kind === 'spreadsheet' ? 'CSV' : 'Markdown'}</strong>
                          <span>{doc.kind === 'spreadsheet' ? 'Opens in any spreadsheet app' : 'Plain text'}</span>
                        </button>
                        <hr />
                        <button type="button" role="menuitem" onClick={copy}>
                          <strong>Copy text</strong>
                        </button>
                        <button type="button" role="menuitem" className={styles.docDanger} onClick={remove}>
                          <strong>Delete</strong>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ))}
            <button type="button" className={styles.talkClose} onClick={onClose} aria-label="Close document">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </header>

        <div className={styles.docScroll}>
          {error ? (
            <p className={styles.docError}>{error}</p>
          ) : !doc ? (
            <div className={styles.docPage}>
              <div className={styles.docSkel} />
              <div className={styles.docSkel} />
              <div className={styles.docSkel} style={{ width: '60%' }} />
            </div>
          ) : editing ? (
            <textarea
              className={styles.docEditor}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck
              aria-label="Document text"
              placeholder={doc.kind === 'spreadsheet' ? 'Column A, Column B' : '## Heading\n\nWrite here…'}
            />
          ) : doc.kind === 'spreadsheet' ? (
            <div className={styles.docPage}>
              <div className={styles.docSheetWrap}>
                <table className={styles.docSheet}>
                  {rows.length > 0 && (
                    <thead>
                      <tr>
                        {rows[0].map((h, i) => (
                          <th key={i}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {rows.slice(1).map((r, ri) => (
                      <tr key={ri}>
                        {r.map((c, ci) => (
                          <td key={ci}>{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <article className={`${styles.docPage} ${styles.docProse}`}>
              <h1>{doc.title}</h1>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
                  h1: ({ node, ...props }) => (String(props.children) === doc.title ? null : <h2 {...props} />),
                }}
              >
                {doc.content}
              </ReactMarkdown>
            </article>
          )}
        </div>
        {editing && doc?.kind === 'document' && (
          <p className={styles.docHint}>Formatting: ## heading, **bold**, - bullet, | table | rows. Your crew can also edit it for you in chat.</p>
        )}
        {note && <div className={styles.docToast}>{note}</div>}
      </aside>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(ui, document.body);
}
