'use client';

/**
 * Crew Coder UI: connect GitHub, pick a repo, describe the work, watch the
 * agent explore and edit, then review the pull request. The GitHub token is
 * kept only in this browser tab's session storage and sent per request.
 */
import GitHubMark from './GitHubMark';
import { useEffect, useRef, useState } from 'react';
import styles from './Crew.module.css';

type GetToken = () => Promise<string | null | undefined>;
type Repo = { full_name: string; default_branch: string; private: boolean };
type Result = {
  summary: string;
  files: string[];
  branch: string | null;
  base: string;
  commitSha: string | null;
  commitUrl: string | null;
  prUrl: string | null;
  partial: boolean;
  steps: number;
};

const TOKEN_KEY = 'busmo_crew_gh_token';

async function gh(token: string, path: string) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  const json = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, json };
}

export default function CodePanel({ getToken, avatar }: { getToken: GetToken; avatar: string }) {
  const [token, setToken] = useState('');
  const [tokenDraft, setTokenDraft] = useState('');
  const [login, setLogin] = useState<string | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [repo, setRepo] = useState('');
  const [base, setBase] = useState('');
  const [task, setTask] = useState('');
  const [openPr, setOpenPr] = useState(true);
  const [running, setRunning] = useState(false);
  const [now, setNow] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [ci, setCi] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  async function connect(t: string) {
    setError(null);
    const me = await gh(t, '/user');
    if (!me.ok) {
      setError(me.status === 401 ? 'GitHub rejected that token.' : 'Could not reach GitHub with that token.');
      return;
    }
    setToken(t);
    setLogin(me.json.login);
    try {
      sessionStorage.setItem(TOKEN_KEY, t);
    } catch {
      /* ignore */
    }
    const list = await gh(t, '/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member');
    if (list.ok && Array.isArray(list.json)) {
      setRepos(list.json.map((r: any) => ({ full_name: r.full_name, default_branch: r.default_branch, private: r.private })));
    }
  }

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(TOKEN_KEY);
      if (saved) void connect(saved);
    } catch {
      /* ignore */
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function disconnect() {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
    setToken('');
    setLogin(null);
    setRepos([]);
    setRepo('');
    setResult(null);
  }

  async function run(request: string, continueBranch?: string) {
    if (!repo || !request.trim() || running) return;
    setRunning(true);
    setError(null);
    setCi(null);
    setLog([]);
    setFiles([]);
    setNow('Starting');
    if (!continueBranch) setResult(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const auth = await getToken();
      const res = await fetch('/api/crew/code', {
        method: 'POST',
        headers: { Authorization: `Bearer ${auth || ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, repo, base: continueBranch ? result?.base : base || undefined, task: request, openPr, continueBranch }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Could not start the coding agent.');
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          let e: any;
          try {
            e = JSON.parse(line);
          } catch {
            continue;
          }
          if (e.type === 'step') {
            setNow(e.text);
            setLog((l) => [...l, e.text]);
          } else if (e.type === 'note') {
            setLog((l) => [...l, `Note: ${e.text}`]);
          } else if (e.type === 'file') {
            setFiles((f) => (f.includes(e.path) ? f : [...f, e.path]));
          } else if (e.type === 'done') {
            setResult(e as Result);
            setTask('');
          } else if (e.type === 'error') {
            setError(e.message);
          }
        }
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') setError(e?.message || 'Something went wrong.');
    } finally {
      setRunning(false);
      setNow('');
      abortRef.current = null;
    }
  }

  async function checkCi() {
    if (!result?.commitSha) return;
    setCi('Checking…');
    const r = await gh(token, `/repos/${repo}/commits/${result.commitSha}/check-runs`);
    if (!r.ok) {
      setCi('Could not read checks for this commit.');
      return;
    }
    const runs: any[] = r.json.check_runs || [];
    if (!runs.length) {
      setCi('No automated checks are set up for this repo.');
      return;
    }
    const pending = runs.filter((x) => x.status !== 'completed').length;
    const failed = runs.filter((x) => x.conclusion && !['success', 'neutral', 'skipped'].includes(x.conclusion)).length;
    setCi(pending ? `${pending} of ${runs.length} checks still running.` : failed ? `${failed} of ${runs.length} checks failed.` : `All ${runs.length} checks passed.`);
  }

  if (!login) {
    return (
      <div className={styles.ghForm}>
        <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <GitHubMark size={16} /> Connect GitHub
        </strong>
        <p className={styles.meta}>
          Crew Coder works in your GitHub repositories: it reads the code, makes the changes, and opens a pull request for you to
          review. Create a fine-grained token at github.com/settings/personal-access-tokens with access to the repos you want, and
          Contents and Pull requests set to read and write. It stays in this browser tab only and is never saved on our servers.
        </p>
        <input
          className={styles.renameInput}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={tokenDraft}
          onChange={(e) => setTokenDraft(e.target.value)}
          placeholder="github_pat_…"
          aria-label="GitHub token"
        />
        {error && <p className={styles.idError}>{error}</p>}
        <div>
          <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} disabled={!tokenDraft.trim()} onClick={() => connect(tokenDraft.trim()).then(() => setTokenDraft(''))}>
            Connect
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.codeWrap}>
      <div className={styles.codeBar}>
        <span className={styles.meta}>
          <GitHubMark size={14} /> GitHub: <strong>{login}</strong>
        </span>
        <button type="button" className={styles.pLink} onClick={disconnect}>
          Disconnect
        </button>
      </div>

      <div className={styles.rtGrid}>
        <label className={styles.idLabel}>
          Repository
          <select
            className={styles.renameInput}
            value={repo}
            onChange={(e) => {
              setRepo(e.target.value);
              setBase(repos.find((r) => r.full_name === e.target.value)?.default_branch || '');
              setResult(null);
            }}
          >
            <option value="">Choose a repo…</option>
            {repos.map((r) => (
              <option key={r.full_name} value={r.full_name}>
                {r.full_name}
                {r.private ? ' (private)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.idLabel}>
          Base branch
          <input className={styles.renameInput} value={base} onChange={(e) => setBase(e.target.value)} placeholder="main" />
        </label>
      </div>

      {!result && (
        <form
          className={styles.codeAsk}
          onSubmit={(e) => {
            e.preventDefault();
            void run(task);
          }}
        >
          <textarea
            value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder={'What should Crew Coder build or change?\ne.g. "Add a contact page with a WhatsApp button and link it from the navbar"'}
            disabled={running || !repo}
            aria-label="Describe the coding task"
          />
          <div className={styles.tBar}>
            <label className={styles.rtCheck}>
              <input type="checkbox" checked={openPr} onChange={(e) => setOpenPr(e.target.checked)} />
              Open a pull request
            </label>
            <button type="submit" className={`${styles.btnSm} ${styles.btnPrimary}`} disabled={running || !repo || task.trim().length < 5}>
              Start
            </button>
          </div>
        </form>
      )}

      {running && (
        <div className={styles.codeRun}>
          <div className={styles.thinkLine} role="status">
            <img src={avatar} alt="" style={{ width: 22, height: 22, objectFit: 'contain' }} />
            <span key={now} className={`${styles.thinkText} ${styles.thinkShimmer}`}>
              {now || 'Working'}
            </span>
          </div>
          {files.length > 0 && <div className={styles.meta}>Changed so far: {files.length} file{files.length > 1 ? 's' : ''}</div>}
          <button type="button" className={styles.pLink} onClick={() => abortRef.current?.abort()}>
            Stop watching
          </button>
        </div>
      )}

      {error && <p className={styles.idError}>{error}</p>}

      {result && (
        <div className={styles.codeResult}>
          <div className={styles.tkHead}>
            <strong>{result.partial ? 'Paused' : result.files.length ? 'Changes ready for review' : 'No changes made'}</strong>
            <span className={`${styles.tkPill} ${result.partial ? styles.tkNeeds : styles.tkDone}`}>
              {result.steps} steps
            </span>
          </div>
          <p className={styles.tkDetail} style={{ WebkitLineClamp: 'unset' as any, display: 'block' }}>
            {result.summary}
          </p>
          {result.files.length > 0 && (
            <ul className={styles.codeFiles}>
              {result.files.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
          <div className={styles.rtLinks}>
            {result.prUrl && (
              <a href={result.prUrl} target="_blank" rel="noopener noreferrer">
                Open pull request
              </a>
            )}
            {result.branch && (
              <a href={`https://github.com/${repo}/tree/${result.branch}`} target="_blank" rel="noopener noreferrer">
                View branch
              </a>
            )}
            {result.commitSha && (
              <button type="button" onClick={checkCi}>
                Check tests
              </button>
            )}
            <button type="button" onClick={() => setShowLog((v) => !v)}>
              {showLog ? 'Hide steps' : 'Show steps'}
            </button>
            <button type="button" onClick={() => setResult(null)}>
              New task
            </button>
          </div>
          {ci && <div className={styles.meta}>{ci}</div>}
          {showLog && (
            <ol className={styles.codeLog}>
              {log.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ol>
          )}
          {result.branch && (
            <form
              className={styles.codeAsk}
              onSubmit={(e) => {
                e.preventDefault();
                void run(task || 'Continue where you left off and finish the task.', result.branch || undefined);
              }}
            >
              <textarea
                value={task}
                onChange={(e) => setTask(e.target.value)}
                placeholder={result.partial ? 'Press Continue, or add instructions…' : 'Ask for changes, e.g. "make the header sticky"'}
                disabled={running}
                aria-label="Follow-up"
              />
              <div className={styles.tBar}>
                <span className={styles.meta}>Works on the same branch{result.prUrl ? ' and pull request' : ''}.</span>
                <button type="submit" className={`${styles.btnSm} ${styles.btnPrimary}`} disabled={running}>
                  {result.partial && !task.trim() ? 'Continue' : 'Send'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <p className={styles.meta}>
        Crew Coder edits code and opens pull requests; it never changes your main branch directly, never touches .env files or CI
        workflows, and cannot run or test code yet. Review every pull request before merging.
      </p>
    </div>
  );
}
