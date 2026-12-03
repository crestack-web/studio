/**
 * Crew connectors (server). Website, RSS feed, read-only JSON API and MCP server.
 * Tokens are encrypted with AES-256-GCM (key from CREW_CONNECTOR_KEY, else derived
 * from the Supabase service key) and never leave the server.
 * Crew can only read: MCP tools that change data are blocked until approvals exist.
 */
import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { getMoSellAdmin, isMoSellAdminConfigured } from '@/lib/mo-sell-admin-client';
import { OAUTH_PROVIDERS, oauthReadyIds, oauthTokenRequest } from './oauth-providers';
import { assertPublicUrl, safeFetch, checkSite } from './web';
import { normalizeUrl, formatSiteReport } from './web-shared';
import {
  isReadOnlyTool,
  cleanConnectorName,
  parseFeed,
  type ConnectorKind,
  type PublicConnector,
} from './connectors-shared';

const KINDS: ConnectorKind[] = ['website', 'rss', 'api', 'mcp'];
const MAX_CONNECTORS = 20;

function cryptoKey(): Buffer {
  const base = process.env.CREW_CONNECTOR_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!base) throw new Error('Connector encryption key is not configured.');
  return crypto.createHash('sha256').update(`busmo-crew-connectors:${base}`).digest();
}
function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', cryptoKey(), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
/** Sealed, tamper-proof state for sign-in round trips (URL-safe). */
export function sealState(obj: unknown): string {
  return encrypt(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function openState(s: string): any {
  try {
    const b = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decrypt(b + '='.repeat((4 - (b.length % 4)) % 4)));
  } catch {
    return null;
  }
}
function decrypt(enc: string | null): string {
  if (!enc) return '';
  const buf = Buffer.from(enc, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', cryptoKey(), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
}

type Row = {
  id: string;
  business_id: string;
  kind: ConnectorKind;
  name: string;
  url: string;
  header_name: string | null;
  secret_enc: string | null;
  settings: any;
  status: string;
  status_detail: string | null;
  created_at: string;
};

function toPublic(r: Row): PublicConnector {
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    url: r.url,
    hasSecret: Boolean(r.secret_enc),
    status: r.status,
    statusDetail: r.status_detail || '',
    tools: Array.isArray(r.settings?.tools) ? r.settings.tools.map((t: any) => String(t.name || t)).slice(0, 60) : [],
    createdAt: r.created_at,
    account: r.settings?.oauth?.account || undefined,
    oauth: r.settings?.oauth?.provider || undefined,
  };
}

async function rows(businessId: string): Promise<{ available: boolean; rows: Row[] }> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_connectors')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: true });
  if (error) {
    console.warn('[crew] connectors', error.message);
    return { available: false, rows: [] };
  }
  return { available: true, rows: (data || []) as Row[] };
}

export async function listConnectors(businessId: string) {
  const [r, link] = await Promise.all([rows(businessId), moSellLink(businessId)]);
  return {
    available: r.available,
    connectors: r.rows.map(toPublic),
    moSell: { linked: link.linked, storeUrl: link.storeUrl, linkedAt: link.linkedAt, connectUrl: link.connectUrl },
    oauthReady: oauthReadyIds(),
  };
}

/** Save (or replace) a connector created through "Sign in with…". */
export async function saveOAuthConnector(
  businessId: string,
  userId: string,
  input: {
    name: string;
    url: string;
    token: string;
    headerName: string | null;
    extra: Record<string, string>;
    oauth: { provider: string; refresh: string; expiresIn: number; account: string };
  }
) {
  const url = normalizeUrl(input.url);
  if (!url) throw new Error('The service address is not valid.');
  await assertPublicUrl(url);
  const existing = await rows(businessId);
  if (!existing.available) throw new Error('Connectors need database update 0044.');
  const dup = existing.rows.find((r) => r.settings?.oauth?.provider === input.oauth.provider && r.url === url);
  if (!dup && existing.rows.length >= MAX_CONNECTORS) throw new Error(`You can add up to ${MAX_CONNECTORS} connectors.`);
  let status = 'ok';
  let detail = '';
  try {
    const p = await probe('api', { url, token: input.token, headerName: input.headerName, query: null, extra: input.extra });
    status = p.status;
    detail = p.detail;
  } catch (e: any) {
    status = 'error';
    detail = scrub(String(e?.message || 'First check failed'), input.token).slice(0, 200);
  }
  const name = cleanConnectorName(input.oauth.account ? `${input.name} (${input.oauth.account})` : input.name, url);
  const record = {
    kind: 'api' as ConnectorKind,
    name,
    url,
    header_name: input.headerName,
    secret_enc: encrypt(input.token),
    settings: {
      auth: { query: null, extra: input.extra },
      oauth: {
        provider: input.oauth.provider,
        account: input.oauth.account || null,
        refresh_enc: input.oauth.refresh ? encrypt(input.oauth.refresh) : null,
        expires_at: input.oauth.expiresIn ? new Date(Date.now() + input.oauth.expiresIn * 1000).toISOString() : null,
      },
    },
    status,
    status_detail: detail,
  };
  const admin = getSupabaseAdmin();
  const { error } = dup
    ? await admin.from('crew_connectors').update({ ...record, updated_at: new Date().toISOString() }).eq('id', dup.id)
    : await admin.from('crew_connectors').insert({ ...record, business_id: businessId, created_by: userId });
  if (error) throw new Error(error.message);
  return { name, status, detail };
}

/** Refresh a signed-in connector's access token shortly before it expires. */
async function freshConn(r: Row): Promise<Conn> {
  const c = connOf(r);
  const o = r.settings?.oauth;
  if (!o?.provider || !o.expires_at || !o.refresh_enc) return c;
  if (Date.parse(o.expires_at) > Date.now() + 60_000) return c;
  const p = OAUTH_PROVIDERS[o.provider];
  if (!p) return c;
  try {
    const j = await oauthTokenRequest(p, { grant_type: 'refresh_token', refresh_token: decrypt(o.refresh_enc) });
    const token = String(j.access_token || '');
    if (!token) return c;
    const settings = {
      ...r.settings,
      oauth: {
        ...o,
        refresh_enc: j.refresh_token ? encrypt(String(j.refresh_token)) : o.refresh_enc,
        expires_at: j.expires_in ? new Date(Date.now() + Number(j.expires_in) * 1000).toISOString() : null,
      },
    };
    const secret_enc = encrypt(token);
    await getSupabaseAdmin().from('crew_connectors').update({ secret_enc, settings, updated_at: new Date().toISOString() }).eq('id', r.id);
    r.secret_enc = secret_enc;
    r.settings = settings;
    return { ...c, token };
  } catch {
    return c;
  }
}

// ---------- MCP (Streamable HTTP) ----------
type Conn = { url: string; token: string; headerName?: string | null; query?: string | null; extra?: Record<string, string> };

const HAS_KEY_SLOT = /\{key\}|%7Bkey%7D/i;

/** Where the key goes: a {key} slot in the address (e.g. Telegram), a query parameter, or a header. */
function requestUrl(c: Conn): string {
  const base = c.url.replace(/\{now\}|%7Bnow%7D/gi, encodeURIComponent(new Date().toISOString()));
  if (HAS_KEY_SLOT.test(base)) return base.replace(/\{key\}|%7Bkey%7D/gi, encodeURIComponent(c.token || ''));
  if (c.query && c.token) {
    const u = new URL(base);
    u.searchParams.set(c.query, c.token);
    return u.toString();
  }
  return c.url;
}

function authHeaders(c: Conn): Record<string, string> {
  const extra = { ...(c.extra || {}) };
  if (!c.token || HAS_KEY_SLOT.test(c.url) || c.query) return extra;
  const name = c.headerName || 'Authorization';
  return { ...extra, [name]: name.toLowerCase() === 'authorization' && !/^(bearer|basic|token)\s/i.test(c.token) ? `Bearer ${c.token}` : c.token };
}

/** Never let a key travel back in an error message. */
function scrub(msg: string, token: string): string {
  let out = String(msg || '');
  if (token && token.length > 3) out = out.split(token).join('•••').split(encodeURIComponent(token)).join('•••');
  return out;
}

// ---------- mo-sell (uses Busmo's existing mo-sell link) ----------
const MO_SELL_APP_URL = (process.env.MO_SELL_APP_URL || process.env.NEXT_PUBLIC_MO_SELL_APP_URL || 'https://mo-sell.store').replace(/\/$/, '');

export async function moSellLink(businessId: string) {
  const connectUrl = `${MO_SELL_APP_URL}/dashboard/settings?connectFromBusmo=1&busmoBusinessId=${encodeURIComponent(businessId)}`;
  try {
    const { data } = await getSupabaseAdmin()
      .from('businesses')
      .select('mo_sell_business_id, mo_sell_store_url, mo_sell_linked_at')
      .eq('id', businessId)
      .maybeSingle();
    const d: any = data || {};
    return { linked: Boolean(d.mo_sell_business_id), storeUrl: (d.mo_sell_store_url as string) || null, linkedAt: (d.mo_sell_linked_at as string) || null, connectUrl, moSellId: (d.mo_sell_business_id as string) || null };
  } catch {
    return { linked: false, storeUrl: null, linkedAt: null, connectUrl, moSellId: null };
  }
}

async function moSellSummary(businessId: string): Promise<string> {
  const link = await moSellLink(businessId);
  if (!link.linked || !link.moSellId) return 'mo-sell is not connected yet. The owner can connect it in Tools & connectors.';
  if (!isMoSellAdminConfigured()) return 'mo-sell is linked, but the server is missing its mo-sell access settings, so the store cannot be read yet.';
  const ms = getMoSellAdmin();
  const since30 = new Date(Date.now() - 30 * 864e5).toISOString();
  const [orders, orders30, products] = await Promise.all([
    ms.from('storeOrders').select('orderNumber, customerName, total, status, paymentStatus, createdAt').eq('businessId', link.moSellId).order('createdAt', { ascending: false }).limit(15),
    ms.from('storeOrders').select('total, netAmount').eq('businessId', link.moSellId).gte('createdAt', since30).limit(2000),
    ms.from('storeProducts').select('id', { count: 'exact', head: true }).eq('businessId', link.moSellId),
  ]);
  const o30 = (orders30.data || []) as any[];
  const total = (xs: number[]) => xs.reduce((s, n) => s + (Number.isFinite(n) ? n : 0), 0);
  const fmt = (n: number) => Math.round(n).toLocaleString('en-NG');
  const recent = ((orders.data || []) as any[]).map(
    (o) => `- #${o.orderNumber || '?'} ${o.customerName || 'Customer'}: ${fmt(Number(o.total || 0))} (${o.status || 'new'}, ${o.paymentStatus || 'unpaid'}) ${String(o.createdAt || '').slice(0, 10)}`
  );
  return [
    `mo-sell store${link.storeUrl ? ` (${link.storeUrl})` : ''}`,
    `Last 30 days: ${o30.length} orders, ${fmt(total(o30.map((o) => Number(o.total || 0))))} in sales, ${fmt(total(o30.map((o) => Number(o.netAmount ?? o.total ?? 0))))} after fees.`,
    `Products listed: ${products.count ?? 'unknown'}.`,
    recent.length ? `Recent orders:\n${recent.join('\n')}` : 'No orders yet.',
  ].join('\n');
}

async function mcpCall(c: Conn, session: string | null, id: number | null, method: string, params: any) {
  const body: any = { jsonrpc: '2.0', method, params };
  if (id !== null) body.id = id;
  const r = await safeFetch(c.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-06-18',
      ...(session ? { 'Mcp-Session-Id': session } : {}),
      ...authHeaders(c),
    },
    body: JSON.stringify(body),
    timeoutMs: 25000,
    maxBytes: 2_000_000,
  });
  const nextSession = r.res.headers.get('mcp-session-id') || session;
  if (id === null) return { result: null, session: nextSession };
  if (r.res.status === 401 || r.res.status === 403) throw new Error('The MCP server rejected the token.');
  if (r.res.status >= 400) throw new Error(`The MCP server returned HTTP ${r.res.status}.`);
  let msg: any = null;
  if (/event-stream/i.test(r.res.headers.get('content-type') || '')) {
    for (const line of r.text.split('\n')) {
      if (!line.startsWith('data:')) continue;
      try {
        const m = JSON.parse(line.slice(5).trim());
        if (m?.id === id) msg = m;
      } catch {
        /* skip */
      }
    }
  } else {
    try {
      msg = JSON.parse(r.text);
    } catch {
      msg = null;
    }
  }
  if (!msg) throw new Error('The MCP server sent a reply Busmo could not read.');
  if (msg.error) throw new Error(`MCP error: ${String(msg.error.message || msg.error.code || 'unknown').slice(0, 200)}`);
  return { result: msg.result, session: nextSession };
}

async function mcpOpen(c: Conn): Promise<string | null> {
  const init = await mcpCall(c, null, 1, 'initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'Busmo Crew', version: '1.0.0' },
  });
  await mcpCall(c, init.session, null, 'notifications/initialized', {}).catch(() => null);
  return init.session;
}

async function mcpTools(c: Conn) {
  const session = await mcpOpen(c);
  const { result } = await mcpCall(c, session, 2, 'tools/list', {});
  const tools = Array.isArray(result?.tools) ? result.tools : [];
  return tools.slice(0, 100).map((t: any) => ({
    name: String(t.name || ''),
    description: String(t.description || '').slice(0, 300),
    readOnly: isReadOnlyTool(t),
    inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object' },
  }));
}

async function mcpRun(c: Conn, tool: string, args: any): Promise<string> {
  const session = await mcpOpen(c);
  const { result } = await mcpCall(c, session, 3, 'tools/call', { name: tool, arguments: args && typeof args === 'object' ? args : {} });
  const parts = Array.isArray(result?.content) ? result.content : [];
  const text = parts
    .map((p: any) => (p?.type === 'text' ? String(p.text || '') : p?.type === 'resource' ? String(p.resource?.text || '') : ''))
    .filter(Boolean)
    .join('\n');
  return (result?.isError ? 'The tool reported an error: ' : '') + (text || JSON.stringify(result?.structuredContent || result || {})).slice(0, 8000);
}

// ---------- test / add / remove ----------
async function probe(kind: ConnectorKind, c: Conn): Promise<{ status: string; detail: string; settings: any }> {
  if (kind === 'website') {
    const r = await safeFetch(c.url, { timeoutMs: 12000, maxBytes: 200_000 });
    return { status: r.res.status < 400 ? 'ok' : 'error', detail: `HTTP ${r.res.status} in ${(r.ms / 1000).toFixed(1)}s`, settings: {} };
  }
  if (kind === 'rss') {
    const r = await safeFetch(c.url, { timeoutMs: 12000, maxBytes: 1_000_000 });
    const items = parseFeed(r.text, 50);
    if (!items.length) throw new Error('No posts found. Is this an RSS or Atom feed address?');
    return { status: 'ok', detail: `${items.length} posts`, settings: {} };
  }
  if (kind === 'api') {
    const r = await safeFetch(requestUrl(c), { headers: { Accept: 'application/json', ...authHeaders(c) }, timeoutMs: 12000, maxBytes: 500_000 }).catch((e: any) => {
      throw new Error(scrub(e?.message || 'Could not reach the API.', c.token));
    });
    if (r.res.status === 401 || r.res.status === 403) throw new Error('The API rejected the key.');
    let said = '';
    try {
      const j = JSON.parse(r.text);
      if (j && j.ok === false) said = String(j.error || 'not allowed');
    } catch {
      /* not JSON */
    }
    if (said) throw new Error(`The service said: ${scrub(said, c.token)}.`);
    return { status: r.res.status < 400 ? 'ok' : 'error', detail: `HTTP ${r.res.status}`, settings: {} };
  }
  const tools = await mcpTools(c);
  const readable = tools.filter((t: any) => t.readOnly).length;
  return {
    status: 'ok',
    detail: `${tools.length} tools (${readable} your crew can use)`,
    settings: { tools: tools.map((t: any) => ({ name: t.name, description: t.description, readOnly: t.readOnly })) },
  };
}

export async function addConnector(
  businessId: string,
  userId: string,
  input: { kind?: string; name?: string; url?: string; token?: string; headerName?: string; queryParam?: string; extraHeaders?: Record<string, string> }
) {
  const kind = String(input.kind || '') as ConnectorKind;
  if (!KINDS.includes(kind)) throw new Error('Choose a connector type.');
  const url = normalizeUrl(String(input.url || ''));
  if (!url) throw new Error('Enter a valid web address.');
  await assertPublicUrl(url);
  const existing = await rows(businessId);
  if (!existing.available) throw new Error('Connectors need database update 0044.');
  if (existing.rows.length >= MAX_CONNECTORS) throw new Error(`You can add up to ${MAX_CONNECTORS} connectors.`);
  const token = String(input.token || '').trim().slice(0, 4000);
  const headerName = String(input.headerName || '').trim().replace(/[^A-Za-z0-9-]/g, '').slice(0, 60) || null;
  const query = String(input.queryParam || '').trim().replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 40) || null;
  const extra: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.extraHeaders && typeof input.extraHeaders === 'object' ? input.extraHeaders : {}).slice(0, 4)) {
    const name = String(k).replace(/[^A-Za-z0-9-]/g, '').slice(0, 60);
    if (name && !/^(host|cookie|authorization|content-length|connection|transfer-encoding)$/i.test(name)) extra[name] = String(v).replace(/[\r\n]/g, '').slice(0, 200);
  }
  const p = await probe(kind, { url, token, headerName, query, extra });
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_connectors').insert({
    business_id: businessId,
    kind,
    name: cleanConnectorName(String(input.name || ''), url),
    url,
    header_name: headerName,
    secret_enc: token ? encrypt(token) : null,
    settings: { ...p.settings, auth: { query, extra } },
    status: p.status,
    status_detail: p.detail,
    created_by: userId,
  });
  if (error) throw new Error(error.message);
  return listConnectors(businessId);
}

export async function deleteConnector(businessId: string, id: string) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_connectors').delete().eq('business_id', businessId).eq('id', id);
  if (error) throw new Error(error.message);
  return listConnectors(businessId);
}

function connOf(r: Row): Conn {
  return {
    url: r.url,
    token: decrypt(r.secret_enc),
    headerName: r.header_name,
    query: r.settings?.auth?.query || null,
    extra: r.settings?.auth?.extra && typeof r.settings.auth.extra === 'object' ? r.settings.auth.extra : {},
  };
}

export async function testConnector(businessId: string, id: string) {
  const { rows: all } = await rows(businessId);
  const r = all.find((x) => x.id === id);
  if (!r) throw new Error('Connector not found.');
  let status = 'ok';
  let detail = '';
  let settings = r.settings || {};
  try {
    const p = await probe(r.kind, r.kind === 'api' ? await freshConn(r) : connOf(r));
    status = p.status;
    detail = p.detail;
    if (r.kind === 'mcp') settings = { ...p.settings, auth: r.settings?.auth };
  } catch (e: any) {
    status = 'error';
    detail = scrub(String(e?.message || 'Failed'), connOf(r).token).slice(0, 200);
  }
  await getSupabaseAdmin()
    .from('crew_connectors')
    .update({ status, status_detail: detail, settings, updated_at: new Date().toISOString() })
    .eq('business_id', businessId)
    .eq('id', id);
  return listConnectors(businessId);
}

// ---------- used by the crew ----------
export async function connectorsForPrompt(businessId: string): Promise<string> {
  const [{ rows: all }, link] = await Promise.all([
    rows(businessId).catch(() => ({ rows: [] as Row[] })),
    moSellLink(businessId).catch(() => null),
  ]);
  const ms = link?.linked
    ? `- "mo-sell" (the owner's mo-sell store, linked${link.storeUrl ? ` ${link.storeUrl}` : ''}): use_connector with "mo-sell" for store orders and sales`
    : '';
  const lines = all.map((r) => {
    const tools = r.kind === 'mcp' && Array.isArray(r.settings?.tools)
      ? ` · tools: ${r.settings.tools.filter((t: any) => t.readOnly).map((t: any) => t.name).slice(0, 25).join(', ') || 'none readable'}`
      : '';
    return `- "${r.name}" (${r.kind}) ${r.url.replace(/\{key\}|%7Bkey%7D/gi, '…')}${tools}`;
  });
  return [ms, ...lines].filter(Boolean).join('\n');
}

export async function websiteConnectorUrl(businessId: string): Promise<string | null> {
  const { rows: all } = await rows(businessId).catch(() => ({ rows: [] as Row[] }));
  return all.find((r) => r.kind === 'website')?.url || null;
}

export async function runConnector(
  businessId: string,
  ref: string,
  opts: { tool?: string; args?: any } = {}
): Promise<string> {
  if (/^mo-?\s?sell\b/i.test(String(ref || '').trim())) return moSellSummary(businessId);
  const { rows: all } = await rows(businessId);
  const key = String(ref || '').toLowerCase().trim();
  const r = all.find((x) => x.id === ref) || all.find((x) => x.name.toLowerCase() === key) || all.find((x) => x.name.toLowerCase().includes(key));
  if (!r) return `No connector called "${ref}". Connected: ${all.map((x) => x.name).join(', ') || 'none yet'}.`;
  const c = r.kind === 'api' ? await freshConn(r) : connOf(r);
  if (r.kind === 'website') return formatSiteReport(await checkSite(r.url));
  if (r.kind === 'rss') {
    const page = await safeFetch(r.url, { timeoutMs: 12000, maxBytes: 1_000_000 });
    const items = parseFeed(page.text, 10);
    return items.length ? items.map((i) => `- ${i.title}${i.date ? ` (${i.date})` : ''} ${i.link}`).join('\n') : 'The feed has no posts.';
  }
  if (r.kind === 'api') {
    let page;
    try {
      page = await safeFetch(requestUrl(c), { headers: { Accept: 'application/json', ...authHeaders(c) }, timeoutMs: 15000, maxBytes: 1_000_000 });
    } catch (e: any) {
      return `Could not reach "${r.name}": ${scrub(e?.message || 'network error', c.token)}`;
    }
    if (page.res.status >= 400) return `The API returned HTTP ${page.res.status}.`;
    try {
      return JSON.stringify(JSON.parse(page.text), null, 1).slice(0, 8000);
    } catch {
      return page.text.slice(0, 8000);
    }
  }
  // MCP
  const tools = await mcpTools(c);
  if (!opts.tool) {
    return `Tools on "${r.name}":\n${tools
      .map((t: any) => `- ${t.name}${t.readOnly ? '' : ' (changes data: needs owner approval, not available yet)'}: ${t.description} | input: ${JSON.stringify(t.inputSchema).slice(0, 300)}`)
      .join('\n')}`.slice(0, 8000);
  }
  const tool = tools.find((t: any) => t.name === opts.tool);
  if (!tool) return `"${r.name}" has no tool called ${opts.tool}.`;
  if (!tool.readOnly) {
    return `${opts.tool} changes data in ${r.name}. Crew can only read from connectors for now, so tell the owner what you would do and let them do it.`;
  }
  return mcpRun(c, tool.name, opts.args);
}
