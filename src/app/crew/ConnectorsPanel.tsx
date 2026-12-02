'use client';

/**
 * Tools & connectors: what the crew can do beyond chat (site checks, web search,
 * images) and the owner's connectors (website, feed, read-only API, MCP server).
 */
import { useEffect, useState } from 'react';
import styles from './Crew.module.css';
import { CONNECTOR_KINDS, type ConnectorKind, type PublicConnector } from '@/lib/crew/connectors-shared';
import BrandKit from './BrandKit';

const CAPABILITIES = [
  { title: 'Site checks', body: 'Speed, broken links, security, search basics and mobile setup.', ask: 'Check my website and tell me what to fix first' },
  { title: 'Browse the web', body: 'Fresh answers with sources: prices, news, suppliers, competitors.', ask: 'Search the web for the price of a 50kg bag of rice in Lagos this week' },
  { title: 'Create images', body: 'Flyers, product shots, social posts and logo ideas.', ask: 'Create an image for a weekend sale flyer for my shop' },
  { title: 'Connectors', body: 'Plug in your site, a feed, an API or an MCP server. Read-only.', ask: 'What can you see in my connectors?' },
];

export default function ConnectorsPanel({ getToken, onTry }: { getToken: () => Promise<string>; onTry: (q: string) => void }) {
  const [list, setList] = useState<PublicConnector[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ kind: ConnectorKind; name: string; url: string; token: string; headerName: string }>({
    kind: 'website',
    name: '',
    url: '',
    token: '',
    headerName: '',
  });

  async function call(init?: { action: string; [k: string]: unknown }) {
    const t = await getToken();
    const res = init
      ? await fetch('/api/crew', {
          method: 'POST',
          headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(init),
        })
      : await fetch('/api/crew?view=connectors', { headers: { Authorization: `Bearer ${t}` } });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Something went wrong.');
    if (Array.isArray(j.connectors)) setList(j.connectors);
    if (typeof j.available === 'boolean') setAvailable(j.available);
    return j;
  }

  useEffect(() => {
    call()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy('add');
    try {
      await call({ action: 'connector_add', ...form });
      setForm((f) => ({ ...f, name: '', url: '', token: '', headerName: '' }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function act(action: 'connector_test' | 'connector_delete', id: string) {
    setError(null);
    setBusy(id);
    try {
      await call({ action, id });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  const kindInfo = CONNECTOR_KINDS.find((k) => k.kind === form.kind)!;
  const showToken = form.kind === 'api' || form.kind === 'mcp';

  return (
    <div className={styles.hHome}>
      <header className={styles.hHead}>
        <h1 className={styles.hTitle}>Tools &amp; connectors</h1>
        <p className={styles.hSub}>What your crew can do beyond chat. Just ask in any chat or in Talk.</p>
      </header>

      <div className={styles.capGrid}>
        {CAPABILITIES.map((c) => (
          <div key={c.title} className={styles.capCard}>
            <strong>{c.title}</strong>
            <span>{c.body}</span>
            <button type="button" className={styles.capTry} onClick={() => onTry(c.ask)}>
              Try: “{c.ask}”
            </button>
          </div>
        ))}
      </div>

      <BrandKit getToken={getToken} />

      <section className={styles.connSection}>
        <h2 className={styles.connH}>Your connectors</h2>
        {!available && <p className={styles.connWarn}>Connectors need database update 0044 before they can be saved.</p>}
        {loading ? (
          <p className={styles.connMuted}>Loading…</p>
        ) : list.length === 0 ? (
          <p className={styles.connMuted}>No connectors yet. Add your website first so your crew can keep an eye on it.</p>
        ) : (
          <ul className={styles.connList}>
            {list.map((c) => (
              <li key={c.id} className={styles.connRow}>
                <span className={`${styles.connDot} ${c.status === 'ok' ? styles.connDotOk : styles.connDotBad}`} aria-hidden />
                <div className={styles.connInfo}>
                  <strong>{c.name}</strong>
                  <span>
                    {CONNECTOR_KINDS.find((k) => k.kind === c.kind)?.label} · {c.url.replace(/^https?:\/\//, '').slice(0, 48)}
                    {c.hasSecret ? ' · key saved' : ''}
                  </span>
                  {c.statusDetail && <small>{c.statusDetail}</small>}
                </div>
                <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} disabled={busy === c.id} onClick={() => act('connector_test', c.id)}>
                  {busy === c.id ? '…' : 'Test'}
                </button>
                <button type="button" className={styles.dirRelease} disabled={busy === c.id} onClick={() => act('connector_delete', c.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form className={styles.connForm} onSubmit={add}>
        <h2 className={styles.connH}>Add a connector</h2>
        <div className={styles.seg} role="tablist" aria-label="Connector type">
          {CONNECTOR_KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              role="tab"
              aria-selected={form.kind === k.kind}
              className={`${styles.segBtn} ${form.kind === k.kind ? styles.segOn : ''}`}
              onClick={() => setForm((f) => ({ ...f, kind: k.kind }))}
            >
              {k.label}
            </button>
          ))}
        </div>
        <p className={styles.connMuted}>{kindInfo.hint}</p>
        <label className={styles.connField}>
          <span>Address</span>
          <input
            value={form.url}
            onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
            placeholder={form.kind === 'website' ? 'yourshop.com' : form.kind === 'rss' ? 'yourblog.com/feed' : form.kind === 'api' ? 'api.example.com/v1/orders' : 'https://mcp.example.com/mcp'}
            inputMode="url"
            autoCapitalize="none"
            required
          />
        </label>
        <label className={styles.connField}>
          <span>Name (optional)</span>
          <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. My shop" />
        </label>
        {showToken && (
          <>
            <label className={styles.connField}>
              <span>{form.kind === 'mcp' ? 'Access token (optional)' : 'API key (optional)'}</span>
              <input type="password" value={form.token} onChange={(e) => setForm((f) => ({ ...f, token: e.target.value }))} autoComplete="off" />
            </label>
            {form.kind === 'api' && (
              <label className={styles.connField}>
                <span>Key header (optional, default Authorization)</span>
                <input value={form.headerName} onChange={(e) => setForm((f) => ({ ...f, headerName: e.target.value }))} placeholder="X-API-Key" />
              </label>
            )}
            <p className={styles.connMuted}>Keys are encrypted and never shown again. Your crew can only read; anything that changes data is blocked.</p>
          </>
        )}
        {error && <p className={styles.connErr}>{error}</p>}
        <button type="submit" className={`${styles.btnSm} ${styles.btnPrimary} ${styles.connSubmit}`} disabled={busy === 'add' || !form.url.trim() || !available}>
          {busy === 'add' ? 'Connecting…' : 'Connect'}
        </button>
      </form>
    </div>
  );
}
