import crypto from 'crypto';
import { CONNECTOR_CATALOG, unfilledParts } from './connector-catalog';
import { OAUTH_PROVIDERS, oauthClient, oauthScopes, oauthTokenRequest } from './oauth-providers';
import { openState, saveOAuthConnector, sealState } from './connectors';
import { normalizeUrl } from './web-shared';

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function oauthRedirectUri(origin: string) {
  return `${String(process.env.OAUTH_REDIRECT_ORIGIN || process.env.NEXT_PUBLIC_APP_URL || origin).replace(/\/$/, '')}/api/crew/oauth/callback`;
}

function templateHost(t: string) {
  return t.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].toLowerCase();
}

export async function startOAuth(businessId: string, userId: string, body: { entryId?: unknown; url?: unknown }, origin: string) {
  const entry = CONNECTOR_CATALOG.find((e) => e.id === String(body.entryId || ''));
  if (!entry?.oauth) throw new Error('This service does not support sign-in yet.');
  const p = OAUTH_PROVIDERS[entry.oauth];
  const client = p && oauthClient(p);
  if (!p || !client) throw new Error(`Sign-in with ${p?.name || entry.name} is not set up yet.`);
  const url = normalizeUrl(String(body.url || entry.url || ''));
  if (!url || unfilledParts(url).length) throw new Error('Fill in the details first.');
  const host = new URL(url).hostname.toLowerCase();
  let shop = '';
  if (p.id === 'shopify') {
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(host)) throw new Error('Enter your Shopify store name.');
    shop = host.replace(/\.myshopify\.com$/, '');
  } else if (entry.url && host !== templateHost(entry.url)) {
    throw new Error('That address does not belong to this service.');
  }
  const verifier = b64url(crypto.randomBytes(32));
  const redirect = oauthRedirectUri(origin);
  const state = sealState({ b: businessId, u: userId, e: entry.id, url, v: verifier, r: redirect, s: shop, x: Date.now() + 15 * 60 * 1000, n: b64url(crypto.randomBytes(6)) });
  const q = new URLSearchParams({ client_id: client.id, redirect_uri: redirect, response_type: 'code', state, ...(p.extraAuthorize || {}) });
  const scopes = oauthScopes(p, entry.oauthScopes);
  if (scopes.length) q.set('scope', scopes.join(p.scopeSep || ' '));
  if (p.pkce) {
    q.set('code_challenge', b64url(crypto.createHash('sha256').update(verifier).digest()));
    q.set('code_challenge_method', 'S256');
  }
  return { url: `${p.authorizeUrl.replace('{shop}', shop)}?${q.toString()}` };
}

async function getJson(url: string, token: string): Promise<any> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Where to send the owner back to (from the sealed state), if readable. */
export function stateAppOrigin(q: URLSearchParams): string | null {
  const st = openState(String(q.get('state') || ''));
  try {
    return st?.r ? new URL(String(st.r)).origin : null;
  } catch {
    return null;
  }
}

export async function finishOAuth(q: URLSearchParams) {
  const st = openState(String(q.get('state') || ''));
  if (!st || typeof st !== 'object' || Date.now() > Number(st.x)) throw new Error('This sign-in link expired. Try again.');
  if (q.get('error')) throw new Error(String(q.get('error_description') || 'Sign-in was cancelled.').slice(0, 200));
  const entry = CONNECTOR_CATALOG.find((e) => e.id === st.e);
  const p = entry?.oauth ? OAUTH_PROVIDERS[entry.oauth] : undefined;
  if (!entry || !p) throw new Error('Unknown service.');
  if (p.id === 'shopify' && q.get('shop') && q.get('shop') !== `${st.s}.myshopify.com`) throw new Error('That was a different Shopify store.');
  const code = q.get('code');
  if (!code) throw new Error('Sign-in did not finish.');
  const params: Record<string, string> = { grant_type: 'authorization_code', code, redirect_uri: String(st.r) };
  if (p.pkce) params.code_verifier = String(st.v);
  const j = await oauthTokenRequest(p, params, String(st.s || ''));
  const token = String(j.access_token || '');
  if (!token) throw new Error('No access was granted.');

  let url = String(st.url);
  const extra: Record<string, string> = { ...(p.extraHeaders || {}) };
  let account = '';
  if (p.id === 'quickbooks') {
    const realm = String(q.get('realmId') || '').replace(/[^0-9]/g, '');
    if (!realm) throw new Error('QuickBooks did not say which company was connected.');
    url = url.replace(/\{realmId\}|%7BrealmId%7D/gi, realm);
  }
  if (p.id === 'xero') {
    const list = await getJson('https://api.xero.com/connections', token);
    const t = Array.isArray(list) ? list[0] : null;
    if (!t?.tenantId) throw new Error('No Xero organisation was connected.');
    extra['xero-tenant-id'] = String(t.tenantId);
    account = String(t.tenantName || '');
  }
  if (p.id === 'google') account = String((await getJson('https://openidconnect.googleapis.com/v1/userinfo', token).catch(() => null))?.email || '');
  if (p.id === 'github') account = String((await getJson('https://api.github.com/user', token).catch(() => null))?.login || '');
  if (p.id === 'slack') account = String(j.team?.name || '');
  if (p.id === 'notion') account = String(j.workspace_name || '');
  if (p.id === 'shopify') account = `${st.s}.myshopify.com`;

  return saveOAuthConnector(String(st.b), String(st.u), {
    name: entry.name,
    url,
    token,
    headerName: p.headerName || null,
    extra,
    oauth: { provider: p.id, refresh: j.refresh_token ? String(j.refresh_token) : '', expiresIn: Number(j.expires_in || 0) || 0, account },
  });
}
