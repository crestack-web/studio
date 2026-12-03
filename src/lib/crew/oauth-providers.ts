/**
 * "Sign in with…" (OAuth 2.0) providers for connectors. Each needs a developer
 * app: set OAUTH_<ENV>_CLIENT_ID and OAUTH_<ENV>_CLIENT_SECRET (and optionally
 * OAUTH_<ENV>_SCOPES) on the server. Redirect URL: <site>/api/crew/oauth/callback
 */
export type OAuthProvider = {
  id: string;
  name: string;
  env: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  scopeSep?: string;
  tokenAuth: 'body' | 'basic';
  tokenFormat?: 'form' | 'json';
  pkce?: boolean;
  extraAuthorize?: Record<string, string>;
  headerName?: string;
  extraHeaders?: Record<string, string>;
};

export const OAUTH_PROVIDERS: Record<string, OAuthProvider> = {
  google: {
    id: 'google', name: 'Google', env: 'GOOGLE',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'], tokenAuth: 'body', pkce: true,
    extraAuthorize: { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' },
  },
  slack: {
    id: 'slack', name: 'Slack', env: 'SLACK',
    authorizeUrl: 'https://slack.com/oauth/v2/authorize', tokenUrl: 'https://slack.com/api/oauth.v2.access',
    scopes: ['channels:read', 'channels:history'], scopeSep: ',', tokenAuth: 'body',
  },
  notion: {
    id: 'notion', name: 'Notion', env: 'NOTION',
    authorizeUrl: 'https://api.notion.com/v1/oauth/authorize', tokenUrl: 'https://api.notion.com/v1/oauth/token',
    scopes: [], tokenAuth: 'basic', tokenFormat: 'json', extraAuthorize: { owner: 'user' },
    extraHeaders: { 'Notion-Version': '2022-06-28' },
  },
  hubspot: {
    id: 'hubspot', name: 'HubSpot', env: 'HUBSPOT',
    authorizeUrl: 'https://app.hubspot.com/oauth/authorize', tokenUrl: 'https://api.hubapi.com/oauth/v1/token',
    scopes: ['oauth', 'crm.objects.contacts.read', 'crm.objects.deals.read'], tokenAuth: 'body',
  },
  airtable: {
    id: 'airtable', name: 'Airtable', env: 'AIRTABLE',
    authorizeUrl: 'https://airtable.com/oauth2/v1/authorize', tokenUrl: 'https://airtable.com/oauth2/v1/token',
    scopes: ['data.records:read', 'schema.bases:read'], tokenAuth: 'basic', pkce: true,
  },
  calendly: {
    id: 'calendly', name: 'Calendly', env: 'CALENDLY',
    authorizeUrl: 'https://auth.calendly.com/oauth/authorize', tokenUrl: 'https://auth.calendly.com/oauth/token',
    scopes: [], tokenAuth: 'body', pkce: true,
  },
  github: {
    id: 'github', name: 'GitHub', env: 'GITHUB',
    authorizeUrl: 'https://github.com/login/oauth/authorize', tokenUrl: 'https://github.com/login/oauth/access_token',
    scopes: ['read:user', 'repo'], tokenAuth: 'body',
  },
  pinterest: {
    id: 'pinterest', name: 'Pinterest', env: 'PINTEREST',
    authorizeUrl: 'https://www.pinterest.com/oauth/', tokenUrl: 'https://api.pinterest.com/v5/oauth/token',
    scopes: ['boards:read', 'pins:read', 'user_accounts:read'], scopeSep: ',', tokenAuth: 'basic',
  },
  square: {
    id: 'square', name: 'Square', env: 'SQUARE',
    authorizeUrl: 'https://connect.squareup.com/oauth2/authorize', tokenUrl: 'https://connect.squareup.com/oauth2/token',
    scopes: ['PAYMENTS_READ', 'ORDERS_READ', 'MERCHANT_PROFILE_READ'], tokenAuth: 'body', tokenFormat: 'json',
    extraAuthorize: { session: 'false' },
  },
  shopify: {
    id: 'shopify', name: 'Shopify', env: 'SHOPIFY',
    authorizeUrl: 'https://{shop}.myshopify.com/admin/oauth/authorize', tokenUrl: 'https://{shop}.myshopify.com/admin/oauth/access_token',
    scopes: ['read_orders', 'read_products', 'read_customers'], scopeSep: ',', tokenAuth: 'body', tokenFormat: 'json',
    headerName: 'X-Shopify-Access-Token',
  },
  quickbooks: {
    id: 'quickbooks', name: 'QuickBooks', env: 'QUICKBOOKS',
    authorizeUrl: 'https://appcenter.intuit.com/connect/oauth2', tokenUrl: 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer',
    scopes: ['com.intuit.quickbooks.accounting'], tokenAuth: 'basic',
  },
  xero: {
    id: 'xero', name: 'Xero', env: 'XERO',
    authorizeUrl: 'https://login.xero.com/identity/connect/authorize', tokenUrl: 'https://identity.xero.com/connect/token',
    scopes: ['openid', 'profile', 'email', 'offline_access', 'accounting.transactions.read', 'accounting.contacts.read'], tokenAuth: 'basic', pkce: true,
  },
};

export function oauthClient(p: OAuthProvider): { id: string; secret: string } | null {
  const id = process.env[`OAUTH_${p.env}_CLIENT_ID`] || '';
  const secret = process.env[`OAUTH_${p.env}_CLIENT_SECRET`] || '';
  return id && secret ? { id, secret } : null;
}

export function oauthReadyIds(): string[] {
  return Object.values(OAUTH_PROVIDERS)
    .filter((p) => oauthClient(p))
    .map((p) => p.id);
}

export function oauthScopes(p: OAuthProvider, entryScopes?: string[]): string[] {
  const env = process.env[`OAUTH_${p.env}_SCOPES`];
  if (env) return env.split(/[\s,]+/).filter(Boolean);
  const base = entryScopes && entryScopes.length ? entryScopes : p.scopes;
  return Array.from(new Set([...(p.id === 'google' ? ['openid', 'email'] : []), ...base]));
}

/** Code → token, or refresh. Throws with the provider's message on failure. */
export async function oauthTokenRequest(p: OAuthProvider, params: Record<string, string>, shop = ''): Promise<any> {
  const client = oauthClient(p);
  if (!client) throw new Error(`Sign-in with ${p.name} is not set up.`);
  if (p.id === 'shopify' && !/^[a-z0-9][a-z0-9-]*$/.test(shop)) throw new Error('Unknown Shopify store.');
  const headers: Record<string, string> = { Accept: 'application/json' };
  const body: Record<string, string> = { ...params };
  if (p.tokenAuth === 'basic') headers.Authorization = `Basic ${Buffer.from(`${client.id}:${client.secret}`).toString('base64')}`;
  else {
    body.client_id = client.id;
    body.client_secret = client.secret;
  }
  let payload: string;
  if (p.tokenFormat === 'json') {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    payload = new URLSearchParams(body).toString();
  }
  const res = await fetch(p.tokenUrl.replace('{shop}', shop), { method: 'POST', headers, body: payload, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  let j: any = {};
  try {
    j = JSON.parse(text);
  } catch {
    j = Object.fromEntries(new URLSearchParams(text));
  }
  if (!res.ok || j.error || j.ok === false) throw new Error(String(j.error_description || j.error || j.message || `HTTP ${res.status}`).slice(0, 200));
  return j;
}
