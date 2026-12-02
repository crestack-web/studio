/**
 * Crew web tools (server): SSRF-safe fetch, site checks and page reading.
 * Only public http(s) addresses are allowed; every redirect is re-checked.
 */
import dns from 'node:dns/promises';
import {
  blockedHostname,
  isPrivateAddress,
  normalizeUrl,
  parseHtmlSignals,
  htmlToText,
  type SiteReport,
} from './web-shared';

const UA = 'Mozilla/5.0 (compatible; BusmoCrewBot/1.0; +https://busmo.io/crew)';

export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only web addresses (http or https) are allowed.');
  if (u.username || u.password) throw new Error('Addresses with passwords are not allowed.');
  if (blockedHostname(u.hostname)) throw new Error('That address is not on the public internet.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const literal = /^[\d.]+$/.test(host) || host.includes(':');
  const addrs = literal ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error(`Couldn't find ${host}. Check the address.`);
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error('That address is not on the public internet.');
  return u;
}

async function readLimited(res: Response, maxBytes: number): Promise<{ text: string; bytes: number }> {
  if (!res.body) return { text: '', bytes: 0 };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      chunks.push(value.slice(0, Math.max(0, value.byteLength - (bytes - maxBytes))));
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
  }
  const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return { text: buf.toString('utf8'), bytes };
}

export type SafeFetchResult = { res: Response; finalUrl: string; redirects: number; ms: number; text: string; bytes: number };

export async function safeFetch(
  url: string,
  opts: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number; maxBytes?: number; read?: boolean } = {}
): Promise<SafeFetchResult> {
  let current = url;
  let redirects = 0;
  const started = Date.now();
  for (;;) {
    await assertPublicUrl(current);
    const res = await fetch(current, {
      method: opts.method || 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', ...(opts.headers || {}) },
      body: opts.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(opts.timeoutMs || 15000),
    });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      if (++redirects > 5) throw new Error('Too many redirects.');
      current = new URL(loc, current).toString();
      await res.body?.cancel().catch(() => undefined);
      continue;
    }
    const ms = Date.now() - started;
    if (opts.read === false) {
      await res.body?.cancel().catch(() => undefined);
      return { res, finalUrl: current, redirects, ms, text: '', bytes: 0 };
    }
    const { text, bytes } = await readLimited(res, opts.maxBytes || 1_500_000);
    return { res, finalUrl: current, redirects, ms, text, bytes };
  }
}

async function exists(url: string): Promise<boolean> {
  try {
    const r = await safeFetch(url, { timeoutMs: 6000, maxBytes: 20000 });
    return r.res.status >= 200 && r.res.status < 300;
  } catch {
    return false;
  }
}

async function linkStatus(url: string): Promise<number> {
  try {
    let r = await safeFetch(url, { method: 'HEAD', timeoutMs: 6000, read: false });
    if (r.res.status === 405 || r.res.status === 403) r = await safeFetch(url, { timeoutMs: 6000, maxBytes: 4000 });
    return r.res.status;
  } catch {
    return 0;
  }
}

export async function checkSite(input: string): Promise<SiteReport> {
  const url = normalizeUrl(input);
  if (!url) throw new Error('That does not look like a web address.');
  const empty: SiteReport = {
    url,
    finalUrl: url,
    reachable: false,
    status: 0,
    ms: 0,
    https: url.startsWith('https:'),
    redirects: 0,
    bytes: 0,
    robotsTxt: false,
    sitemap: false,
    security: { hsts: false, csp: false, frameOptions: false },
    linksChecked: 0,
    brokenLinks: [],
  };
  let page: SafeFetchResult;
  try {
    page = await safeFetch(url, { timeoutMs: 15000, maxBytes: 1_500_000 });
  } catch (e: any) {
    return { ...empty, error: e?.name === 'TimeoutError' ? 'timed out after 15s' : e?.message || 'failed to load' };
  }
  const origin = new URL(page.finalUrl).origin;
  const signals = /html/i.test(page.res.headers.get('content-type') || 'text/html') ? parseHtmlSignals(page.text, page.finalUrl) : undefined;
  const sample = (signals?.links || []).slice(0, 12);
  const [robotsTxt, sitemap, statuses] = await Promise.all([
    exists(`${origin}/robots.txt`),
    exists(`${origin}/sitemap.xml`),
    Promise.all(sample.map(async (l) => ({ url: l, status: await linkStatus(l) }))),
  ]);
  const h = page.res.headers;
  return {
    ...empty,
    finalUrl: page.finalUrl,
    reachable: true,
    status: page.res.status,
    ms: page.ms,
    https: page.finalUrl.startsWith('https:'),
    redirects: page.redirects,
    bytes: page.bytes,
    signals,
    robotsTxt,
    sitemap,
    security: {
      hsts: Boolean(h.get('strict-transport-security')),
      csp: Boolean(h.get('content-security-policy')),
      frameOptions: Boolean(h.get('x-frame-options')) || /frame-ancestors/i.test(h.get('content-security-policy') || ''),
    },
    linksChecked: sample.length,
    brokenLinks: statuses.filter((s) => s.status === 0 || s.status >= 400),
  };
}

export async function readPage(input: string): Promise<{ url: string; title: string; text: string }> {
  const url = normalizeUrl(input);
  if (!url) throw new Error('That does not look like a web address.');
  const page = await safeFetch(url, { timeoutMs: 15000, maxBytes: 2_000_000 });
  if (page.res.status >= 400) throw new Error(`The page returned HTTP ${page.res.status}.`);
  const type = page.res.headers.get('content-type') || '';
  if (/json/i.test(type)) return { url: page.finalUrl, title: '', text: page.text.slice(0, 8000) };
  if (!/html|text\/plain|xml/i.test(type)) throw new Error(`That link is a ${type || 'file'}, not a web page.`);
  const signals = parseHtmlSignals(page.text, page.finalUrl);
  return { url: page.finalUrl, title: signals.title, text: htmlToText(page.text, 8000) };
}
