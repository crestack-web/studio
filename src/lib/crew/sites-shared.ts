/**
 * App builder helpers (dependency-free, unit-testable).
 * Apps are single self-contained HTML files. Published apps are served from
 * /s/<slug> with a CSP sandbox so they run in an isolated origin and cannot
 * read Busmo cookies or storage.
 */

export const MAX_SITES = 5;
export const MAX_HTML_BYTES = 150_000;
const RESERVED = new Set(['admin', 'api', 'app', 'busmo', 'crew', 'login', 'support', 'help', 'www', 'store', 'pay', 'billing', 'paystack']);

export type CrewSite = {
  id: string;
  title: string;
  prompt: string;
  html?: string;
  slug: string | null;
  published: boolean;
  version: number;
  updated_at?: string;
  github_repo?: string | null;
  github_pages_url?: string | null;
};

export function sanitizeSlug(raw: unknown): string {
  const slug = String(raw ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (slug.length < 3 || slug.length > 40) throw new Error('Use 3 to 40 letters, numbers or dashes for the link.');
  if (RESERVED.has(slug)) throw new Error('That link name is reserved. Try another.');
  return slug;
}

export function sanitizePrompt(raw: unknown): string {
  const text = String(raw ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  if (text.length < 8) throw new Error('Describe the app in a sentence or two.');
  if (text.length > 2000) throw new Error('Keep the description under 2,000 characters.');
  return text;
}

/** Pull a single HTML document out of a model reply. */
export function extractHtml(reply: string): string | null {
  const fenced = /```(?:html)?\s*([\s\S]*?)```/i.exec(reply);
  const body = (fenced ? fenced[1] : reply).trim();
  const start = body.search(/<!doctype html|<html/i);
  if (start < 0) return null;
  const end = body.toLowerCase().lastIndexOf('</html>');
  const html = end > start ? body.slice(start, end + 7) : body.slice(start);
  return html.length > 40 ? html : null;
}

export function titleFrom(html: string, fallback: string): string {
  const m = /<title>([^<]{1,80})<\/title>/i.exec(html);
  return (m?.[1] || fallback).trim().slice(0, 80) || 'My app';
}

/** Reasons an app can't be published (basic abuse guard; not full moderation). */
export function publishProblems(html: string): string[] {
  const issues: string[] = [];
  if (new TextEncoder().encode(html).length > MAX_HTML_BYTES) issues.push('The app is too large to publish.');
  if (/<input[^>]+type\s*=\s*["']?password/i.test(html)) issues.push('Published apps cannot ask for passwords.');
  if (/<form[^>]+action\s*=\s*["']?https?:/i.test(html)) issues.push('Published apps cannot send form data to other websites.');
  if (/card\s*number|cvv|bank\s*pin|bvn/i.test(html)) issues.push('Published apps cannot collect card, bank or BVN details.');
  return issues;
}

/** Small "Made with Busmo Crew" badge added to published pages. */
export function withBadge(html: string): string {
  const badge =
    '<a href="https://www.busmo.io/crew" target="_blank" rel="noopener" style="position:fixed;right:10px;bottom:10px;z-index:2147483647;' +
    'font:600 12px system-ui,sans-serif;padding:6px 10px;border-radius:999px;background:#0f766e;color:#fff;text-decoration:none;' +
    'box-shadow:0 4px 14px rgba(0,0,0,.18)">Made with Busmo Crew</a>';
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${badge}</body>`) : html + badge;
}

/** GitHub repo name rules (owner is taken from the token's account unless given). */
export function parseRepo(raw: unknown): { owner: string | null; name: string } {
  const text = String(raw ?? '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '');
  const parts = text.split('/').filter(Boolean);
  const name = (parts.length > 1 ? parts[1] : parts[0] || '').trim();
  const owner = parts.length > 1 ? parts[0].trim() : null;
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name) || name === '.' || name === '..') throw new Error('Use a repo name with letters, numbers, dots, dashes or underscores.');
  if (owner !== null && !/^[A-Za-z0-9-]{1,39}$/.test(owner)) throw new Error('That GitHub owner name looks wrong.');
  return { owner, name };
}

/** Only accept GitHub token formats; the token is used once and never stored. */
export function checkGithubToken(raw: unknown): string {
  const token = String(raw ?? '').trim();
  if (!/^(github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,})$/.test(token)) {
    throw new Error('Paste a GitHub personal access token (it starts with github_pat_ or ghp_).');
  }
  return token;
}

export function pagesUrl(owner: string, repo: string): string {
  const o = owner.toLowerCase();
  return repo.toLowerCase() === `${o}.github.io` ? `https://${o}.github.io/` : `https://${o}.github.io/${repo}/`;
}
