/**
 * Crew coding agent. Works on a GitHub repository through the REST API:
 * explores and reads files, edits them in a working set, then commits all
 * changes atomically to a new branch and (optionally) opens a pull request.
 * It never pushes to the default branch. The owner's GitHub token is used
 * only for this request and is never stored or logged.
 *
 * Model: Mistral (Devstral, then Codestral, then Mistral Large) with tool calling.
 */
import { getMistralClient, FLAGSHIP_MODEL } from '@/ai/mistral';
import {
  AGENT_TOOLS,
  MAX_STEPS,
  MAX_FILES_CHANGED,
  MAX_WRITE_BYTES,
  MAX_READ_CHARS,
  isBlockedPath,
  branchNameFor,
  stepText,
  redact,
  type AgentEvent,
} from './code-shared';

const MODELS = ['devstral-medium-latest', 'codestral-latest', FLAGSHIP_MODEL];

type GH = (method: string, path: string, body?: unknown) => Promise<{ status: number; json: any }>;

function makeGh(token: string): GH {
  return async (method, path, body) => {
    const res = await fetch(`https://api.github.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'busmo-crew-coder',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      /* empty */
    }
    return { status: res.status, json };
  };
}

function fail(step: string, r: { status: number; json: any }): Error {
  if (r.status === 401) return new Error('GitHub rejected the token. Check it has not expired.');
  if (r.status === 403 || r.status === 404)
    return new Error(`GitHub refused to ${step}. Check the token can access this repo with Contents (read and write) and Pull requests (read and write).`);
  return new Error(redact(`GitHub could not ${step}${r.json?.message ? `: ${String(r.json.message).slice(0, 160)}` : ''}.`));
}

const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');

export async function runCodeAgent(opts: {
  token: string;
  owner: string;
  repo: string;
  task: string;
  base?: string;
  continueBranch?: string;
  openPr: boolean;
  deadline: number;
  emit: (e: AgentEvent) => void;
}) {
  const { owner, repo, task, emit } = opts;
  if (!process.env.MISTRAL_API_KEY) throw new Error('The AI service is not configured.');
  const gh = makeGh(opts.token);

  emit({ type: 'step', text: `Opening ${owner}/${repo}` });
  const info = await gh('GET', `/repos/${owner}/${repo}`);
  if (info.status !== 200) throw fail('open the repo', info);
  if (info.json?.permissions && !info.json.permissions.push) throw new Error('This token can read the repo but cannot push to it.');
  const prBase: string = opts.base || info.json.default_branch || 'main';
  const workBranch = opts.continueBranch || null;
  const readRef = workBranch || prBase;

  const ref = await gh('GET', `/repos/${owner}/${repo}/git/ref/heads/${enc(readRef)}`);
  if (ref.status !== 200) throw fail(`find the branch "${readRef}"`, ref);
  const headSha: string = ref.json.object.sha;

  const treeRes = await gh('GET', `/repos/${owner}/${repo}/git/trees/${headSha}?recursive=1`);
  if (treeRes.status !== 200) throw fail('list the files', treeRes);
  const allPaths: string[] = (treeRes.json.tree || [])
    .filter((t: any) => t.type === 'blob' && !/(^|\/)(node_modules|\.git|dist|build|\.next)\//.test(t.path))
    .map((t: any) => t.path);

  const staged = new Map<string, string | null>(); // path -> content (null = delete)

  async function readFile(path: string): Promise<string> {
    if (staged.has(path)) {
      const v = staged.get(path);
      return v === null ? '(deleted in this run)' : (v as string);
    }
    const r = await gh('GET', `/repos/${owner}/${repo}/contents/${enc(path)}?ref=${encodeURIComponent(readRef)}`);
    if (r.status === 404) return 'File not found.';
    if (r.status !== 200) throw fail(`read ${path}`, r);
    if (Array.isArray(r.json)) return `That is a folder with: ${r.json.map((x: any) => x.name).join(', ')}`;
    if (r.json.encoding !== 'base64' || typeof r.json.content !== 'string') return 'This file is too large or not text.';
    const text = Buffer.from(r.json.content, 'base64').toString('utf8');
    return text.length > MAX_READ_CHARS ? `${text.slice(0, MAX_READ_CHARS)}\n\n[truncated: file is ${text.length} characters]` : text;
  }

  async function runTool(name: string, args: any): Promise<string> {
    switch (name) {
      case 'list_files': {
        const prefix = typeof args?.path_prefix === 'string' ? args.path_prefix.replace(/^\/+/, '') : '';
        const hits = [...new Set([...allPaths, ...[...staged.keys()].filter((k) => staged.get(k) !== null)])]
          .filter((p) => p.startsWith(prefix))
          .slice(0, 400);
        return hits.length ? hits.join('\n') : 'No files there.';
      }
      case 'read_file':
        return readFile(String(args?.path || '').replace(/^\/+/, ''));
      case 'search_code': {
        const q = String(args?.query || '').slice(0, 120);
        if (!q) return 'Empty query.';
        const r = await gh('GET', `/search/code?q=${encodeURIComponent(`${q} repo:${owner}/${repo}`)}&per_page=20`);
        if (r.status !== 200) return 'Search is unavailable right now; use list_files and read_file instead.';
        const items = (r.json.items || []).map((i: any) => i.path);
        return items.length ? `Matches on the default branch:\n${items.join('\n')}` : 'No matches on the default branch.';
      }
      case 'write_file': {
        const path = String(args?.path || '').replace(/^\/+/, '');
        const blocked = isBlockedPath(path);
        if (blocked) return `Not written: ${blocked}`;
        const content = String(args?.content ?? '');
        if (Buffer.byteLength(content) > MAX_WRITE_BYTES) return 'Not written: file is too large (200 KB limit).';
        if (!staged.has(path) && staged.size >= MAX_FILES_CHANGED) return `Not written: limit of ${MAX_FILES_CHANGED} changed files reached.`;
        staged.set(path, content);
        emit({ type: 'file', path, action: 'write' });
        return `Saved ${path} (${content.length} characters).`;
      }
      case 'delete_file': {
        const path = String(args?.path || '').replace(/^\/+/, '');
        const blocked = isBlockedPath(path);
        if (blocked) return `Not deleted: ${blocked}`;
        staged.set(path, null);
        emit({ type: 'file', path, action: 'delete' });
        return `Marked ${path} for deletion.`;
      }
      default:
        return 'Unknown tool.';
    }
  }

  const topLevel = [...new Set(allPaths.map((p) => p.split('/')[0]))].slice(0, 60).join(', ');
  const messages: any[] = [
    {
      role: 'system',
      content: [
        `You are Crew Coder, a senior software engineer working in the GitHub repository ${owner}/${repo} (branch ${readRef}).`,
        'Work like a careful professional:',
        '1. Explore first: list folders and read the files you need before editing. Match the existing code style, framework and conventions.',
        '2. Make focused, complete changes. When you write a file, send its FULL new contents.',
        '3. Never add secrets, API keys or tokens to code; use environment variables and say which ones are needed.',
        '4. You cannot run code, installs or tests. Re-read your edits for mistakes (imports, types, syntax) instead.',
        '5. When done, call finish with a clear summary for a non-technical owner and a short commit message.',
        `The repo has ${allPaths.length} files. Top-level entries: ${topLevel}.`,
      ].join('\n'),
    },
    { role: 'user', content: opts.continueBranch ? `Continue working on this (your earlier changes are already on this branch):\n${task}` : task },
  ];

  const mistral = getMistralClient();
  let model: string | null = null;
  let steps = 0;
  let finished: { summary: string; commit: string } | null = null;

  async function complete() {
    const tryModels = model ? [model] : MODELS;
    let lastErr: any = null;
    for (const m of tryModels) {
      try {
        const res: any = await mistral.chat.complete({ model: m, messages, tools: AGENT_TOOLS as any, toolChoice: 'auto', temperature: 0.2, maxTokens: 8000 } as any);
        model = m;
        return res?.choices?.[0]?.message;
      } catch (e: any) {
        lastErr = e;
      }
    }
    throw new Error(redact(`The AI could not respond (${lastErr?.message || 'unknown error'}).`));
  }

  emit({ type: 'step', text: 'Planning' });
  while (steps < MAX_STEPS && Date.now() < opts.deadline && !finished) {
    const msg = await complete();
    if (!msg) break;
    const calls: any[] = msg.toolCalls || msg.tool_calls || [];
    const text = typeof msg.content === 'string' ? msg.content : Array.isArray(msg.content) ? msg.content.map((c: any) => c?.text || '').join('') : '';
    messages.push({ role: 'assistant', content: text || '', toolCalls: calls.length ? calls : undefined });
    if (text.trim() && !calls.length) {
      // Model answered without tools: treat as final summary.
      finished = { summary: text.trim(), commit: `Crew: ${task.slice(0, 60)}` };
      break;
    }
    if (text.trim()) emit({ type: 'note', text: text.trim().slice(0, 300) });
    for (const call of calls) {
      steps++;
      const name = call.function?.name || '';
      let args: any = {};
      try {
        args = typeof call.function?.arguments === 'string' ? JSON.parse(call.function.arguments || '{}') : call.function?.arguments || {};
      } catch {
        args = {};
      }
      if (name === 'finish') {
        finished = { summary: String(args.summary || 'Done.'), commit: String(args.commit_message || `Crew: ${task.slice(0, 60)}`).slice(0, 120) };
        messages.push({ role: 'tool', name, toolCallId: call.id, content: 'OK' });
        break;
      }
      emit({ type: 'step', text: stepText(name, args) });
      let out: string;
      try {
        out = await runTool(name, args);
      } catch (e: any) {
        out = redact(`Error: ${e?.message || 'failed'}`);
      }
      messages.push({ role: 'tool', name, toolCallId: call.id, content: out });
    }
  }

  const partial = !finished;
  const files = [...staged.keys()];
  let branch: string | null = workBranch;
  let commitSha: string | null = null;
  let commitUrl: string | null = null;
  let prUrl: string | null = null;

  if (files.length) {
    emit({ type: 'step', text: `Committing ${files.length} file${files.length > 1 ? 's' : ''}` });
    if (!branch) {
      branch = branchNameFor(task);
      const mk = await gh('POST', `/repos/${owner}/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: headSha });
      if (mk.status !== 201) throw fail('create a branch', mk);
    }
    const parent = await gh('GET', `/repos/${owner}/${repo}/git/commits/${headSha}`);
    if (parent.status !== 200) throw fail('read the latest commit', parent);
    const tree = await gh('POST', `/repos/${owner}/${repo}/git/trees`, {
      base_tree: parent.json.tree.sha,
      tree: files.map((p) =>
        staged.get(p) === null
          ? { path: p, mode: '100644', type: 'blob', sha: null }
          : { path: p, mode: '100644', type: 'blob', content: staged.get(p) }
      ),
    });
    if (tree.status !== 201) throw fail('save the files', tree);
    const message = `${finished?.commit || `Crew: work in progress on "${task.slice(0, 50)}"`}\n\nMade by Busmo Crew Coder.`;
    const commit = await gh('POST', `/repos/${owner}/${repo}/git/commits`, { message, tree: tree.json.sha, parents: [headSha] });
    if (commit.status !== 201) throw fail('create the commit', commit);
    commitSha = commit.json.sha;
    const upd = await gh('PATCH', `/repos/${owner}/${repo}/git/refs/heads/${enc(branch)}`, { sha: commitSha });
    if (upd.status !== 200) throw fail('update the branch', upd);
    commitUrl = `https://github.com/${owner}/${repo}/commit/${commitSha}`;

    if (opts.openPr) {
      const body = `${finished?.summary || 'Work in progress by Busmo Crew Coder.'}\n\n**Files changed**\n${files.map((f) => `- \`${f}\`${staged.get(f) === null ? ' (deleted)' : ''}`).join('\n')}\n\n_Opened by Busmo Crew Coder. Review before merging; the code was not run or tested._`;
      const pr = await gh('POST', `/repos/${owner}/${repo}/pulls`, {
        title: (finished?.commit || `Crew: ${task}`).slice(0, 120),
        head: branch,
        base: prBase,
        body,
      });
      if (pr.status === 201) prUrl = pr.json.html_url;
      else if (pr.status === 422) {
        const existing = await gh('GET', `/repos/${owner}/${repo}/pulls?head=${encodeURIComponent(`${owner}:${branch}`)}&state=open`);
        prUrl = existing.json?.[0]?.html_url || null;
      }
    }
  }

  emit({
    type: 'done',
    summary: finished?.summary || `Paused after ${steps} steps${files.length ? '; changes so far are committed to the branch' : ''}. Continue to keep going.`,
    files,
    branch,
    base: prBase,
    commitSha,
    commitUrl,
    prUrl,
    partial,
    steps,
  });
}
