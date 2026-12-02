/**
 * Crew web tools: shared, dependency-free helpers (server, client and tests).
 */

export function normalizeUrl(input: string): string | null {
  let s = String(input || '').trim().replace(/[)\].,;]+$/, '');
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') && !u.hostname.includes(':')) return null;
    if (u.username || u.password) return null;
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

export function blockedHostname(host: string): boolean {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  return (
    !h ||
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.home.arpa')
  );
}

/** True for loopback, private, link-local, CGNAT, multicast and reserved addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!v) return true;
  if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
  if (v.includes(':')) {
    return v === '::' || v === '::1' || /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v);
  }
  const p = v.split('.').map((n) => Number(n));
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
export function decodeEntities(s: string): string {
  return String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+|#39);/gi, (m, code: string) => {
    const c = code.toLowerCase();
    if (ENTITIES[c]) return ENTITIES[c];
    if (c.startsWith('#x')) return String.fromCodePoint(parseInt(c.slice(2), 16) || 32);
    if (c.startsWith('#')) return String.fromCodePoint(parseInt(c.slice(1), 10) || 32);
    return m;
  });
}

export function htmlToText(html: string, max = 8000): string {
  return decodeEntities(
    String(html || '')
      .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function metaContent(html: string, attr: 'name' | 'property', key: string): string {
  const re = new RegExp(`<meta[^>]*${attr}=["']${key}["'][^>]*>`, 'i');
  const tag = re.exec(html)?.[0] || '';
  return decodeEntities(/content=["']([^"']*)["']/i.exec(tag)?.[1] || '').trim();
}

export type HtmlSignals = {
  title: string;
  description: string;
  viewport: boolean;
  lang: string;
  h1Count: number;
  ogImage: boolean;
  noindex: boolean;
  canonical: string;
  imagesMissingAlt: number;
  links: string[];
};

export function parseHtmlSignals(html: string, baseUrl: string): HtmlSignals {
  const h = String(html || '');
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1] || '').replace(/\s+/g, ' ').trim();
  const imgs = h.match(/<img\b[^>]*>/gi) || [];
  const base = (() => {
    try {
      return new URL(baseUrl);
    } catch {
      return null;
    }
  })();
  const links: string[] = [];
  const seen = new Set<string>();
  for (const m of h.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    const raw = m[1].trim();
    if (!raw || /^(mailto:|tel:|javascript:|data:)/i.test(raw) || !base) continue;
    try {
      const u = new URL(raw, base);
      if (u.origin !== base.origin) continue;
      u.hash = '';
      const s = u.toString();
      if (!seen.has(s) && s !== base.toString()) {
        seen.add(s);
        links.push(s);
      }
    } catch {
      /* skip */
    }
  }
  return {
    title,
    description: metaContent(h, 'name', 'description'),
    viewport: /<meta[^>]*name=["']viewport["']/i.test(h),
    lang: /<html[^>]*\slang=["']([^"']+)["']/i.exec(h)?.[1] || '',
    h1Count: (h.match(/<h1\b/gi) || []).length,
    ogImage: Boolean(metaContent(h, 'property', 'og:image')),
    noindex: /noindex/i.test(metaContent(h, 'name', 'robots')),
    canonical: /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i.exec(h)?.[1] || '',
    imagesMissingAlt: imgs.filter((t) => !/\salt=["'][^"']+["']/i.test(t)).length,
    links,
  };
}

export type SiteReport = {
  url: string;
  finalUrl: string;
  reachable: boolean;
  status: number;
  ms: number;
  https: boolean;
  redirects: number;
  bytes: number;
  error?: string;
  signals?: HtmlSignals;
  robotsTxt: boolean;
  sitemap: boolean;
  security: { hsts: boolean; csp: boolean; frameOptions: boolean };
  linksChecked: number;
  brokenLinks: Array<{ url: string; status: number }>;
};

export function siteIssues(r: SiteReport): string[] {
  const out: string[] = [];
  if (!r.reachable) return [`Site did not load${r.error ? ` (${r.error})` : ''}.`];
  if (r.status >= 400) out.push(`Home page returns an error (HTTP ${r.status}).`);
  if (!r.https) out.push('Not on HTTPS: browsers mark it "Not secure".');
  if (r.ms > 3000) out.push(`Slow first load (${(r.ms / 1000).toFixed(1)}s). Aim for under 2s.`);
  if (r.bytes > 900_000) out.push(`Heavy page HTML (${Math.round(r.bytes / 1024)} KB).`);
  if (r.redirects > 2) out.push(`${r.redirects} redirects before the page loads.`);
  const s = r.signals;
  if (s) {
    if (!s.title) out.push('Missing page title.');
    else if (s.title.length > 65) out.push('Page title is long (over 65 characters) and may be cut off in search results.');
    if (!s.description) out.push('Missing meta description (the text search engines show under your link).');
    if (!s.viewport) out.push('No mobile viewport tag: the site may look tiny on phones.');
    if (s.h1Count === 0) out.push('No main heading (H1) on the page.');
    if (s.h1Count > 1) out.push(`${s.h1Count} main headings (H1); one is best.`);
    if (!s.ogImage) out.push('No share image (og:image) for WhatsApp, Facebook and X previews.');
    if (s.noindex) out.push('Page is set to "noindex": search engines will not list it.');
    if (s.imagesMissingAlt > 0) out.push(`${s.imagesMissingAlt} image(s) without alt text.`);
    if (!s.lang) out.push('Page language is not set.');
  }
  if (!r.robotsTxt) out.push('No robots.txt.');
  if (!r.sitemap) out.push('No sitemap.xml.');
  if (r.https && !r.security.hsts) out.push('No HSTS security header.');
  if (r.brokenLinks.length) out.push(`${r.brokenLinks.length} broken link(s) out of ${r.linksChecked} checked.`);
  return out;
}

export function formatSiteReport(r: SiteReport): string {
  const issues = siteIssues(r);
  const lines = [
    `Site check: ${r.finalUrl || r.url}`,
    r.reachable
      ? `Status HTTP ${r.status} · loaded in ${(r.ms / 1000).toFixed(2)}s · ${Math.round(r.bytes / 1024)} KB HTML · ${r.https ? 'HTTPS' : 'no HTTPS'} · ${r.redirects} redirect(s)`
      : `Not reachable: ${r.error || 'unknown error'}`,
  ];
  if (r.signals) {
    lines.push(`Title: ${r.signals.title || '(none)'}`);
    lines.push(`Description: ${r.signals.description || '(none)'}`);
  }
  lines.push(`Links checked: ${r.linksChecked}${r.brokenLinks.length ? ` · broken: ${r.brokenLinks.map((b) => `${b.url} (${b.status || 'failed'})`).join(', ')}` : ' · none broken'}`);
  lines.push(issues.length ? `Issues:\n${issues.map((i) => `- ${i}`).join('\n')}` : 'Issues: none found in this basic check.');
  return lines.join('\n');
}

/** Split chat text into plain text, images and links for safe rendering. */
export type RichPart =
  | { type: 'text'; text: string }
  | { type: 'image'; alt: string; url: string }
  | { type: 'link'; text: string; url: string }
  | { type: 'doc'; id: string; title: string };
export function splitRich(text: string): RichPart[] {
  const parts: RichPart[] = [];
  const re = /\[\[doc:([0-9a-f-]{36})\|([^\]]{1,160})\]\]|!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  const src = String(text || '');
  while ((m = re.exec(src))) {
    if (m.index > last) parts.push({ type: 'text', text: src.slice(last, m.index) });
    if (m[1]) parts.push({ type: 'doc', id: m[1], title: m[2] });
    else if (m[4]) parts.push({ type: 'image', alt: m[3] || 'Image', url: m[4] });
    else parts.push({ type: 'link', text: m[5], url: m[6] });
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push({ type: 'text', text: src.slice(last) });
  return parts;
}
