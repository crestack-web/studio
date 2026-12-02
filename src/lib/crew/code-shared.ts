/**
 * Crew coding agent: shared, dependency-free helpers (unit-testable).
 */

export const MAX_STEPS = 30;
export const MAX_FILES_CHANGED = 40;
export const MAX_WRITE_BYTES = 200_000;
export const MAX_READ_CHARS = 40_000;

export type AgentEvent =
  | { type: 'step'; text: string }
  | { type: 'note'; text: string }
  | { type: 'file'; path: string; action: 'write' | 'delete' }
  | {
      type: 'done';
      summary: string;
      files: string[];
      branch: string | null;
      base: string;
      commitSha: string | null;
      commitUrl: string | null;
      prUrl: string | null;
      partial: boolean;
      steps: number;
    }
  | { type: 'error'; message: string };

/** Paths the agent may never write (secrets, CI, vendored or VCS internals). */
export function isBlockedPath(path: string): string | null {
  const p = path.replace(/^\/+/, '');
  if (!p || p.includes('..') || p.includes('\\')) return 'That path is not allowed.';
  if (/(^|\/)\.git(\/|$)/.test(p) || /(^|\/)node_modules\//.test(p)) return 'Crew cannot edit .git or node_modules.';
  if (/(^|\/)\.env(\.|$)/i.test(p) && !/\.env\.example$/i.test(p)) return 'Crew never writes .env files. Put secrets in your hosting settings.';
  if (/\.(pem|key|p12|pfx)$/i.test(p) || /(^|\/)id_(rsa|ed25519)/.test(p)) return 'Crew never writes keys or certificates.';
  if (/^\.github\/workflows\//.test(p)) return 'Crew does not change CI workflows. Edit those yourself.';
  return null;
}

/** Strip anything that looks like a token from text shown to users or logs. */
export function redact(text: string): string {
  return String(text)
    .replace(/github_pat_[A-Za-z0-9_]{10,}/g, '[token]')
    .replace(/gh[pousr]_[A-Za-z0-9]{10,}/g, '[token]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, 'Bearer [token]');
}

export function branchNameFor(task: string, now = new Date()): string {
  const slug =
    task
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .split('-')
      .slice(0, 5)
      .join('-') || 'change';
  const stamp = now.toISOString().slice(0, 16).replace(/[-:T]/g, '');
  return `crew/${slug}-${stamp}`;
}

/** Friendly one-line status for each tool call. */
export function stepText(name: string, args: any): string {
  const path = typeof args?.path === 'string' ? args.path : '';
  switch (name) {
    case 'list_files':
      return args?.path_prefix ? `Looking around ${args.path_prefix}` : 'Looking around the repo';
    case 'read_file':
      return `Reading ${path}`;
    case 'search_code':
      return `Searching for "${String(args?.query || '').slice(0, 40)}"`;
    case 'write_file':
      return `Editing ${path}`;
    case 'delete_file':
      return `Removing ${path}`;
    case 'finish':
      return 'Wrapping up';
    default:
      return 'Working';
  }
}

export const AGENT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'List file paths in the repository, optionally under a folder prefix.',
      parameters: {
        type: 'object',
        properties: { path_prefix: { type: 'string', description: 'Folder prefix such as "src/app/". Omit for the whole repo.' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read the full contents of a file (includes your earlier edits in this run).',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_code',
      description: "Search the repository's default branch for text. Returns matching file paths.",
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Create or fully replace a file. Always pass the COMPLETE new file contents, never a partial snippet or diff.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, content: { type: 'string' } },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_file',
      description: 'Delete a file.',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'finish',
      description: 'Call once when the task is complete (or you cannot proceed). Your changes are then committed to a branch.',
      parameters: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'What you changed and why, plus anything the owner must do next.' },
          commit_message: { type: 'string', description: 'Short commit message in the imperative mood.' },
        },
        required: ['summary', 'commit_message'],
      },
    },
  },
];
