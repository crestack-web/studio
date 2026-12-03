'use client';

/**
 * Tools & connectors: what the crew can do beyond chat (site checks, web search,
 * images) and the owner's connectors (website, feed, read-only API, MCP server).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import styles from './Crew.module.css';
import { CONNECTOR_KINDS, type ConnectorKind, type PublicConnector } from '@/lib/crew/connectors-shared';
import BrandKit from './BrandKit';
import ConnectorIcon from './ConnectorIcon';
import {
  CONNECTOR_CATALOG,
  CONNECTOR_CATEGORIES,
  basicToken,
  catalogFor,
  isConnectable,
  unfilledParts,
  type CatalogEntry,
  type ConnectorCategory,
} from '@/lib/crew/connector-catalog';
import { fieldsFor, fillTemplate } from '@/lib/crew/connector-fields';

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
  const [preset, setPreset] = useState<CatalogEntry | null>(null);
  const [oauthReady, setOauthReady] = useState<string[]>([]);
  const [fieldVals, setFieldVals] = useState<Record<string, string>>({});
  const [useKey, setUseKey] = useState(false);
  const [moSell, setMoSell] = useState<{ linked: boolean; storeUrl: string | null; connectUrl: string } | null>(null);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<ConnectorCategory | 'all' | 'africa'>('all');
  const [soonNote, setSoonNote] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CONNECTOR_CATALOG.filter(
      (e) =>
        (cat === 'all' || (cat === 'africa' ? e.african : e.category === cat)) &&
        (!q || `${e.name} ${e.blurb} ${e.category}`.toLowerCase().includes(q))
    ).sort((a, b) => {
      const ra = isConnectable(a, oauthReady);
      const rb = isConnectable(b, oauthReady);
      return ra === rb ? 0 : ra ? -1 : 1;
    });
  }, [query, cat, oauthReady]);

  function pick(e: CatalogEntry) {
    if (e.native === 'mosell') {
      setPreset(null);
      if (moSell?.linked) {
        setSoonNote(`mo-sell is connected${moSell.storeUrl ? ` (${moSell.storeUrl.replace(/^https?:\/\//, '')})` : ''}. Ask any crew member about your store orders and sales.`);
      } else if (moSell?.connectUrl) {
        setSoonNote('Opening mo-sell to link your store…');
        window.location.href = moSell.connectUrl;
      } else {
        setSoonNote('Could not load the mo-sell link. Refresh the page and try again.');
      }
      return;
    }
    if (!isConnectable(e, oauthReady) || !e.kind) {
      setSoonNote(`${e.name} is coming soon. It needs ${/sign-in/.test(e.blurb) ? e.blurb.replace('Needs ', '').toLowerCase() : 'a direct sign-in or write access'} first.`);
      return;
    }
    setSoonNote(null);
    setError(null);
    setFieldVals({});
    setUseKey(false);
    setPreset(e);
    setForm({ kind: e.kind, name: ['website', 'rss', 'api', 'mcp'].includes(e.id) ? '' : e.name, url: e.url || '', token: '', headerName: e.headerName || '' });
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  }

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
    if (j.moSell) setMoSell(j.moSell);
    if (Array.isArray(j.oauthReady)) setOauthReady(j.oauthReady);
    return j;
  }

  useEffect(() => {
    call()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    // Back from "Sign in with…": show the result once, then tidy the address.
    const q = new URLSearchParams(window.location.search);
    const connected = q.get('connected');
    const failed = q.get('oauth_error');
    const note = q.get('oauth_note');
    if (connected || failed) {
      setSoonNote(failed ? `Sign-in did not finish: ${failed}` : `${connected} is connected.${note ? ` First check: ${note}` : ''}`);
      ['connected', 'oauth_error', 'oauth_note', 'tab'].forEach((k) => q.delete(k));
      const rest = q.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const url = preset && template ? fillTemplate(template, fieldVals) : form.url;
    const missing = unfilledParts(url);
    if (missing.length) {
      setError(`Fill in ${labelsFor(missing)} first.`);
      return;
    }
    setBusy('add');
    try {
      const token =
        preset?.keyFormat === 'basic' || preset?.keyFormat === 'basic-key'
          ? basicToken(form.token, (x) => btoa(x), preset.keyFormat === 'basic-key')
          : form.token;
      await call({ action: 'connector_add', ...form, url, token, queryParam: preset?.queryParam, extraHeaders: preset?.extraHeaders });
      setForm((f) => ({ ...f, name: '', url: '', token: '', headerName: '' }));
      setPreset(null);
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
  const template = preset?.url || '';
  const fields = preset ? fieldsFor(template, preset.fieldOverrides) : [];
  const showAddress = !preset || !template;
  const canOAuth = Boolean(preset?.oauth && oauthReady.includes(preset.oauth));
  const keyPath = Boolean(preset && preset.status === 'ready');
  const signInName = preset?.oauth === 'google' ? 'Google' : (preset?.name || '').replace(/ (Page|bot|channel|site)$/i, '');
  const fieldsFilled = fields.every((f) => (fieldVals[f.key] || '').trim());

  function labelsFor(keys: string[]) {
    return keys.map((k) => fields.find((f) => f.key === k)?.label || k).join(', ');
  }

  async function signIn() {
    if (!preset) return;
    const url = template ? fillTemplate(template, fieldVals) : '';
    const missing = unfilledParts(url);
    if (missing.length) {
      setError(`Fill in ${labelsFor(missing)} first.`);
      return;
    }
    setError(null);
    setBusy('oauth');
    try {
      const j = await call({ action: 'oauth_start', entryId: preset.id, url });
      if (!j?.url) throw new Error('Could not start sign-in.');
      window.location.href = j.url;
    } catch (e: any) {
      setError(String(e?.message || e));
      setBusy(null);
    }
  }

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
        <h2 className={styles.connH}>Connect your tools</h2>
        <p className={styles.connMuted}>Pick a service to set it up. Your crew can only read from connectors for now.</p>
        <div className={styles.ciSearchRow}>
          <input className={styles.ciSearch} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Paystack, Shopify, YouTube…" aria-label="Search connectors" />
        </div>
        <div className={styles.ciChips} role="tablist" aria-label="Connector categories">
          {[{ id: 'all', label: 'All' }, { id: 'africa', label: 'Built for Africa' }, ...CONNECTOR_CATEGORIES].map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={cat === c.id ? styles.ciChipOn : ''} onClick={() => setCat(c.id as typeof cat)}>
              {c.label}
            </button>
          ))}
        </div>
        {soonNote && <p className={styles.ciSoonNote}>{soonNote}</p>}
        <div className={styles.ciGrid}>
          {shown.map((e) => (
            <button key={e.id} type="button" className={`${styles.ciCard} ${!isConnectable(e, oauthReady) ? styles.ciCardSoon : ''} ${preset?.id === e.id ? styles.ciCardOn : ''}`} onClick={() => pick(e)}>
              <ConnectorIcon entry={e} />
              <span className={styles.ciText}>
                <strong>{e.name}</strong>
                <span>{e.blurb}</span>
              </span>
              {!isConnectable(e, oauthReady) && <span className={styles.ciSoon}>Soon</span>}
              {e.native === 'mosell' && moSell?.linked && <span className={styles.ciLinked}>Connected</span>}
            </button>
          ))}
          {shown.length === 0 && <p className={styles.connMuted}>Nothing matches. Try “Any JSON API” or “Any MCP server”.</p>}
        </div>
      </section>

      <section className={styles.connSection}>
        <h2 className={styles.connH}>Your connectors</h2>
        {!available && <p className={styles.connWarn}>Connectors need database update 0044 before they can be saved.</p>}
        {moSell?.linked && (
          <div className={styles.connRow}>
            <ConnectorIcon entry={CONNECTOR_CATALOG.find((x) => x.id === 'mosell')} size={32} />
            <div className={styles.connInfo}>
              <strong>
                <span className={`${styles.connDot} ${styles.connDotOk}`} aria-hidden /> mo-sell
              </strong>
              <span>Linked store{moSell.storeUrl ? ` · ${moSell.storeUrl.replace(/^https?:\/\//, '')}` : ''}</span>
            </div>
          </div>
        )}
        {loading ? (
          <p className={styles.connMuted}>Loading…</p>
        ) : list.length === 0 ? (
          <p className={styles.connMuted}>No connectors yet. Add your website first so your crew can keep an eye on it.</p>
        ) : (
          <ul className={styles.connList}>
            {list.map((c) => (
              <li key={c.id} className={styles.connRow}>
                <ConnectorIcon entry={catalogFor(c)} size={32} />
                <div className={styles.connInfo}>
                  <strong>
                    <span className={`${styles.connDot} ${c.status === 'ok' ? styles.connDotOk : styles.connDotBad}`} aria-hidden /> {c.name}
                  </strong>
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

      <form ref={formRef} className={styles.connForm} onSubmit={add}>
        {preset ? (
          <div className={styles.ciPresetHead}>
            <ConnectorIcon entry={preset} size={40} />
            <div>
              <h2 className={styles.connH}>Connect {preset.name}</h2>
              {preset.help && (!canOAuth || useKey) && <p className={styles.connMuted}>{preset.help}</p>}
              {canOAuth && !useKey && <p className={styles.connMuted}>Sign in with {signInName} and approve read access. Busmo never sees your password.</p>}
            </div>
            <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => setPreset(null)}>
              Custom
            </button>
          </div>
        ) : (
          <>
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
          </>
        )}

        {showAddress && (
          <label className={styles.connField}>
            <span>{preset?.addressLabel || 'Address'}</span>
            <input
              value={form.url}
              onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
              placeholder={form.kind === 'website' ? 'yourshop.com' : form.kind === 'rss' ? 'yourblog.com/feed' : form.kind === 'api' ? 'api.example.com/v1/orders' : 'https://mcp.example.com/mcp'}
              inputMode="url"
              autoCapitalize="none"
              required
            />
          </label>
        )}

        {fields.map((f) => (
          <label key={f.key} className={styles.connField}>
            <span>{f.label}</span>
            <input
              value={fieldVals[f.key] || ''}
              onChange={(e) => setFieldVals((v) => ({ ...v, [f.key]: e.target.value }))}
              placeholder={f.placeholder}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
            />
            {f.hint && <small className={styles.ciFieldHint}>{f.hint}</small>}
          </label>
        ))}

        {!preset && (
          <label className={styles.connField}>
            <span>Name (optional)</span>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. My shop" />
          </label>
        )}

        {canOAuth && !useKey ? (
          <>
            {error && <p className={styles.connErr}>{error}</p>}
            <button type="button" className={`${styles.btnSm} ${styles.btnPrimary} ${styles.connSubmit} ${styles.ciOauthBtn}`} onClick={signIn} disabled={busy === 'oauth' || !available || !fieldsFilled}>
              {busy === 'oauth' ? 'Opening…' : `Connect with ${signInName}`}
            </button>
            {keyPath && preset?.keyLabel && (
              <button type="button" className={styles.ciSwitch} onClick={() => setUseKey(true)}>
                Use an API key instead
              </button>
            )}
          </>
        ) : (
          <>
            {showToken && (!preset || preset.kind === 'api' || preset.kind === 'mcp') && (
              <>
                <label className={styles.connField}>
                  <span>{preset?.keyLabel || (form.kind === 'mcp' ? 'Access token (optional)' : 'API key (optional)')}</span>
                  <input type="password" value={form.token} onChange={(e) => setForm((f) => ({ ...f, token: e.target.value }))} autoComplete="off" />
                </label>
                {!preset && form.kind === 'api' && (
                  <label className={styles.connField}>
                    <span>Key header (optional, default Authorization)</span>
                    <input value={form.headerName} onChange={(e) => setForm((f) => ({ ...f, headerName: e.target.value }))} placeholder="X-API-Key" />
                  </label>
                )}
                <p className={styles.connMuted}>Keys are encrypted and never shown again. Your crew can only read; anything that changes data is blocked.</p>
              </>
            )}
            {error && <p className={styles.connErr}>{error}</p>}
            <button
              type="submit"
              className={`${styles.btnSm} ${styles.btnPrimary} ${styles.connSubmit}`}
              disabled={busy === 'add' || !available || (showAddress ? !form.url.trim() : !fieldsFilled)}
            >
              {busy === 'add' ? 'Connecting…' : 'Connect'}
            </button>
            {canOAuth && (
              <button type="button" className={styles.ciSwitch} onClick={() => setUseKey(false)}>
                Sign in with {signInName} instead
              </button>
            )}
          </>
        )}
      </form>
    </div>
  );
}
