'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from './Crew.module.css';
import type { CrewSite } from '@/lib/crew/sites-shared';
import CodePanel from './CodePanel';
import SiteStudio from './SiteStudio';
import GitHubMark from './GitHubMark';

type GetToken = () => Promise<string | null | undefined>;

const IDEAS = [
  'A simple price list page for my shop with WhatsApp order buttons',
  'A daily expense tracker that saves on my phone',
  'A booking request page for my salon with services and opening hours',
  'A habit tracker for my morning routine',
];

export default function AppsPanel({ getToken, avatar }: { getToken: GetToken; avatar: string }) {
  const [mode, setMode] = useState<'code' | 'quick'>('quick');
  const [sites, setSites] = useState<CrewSite[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState<CrewSite | null>(null);
  const [prompt, setPrompt] = useState('');
  const [slug, setSlug] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ghOpen, setGhOpen] = useState(false);
  const [ghRepo, setGhRepo] = useState('');
  const [ghToken, setGhToken] = useState('');
  const [ghPages, setGhPages] = useState(true);
  const [ghResult, setGhResult] = useState<{ repoUrl: string; pagesUrl: string | null; note: string | null } | null>(null);

  async function pushGithub() {
    if (!current) return;
    setError(null);
    setBusy('github');
    try {
      const j = await api({
        method: 'POST',
        body: { action: 'site_push_github', id: current.id, repo: ghRepo || current.slug || current.title, token: ghToken, pages: ghPages },
      });
      setGhResult({ repoUrl: j.repoUrl, pagesUrl: j.pagesUrl, note: j.note });
      setGhToken('');
      setGhOpen(false);
      await load();
    } catch (e: any) {
      setError(e?.message);
    } finally {
      setGhToken('');
      setBusy(null);
    }
  }

  const api = useCallback(
    async (init?: { method?: string; body?: any; query?: string }) => {
      const t = await getToken();
      const res = await fetch(`/api/crew${init?.query ? `?${init.query}` : ''}`, {
        method: init?.method || 'GET',
        headers: { Authorization: `Bearer ${t || ''}`, ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
        body: init?.body ? JSON.stringify(init.body) : undefined,
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Something went wrong');
      return json;
    },
    [getToken]
  );

  const load = useCallback(async () => {
    try {
      const j = await api({ query: 'view=sites' });
      setAvailable(Boolean(j.available));
      setSites(j.sites || []);
    } catch (e: any) {
      setError(e?.message);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  async function open(id: string) {
    setError(null);
    setBusy('open');
    try {
      const j = await api({ query: `view=site&id=${encodeURIComponent(id)}` });
      setCurrent(j.site);
      setSlug(j.site.slug || '');
      setPrompt('');
    } catch (e: any) {
      setError(e?.message);
    } finally {
      setBusy(null);
    }
  }

  async function build() {
    if (!prompt.trim()) return;
    setError(null);
    setBusy('build');
    try {
      const j = await api({ method: 'POST', body: { action: 'site_generate', id: current?.id, prompt } });
      setCurrent(j.site);
      setPrompt('');
      await load();
    } catch (e: any) {
      setError(e?.message);
    } finally {
      setBusy(null);
    }
  }

  async function act(action: 'site_publish' | 'site_unpublish' | 'site_delete') {
    if (!current) return;
    if (action === 'site_delete' && !window.confirm(`Delete "${current.title}"? Its link will stop working.`)) return;
    setError(null);
    setBusy(action);
    try {
      const j = await api({ method: 'POST', body: { action, id: current.id, slug } });
      if (action === 'site_delete') setCurrent(null);
      else if (action === 'site_publish') setCurrent({ ...current, ...j.site });
      else setCurrent({ ...current, published: false });
      await load();
    } catch (e: any) {
      setError(e?.message);
    } finally {
      setBusy(null);
    }
  }

  const link = current?.published && current.slug ? `${typeof window !== 'undefined' ? window.location.origin : ''}/s/${current.slug}` : '';

  return (
    <div className={styles.apps}>
      <header className={styles.hHead}>
        <h1 className={styles.hTitle} style={{ fontSize: 26 }}>
          Build
        </h1>
        <p className={styles.hSub}>
          {mode === 'code'
            ? 'Crew Coder works in your GitHub repos like a developer: it reads the code, makes changes, and opens a pull request.'
            : 'Describe a simple app or web page. Your crew builds it, you preview it, then share it with a link.'}
        </p>
      </header>

      <div className={styles.seg} role="tablist" aria-label="Build mode">
        <button type="button" role="tab" aria-selected={mode === 'quick'} className={`${styles.segBtn} ${mode === 'quick' ? styles.segOn : ''}`} onClick={() => setMode('quick')}>
          Apps & sites
        </button>
        <button type="button" role="tab" aria-selected={mode === 'code'} className={`${styles.segBtn} ${mode === 'code' ? styles.segOn : ''}`} onClick={() => setMode('code')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <GitHubMark size={14} /> Code on GitHub
          </span>
        </button>
      </div>

      {mode === 'code' && <CodePanel getToken={getToken} avatar={avatar} />}

      {mode === 'quick' && (
      <>

      {!loading && !available && (
        <p className={styles.panelEmpty}>The app builder needs database update 0042 before it can be used.</p>
      )}

      {available && (
        <>
          {current && (
            <div className={styles.appsBar}>
              <button type="button" className={styles.pLink} onClick={() => setCurrent(null)}>
                ← All apps
              </button>
              <strong>{current.title}</strong>
              <span className={styles.meta}>v{current.version}</span>
            </div>
          )}

          <form
            className={styles.hAsk}
            onSubmit={(e) => {
              e.preventDefault();
              void build();
            }}
          >
            <img src={avatar} alt="" style={{ width: 28, height: 28, objectFit: 'contain' }} />
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={current ? 'Describe a change, e.g. "make the buttons green"' : 'What should your app do?'}
              disabled={busy === 'build'}
              aria-label="Describe your app"
            />
            <button type="submit" className={styles.sendBtn} disabled={!prompt.trim() || busy === 'build'} aria-label={current ? 'Update app' : 'Build app'}>
              →
            </button>
          </form>

          {busy === 'build' && (
            <div className={styles.thinkLine} role="status" style={{ alignSelf: 'flex-start' }}>
              <span className={styles.thinkOrb} aria-hidden />
              <span className={`${styles.thinkText} ${styles.thinkShimmer}`}>{current ? 'Updating your app' : 'Building your app'}</span>
            </div>
          )}

          {!current && (
            <div className={styles.hIdeas}>
              {IDEAS.map((q) => (
                <button key={q} type="button" className={styles.hIdea} onClick={() => setPrompt(q)}>
                  {q}
                </button>
              ))}
            </div>
          )}

          {error && <p className={styles.idError}>{error}</p>}

          {current?.html && (
            <>
              <SiteStudio
                html={current.html}
                title={current.title}
                version={current.version}
                link={link || undefined}
                slug={current.slug}
                building={busy === 'build'}
              />
              <div className={styles.appsPublish}>
                {current.published && link ? (
                  <>
                    <a href={link} target="_blank" rel="noopener noreferrer" className={styles.appsLink}>
                      {link.replace(/^https?:\/\//, '')}
                    </a>
                    <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => navigator.clipboard?.writeText(link)}>
                      Copy link
                    </button>
                    <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} disabled={!!busy} onClick={() => act('site_unpublish')}>
                      Unpublish
                    </button>
                  </>
                ) : (
                  <>
                    <span className={styles.meta}>busmo.io/s/</span>
                    <input className={styles.renameInput} value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="my-shop" aria-label="Link name" style={{ maxWidth: 180 }} />
                    <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} disabled={!!busy || !slug.trim()} onClick={() => act('site_publish')}>
                      {busy === 'site_publish' ? 'Publishing…' : 'Publish'}
                    </button>
                  </>
                )}
                <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} disabled={!!busy} onClick={() => act('site_delete')} style={{ marginLeft: 'auto' }}>
                  Delete
                </button>
              </div>
              <div className={styles.appsPublish}>
                <button
                  type="button"
                  className={`${styles.btnSm} ${styles.btnGhost}`}
                  onClick={() => {
                    setGhOpen(!ghOpen);
                    setGhRepo((current.github_repo || current.slug || current.title || '').replace(/[^A-Za-z0-9._/-]+/g, '-'));
                  }}
                  disabled={!!busy}
                >
                  <GitHubMark size={14} /> {current.github_repo ? 'Push update to GitHub' : 'Push to GitHub'}
                </button>
                {current.github_repo && (
                  <a className={styles.appsLink} href={`https://github.com/${current.github_repo}`} target="_blank" rel="noopener noreferrer">
                    <GitHubMark size={13} /> github.com/{current.github_repo}
                  </a>
                )}
              </div>
              {ghOpen && (
                <form
                  className={styles.ghForm}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void pushGithub();
                  }}
                >
                  <label className={styles.idLabel}>
                    Repository (name or owner/name)
                    <input className={styles.renameInput} value={ghRepo} onChange={(e) => setGhRepo(e.target.value)} placeholder="my-app" />
                  </label>
                  <label className={styles.idLabel}>
                    GitHub token
                    <input
                      className={styles.renameInput}
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={ghToken}
                      onChange={(e) => setGhToken(e.target.value)}
                      placeholder="github_pat_…"
                    />
                  </label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                    <input type="checkbox" checked={ghPages} onChange={(e) => setGhPages(e.target.checked)} />
                    Make the repo public and host it free on GitHub Pages
                  </label>
                  <p className={styles.meta}>
                    Create a fine-grained token at github.com/settings/personal-access-tokens with Contents (read and write),
                    Administration (read and write, to create the repo) and Pages (read and write). We use it once for this push
                    and never save it.
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="submit" className={`${styles.btnSm} ${styles.btnPrimary}`} disabled={!!busy || !ghToken.trim() || !ghRepo.trim()}>
                      <GitHubMark size={14} /> {busy === 'github' ? 'Pushing…' : 'Push code'}
                    </button>
                    <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => { setGhOpen(false); setGhToken(''); }}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              {ghResult && (
                <div className={styles.ghDone}>
                  Pushed to{' '}
                  <a href={ghResult.repoUrl} target="_blank" rel="noopener noreferrer" className={styles.appsLink}>
                    {ghResult.repoUrl.replace('https://', '')}
                  </a>
                  {ghResult.pagesUrl && (
                    <>
                      {' '}· live on{' '}
                      <a href={ghResult.pagesUrl} target="_blank" rel="noopener noreferrer" className={styles.appsLink}>
                        {ghResult.pagesUrl.replace('https://', '')}
                      </a>
                    </>
                  )}
                  {ghResult.note && <div className={styles.meta}>{ghResult.note}</div>}
                </div>
              )}
              <p className={styles.meta}>
                Apps run in your browser and save data on the device. They have no server, database, login or payments yet.
              </p>
            </>
          )}

          {!current && sites.length > 0 && (
            <section>
              <div className={styles.hLabel}>Your apps</div>
              {sites.map((s) => (
                <button key={s.id} type="button" className={styles.appsItem} onClick={() => open(s.id)} disabled={busy === 'open'}>
                  <strong>{s.title}</strong>
                  <span className={styles.meta}>{s.published && s.slug ? `Live at /s/${s.slug}` : 'Draft'}</span>
                </button>
              ))}
            </section>
          )}
        </>
      )}
      </>
      )}
    </div>
  );
}
