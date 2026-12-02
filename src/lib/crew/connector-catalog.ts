/**
 * Connector catalog: named services the owner can plug in, with brand icons.
 * "ready" entries use what works today (website, feed, read-only API, MCP);
 * "soon" entries need sign-in (OAuth), webhooks or write access first.
 */
import type { ConnectorKind } from './connectors-shared';

export type ConnectorCategory =
  | 'payments'
  | 'selling'
  | 'content'
  | 'social'
  | 'productivity'
  | 'crm'
  | 'accounting'
  | 'developer';

export const CONNECTOR_CATEGORIES: Array<{ id: ConnectorCategory; label: string }> = [
  { id: 'payments', label: 'Payments' },
  { id: 'selling', label: 'Selling' },
  { id: 'content', label: 'Website & content' },
  { id: 'social', label: 'Social & messaging' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'crm', label: 'Customers & support' },
  { id: 'accounting', label: 'Accounting' },
  { id: 'developer', label: 'Developer & automation' },
];

export type CatalogEntry = {
  id: string;
  name: string;
  category: ConnectorCategory;
  blurb: string;
  status: 'ready' | 'soon';
  /** Brand icon key in BRAND_ICONS, else a monogram tile in `color`. */
  icon?: string;
  color?: string;
  monogram?: string;
  kind?: ConnectorKind;
  /** Address template; UPPER_CASE parts must be replaced by the owner. */
  url?: string;
  headerName?: string;
  /** 'basic': owner pastes "id:secret", we send it as HTTP Basic. */
  keyFormat?: 'basic';
  keyLabel?: string;
  help?: string;
  /** Hostnames used to show the right icon on saved connectors. */
  hosts?: string[];
  african?: boolean;
};

export const CONNECTOR_CATALOG: CatalogEntry[] = [
  // Payments
  { id: 'paystack', name: 'Paystack', category: 'payments', african: true, status: 'ready', monogram: 'P', color: '#0BA4DB', kind: 'api', url: 'https://api.paystack.co/transaction?perPage=50', keyLabel: 'Secret key', help: 'Paystack dashboard → Settings → API Keys & Webhooks → copy the Secret key. Your crew only reads transactions.', hosts: ['api.paystack.co'], blurb: 'Payments, transfers and customers' },
  { id: 'flutterwave', name: 'Flutterwave', category: 'payments', african: true, status: 'ready', monogram: 'F', color: '#F5A623', kind: 'api', url: 'https://api.flutterwave.com/v3/transactions', keyLabel: 'Secret key', help: 'Flutterwave dashboard → Settings → API keys → copy the Secret key. Your crew only reads transactions.', hosts: ['api.flutterwave.com'], blurb: 'Payments across Africa' },
  { id: 'stripe', name: 'Stripe', category: 'payments', status: 'ready', icon: 'stripe', kind: 'api', url: 'https://api.stripe.com/v1/charges?limit=50', keyLabel: 'Restricted key (read-only)', help: 'Stripe → Developers → API keys → create a restricted key with read access.', hosts: ['api.stripe.com'], blurb: 'Payments and payouts' },
  { id: 'square', name: 'Square', category: 'payments', status: 'ready', icon: 'square', kind: 'api', url: 'https://connect.squareup.com/v2/payments', keyLabel: 'Access token', help: 'Square Developer dashboard → your app → Production access token.', hosts: ['connect.squareup.com'], blurb: 'Card and in-store payments' },
  { id: 'wise', name: 'Wise', category: 'payments', status: 'ready', icon: 'wise', kind: 'api', url: 'https://api.wise.com/v1/profiles', keyLabel: 'API token (read-only)', help: 'Wise → Settings → API tokens → create a read-only token.', hosts: ['api.wise.com', 'api.transferwise.com'], blurb: 'International transfers' },
  { id: 'paypal', name: 'PayPal', category: 'payments', status: 'soon', icon: 'paypal', blurb: 'Needs PayPal sign-in' },
  { id: 'monnify', name: 'Monnify', category: 'payments', african: true, status: 'soon', monogram: 'M', color: '#0357EE', blurb: 'Bank transfers and collections' },
  { id: 'moniepoint', name: 'Moniepoint', category: 'payments', african: true, status: 'soon', monogram: 'M', color: '#0055FF', blurb: 'POS and business banking' },
  { id: 'opay', name: 'OPay', category: 'payments', african: true, status: 'soon', monogram: 'O', color: '#1DCF9F', blurb: 'POS and merchant payments' },
  { id: 'mpesa', name: 'M-Pesa', category: 'payments', african: true, status: 'soon', monogram: 'M', color: '#4CAF50', blurb: 'Mobile money (Daraja)' },

  // Selling
  { id: 'shopify', name: 'Shopify', category: 'selling', status: 'ready', icon: 'shopify', kind: 'api', url: 'https://YOUR-STORE.myshopify.com/admin/api/2024-10/orders.json?status=any', headerName: 'X-Shopify-Access-Token', keyLabel: 'Admin API access token', help: 'Shopify admin → Settings → Apps → Develop apps → create an app with read_orders and read_products → install → copy the Admin API access token. Replace YOUR-STORE in the address.', hosts: ['myshopify.com'], blurb: 'Orders, products and customers' },
  { id: 'woocommerce', name: 'WooCommerce', category: 'selling', status: 'ready', icon: 'woocommerce', kind: 'api', url: 'https://YOUR-SHOP.COM/wp-json/wc/v3/orders', keyFormat: 'basic', keyLabel: 'consumer_key:consumer_secret', help: 'WooCommerce → Settings → Advanced → REST API → add a key with Read permission. Paste it as consumer_key:consumer_secret. Replace YOUR-SHOP.COM.', hosts: ['wc/v3'], blurb: 'Orders and products on WordPress' },
  { id: 'bigcommerce', name: 'BigCommerce', category: 'selling', status: 'ready', icon: 'bigcommerce', kind: 'api', url: 'https://api.bigcommerce.com/stores/STORE_HASH/v2/orders', headerName: 'X-Auth-Token', keyLabel: 'API account token', help: 'BigCommerce → Settings → API accounts → create a read-only store token. Replace STORE_HASH with the code from its API path.', hosts: ['api.bigcommerce.com'], blurb: 'Orders and catalogue' },
  { id: 'bumpa', name: 'Bumpa', category: 'selling', african: true, status: 'soon', monogram: 'B', color: '#5D3FD3', blurb: 'Sales, stock and customers' },
  { id: 'selar', name: 'Selar', category: 'selling', african: true, status: 'soon', monogram: 'S', color: '#FF6B00', blurb: 'Digital product sales' },
  { id: 'jumia', name: 'Jumia', category: 'selling', african: true, status: 'soon', monogram: 'J', color: '#F68B1E', blurb: 'Marketplace orders' },
  { id: 'etsy', name: 'Etsy', category: 'selling', status: 'soon', icon: 'etsy', blurb: 'Needs Etsy sign-in' },

  // Website & content
  { id: 'website', name: 'Any website', category: 'content', status: 'ready', monogram: 'W', color: '#334155', kind: 'website', url: '', help: 'Your crew can check speed, broken links, security and search basics.', blurb: 'Site checks and monitoring' },
  { id: 'wix', name: 'Wix site', category: 'content', status: 'ready', icon: 'wix', kind: 'website', url: '', help: 'Paste your Wix site address.', hosts: ['wixsite.com'], blurb: 'Checks on your Wix site' },
  { id: 'squarespace', name: 'Squarespace site', category: 'content', status: 'ready', icon: 'squarespace', kind: 'website', url: '', help: 'Paste your Squarespace site address.', hosts: ['squarespace.com'], blurb: 'Checks on your site' },
  { id: 'webflow', name: 'Webflow site', category: 'content', status: 'ready', icon: 'webflow', kind: 'website', url: '', help: 'Paste your Webflow site address.', hosts: ['webflow.io'], blurb: 'Checks on your site' },
  { id: 'wordpress', name: 'WordPress blog', category: 'content', status: 'ready', icon: 'wordpress', kind: 'rss', url: 'YOURSITE.COM/feed', help: 'Replace YOURSITE.COM. Your crew reads your latest posts.', hosts: ['/feed'], blurb: 'Latest posts' },
  { id: 'ghost', name: 'Ghost', category: 'content', status: 'ready', icon: 'ghost', kind: 'rss', url: 'YOURSITE.COM/rss/', help: 'Replace YOURSITE.COM.', blurb: 'Latest posts' },
  { id: 'substack', name: 'Substack', category: 'content', status: 'ready', icon: 'substack', kind: 'rss', url: 'YOURNAME.substack.com/feed', help: 'Replace YOURNAME.', hosts: ['substack.com'], blurb: 'Newsletter posts' },
  { id: 'medium', name: 'Medium', category: 'content', status: 'ready', icon: 'medium', kind: 'rss', url: 'medium.com/feed/@YOURNAME', help: 'Replace YOURNAME.', hosts: ['medium.com'], blurb: 'Articles' },
  { id: 'youtube', name: 'YouTube channel', category: 'content', status: 'ready', icon: 'youtube', kind: 'rss', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=CHANNEL_ID', help: 'Replace CHANNEL_ID (it starts with UC, from your channel’s About → Share → Copy channel ID).', hosts: ['youtube.com'], blurb: 'Latest videos' },
  { id: 'rss', name: 'Any news feed', category: 'content', status: 'ready', monogram: 'R', color: '#EA580C', kind: 'rss', url: '', help: 'Any RSS or Atom feed: industry news, competitors, suppliers.', blurb: 'RSS / Atom' },
  { id: 'searchconsole', name: 'Search Console', category: 'content', status: 'soon', icon: 'googlesearchconsole', blurb: 'Needs Google sign-in' },
  { id: 'analytics', name: 'Google Analytics', category: 'content', status: 'soon', icon: 'googleanalytics', blurb: 'Needs Google sign-in' },

  // Social & messaging
  { id: 'whatsapp', name: 'WhatsApp Business', category: 'social', status: 'soon', icon: 'whatsapp', blurb: 'Messages and customer replies' },
  { id: 'instagram', name: 'Instagram', category: 'social', status: 'soon', icon: 'instagram', blurb: 'Posts, comments and DMs' },
  { id: 'facebook', name: 'Facebook Page', category: 'social', status: 'soon', icon: 'facebook', blurb: 'Posts and messages' },
  { id: 'tiktok', name: 'TikTok', category: 'social', status: 'soon', icon: 'tiktok', blurb: 'Videos and stats' },
  { id: 'x', name: 'X', category: 'social', status: 'soon', icon: 'x', blurb: 'Posts and mentions' },
  { id: 'linkedin', name: 'LinkedIn', category: 'social', status: 'soon', icon: 'linkedin', blurb: 'Company page posts' },
  { id: 'threads', name: 'Threads', category: 'social', status: 'soon', icon: 'threads', blurb: 'Posts' },
  { id: 'pinterest', name: 'Pinterest', category: 'social', status: 'soon', icon: 'pinterest', blurb: 'Pins and boards' },
  { id: 'telegram', name: 'Telegram', category: 'social', status: 'soon', icon: 'telegram', blurb: 'Bot and channel' },
  { id: 'gmail', name: 'Gmail', category: 'social', status: 'soon', icon: 'gmail', blurb: 'Needs Google sign-in' },

  // Productivity
  { id: 'airtable', name: 'Airtable', category: 'productivity', status: 'ready', icon: 'airtable', kind: 'api', url: 'https://api.airtable.com/v0/BASE_ID/TABLE_NAME', keyLabel: 'Personal access token', help: 'airtable.com/create/tokens → scope data.records:read → choose the base. Replace BASE_ID and TABLE_NAME.', hosts: ['api.airtable.com'], blurb: 'Tables and records' },
  { id: 'asana', name: 'Asana', category: 'productivity', status: 'ready', icon: 'asana', kind: 'api', url: 'https://app.asana.com/api/1.0/projects', keyLabel: 'Personal access token', help: 'Asana → My settings → Apps → Developer apps → Personal access token.', hosts: ['app.asana.com'], blurb: 'Projects and tasks' },
  { id: 'calendly', name: 'Calendly', category: 'productivity', status: 'ready', icon: 'calendly', kind: 'api', url: 'https://api.calendly.com/users/me', keyLabel: 'Personal access token', help: 'Calendly → Integrations → API & webhooks → Personal access token.', hosts: ['api.calendly.com'], blurb: 'Bookings' },
  { id: 'typeform', name: 'Typeform', category: 'productivity', status: 'ready', icon: 'typeform', kind: 'api', url: 'https://api.typeform.com/forms', keyLabel: 'Personal token', help: 'Typeform → Account → Personal tokens.', hosts: ['api.typeform.com'], blurb: 'Forms and responses' },
  { id: 'sheets', name: 'Google Sheets', category: 'productivity', status: 'soon', icon: 'googlesheets', blurb: 'Needs Google sign-in' },
  { id: 'drive', name: 'Google Drive', category: 'productivity', status: 'soon', icon: 'googledrive', blurb: 'Needs Google sign-in' },
  { id: 'calendar', name: 'Google Calendar', category: 'productivity', status: 'soon', icon: 'googlecalendar', blurb: 'Needs Google sign-in' },
  { id: 'notion', name: 'Notion', category: 'productivity', status: 'soon', icon: 'notion', blurb: 'Needs Notion sign-in' },
  { id: 'trello', name: 'Trello', category: 'productivity', status: 'soon', icon: 'trello', blurb: 'Boards and cards' },
  { id: 'slack', name: 'Slack', category: 'productivity', status: 'soon', icon: 'slack', blurb: 'Needs Slack sign-in' },
  { id: 'dropbox', name: 'Dropbox', category: 'productivity', status: 'soon', icon: 'dropbox', blurb: 'Files' },

  // Customers & support
  { id: 'hubspot', name: 'HubSpot', category: 'crm', status: 'ready', icon: 'hubspot', kind: 'api', url: 'https://api.hubapi.com/crm/v3/objects/contacts?limit=50', keyLabel: 'Private app token', help: 'HubSpot → Settings → Integrations → Private apps → create with read scopes → copy the token.', hosts: ['api.hubapi.com'], blurb: 'Contacts and deals' },
  { id: 'brevo', name: 'Brevo', category: 'crm', status: 'ready', icon: 'brevo', kind: 'api', url: 'https://api.brevo.com/v3/contacts', headerName: 'api-key', keyLabel: 'API key', help: 'Brevo → SMTP & API → API keys → generate a key.', hosts: ['api.brevo.com'], blurb: 'Email contacts and lists' },
  { id: 'intercom', name: 'Intercom', category: 'crm', status: 'ready', icon: 'intercom', kind: 'api', url: 'https://api.intercom.io/contacts', keyLabel: 'Access token', help: 'Intercom Developer Hub → your app → Authentication → Access token.', hosts: ['api.intercom.io'], blurb: 'Customer chats' },
  { id: 'twilio', name: 'Twilio', category: 'crm', status: 'ready', icon: 'twilio', kind: 'api', url: 'https://api.twilio.com/2010-04-01/Accounts/ACCOUNT_SID/Messages.json', keyFormat: 'basic', keyLabel: 'ACCOUNT_SID:AUTH_TOKEN', help: 'Twilio Console → Account info. Paste as ACCOUNT_SID:AUTH_TOKEN and replace ACCOUNT_SID in the address.', hosts: ['api.twilio.com'], blurb: 'SMS history' },
  { id: 'mailchimp', name: 'Mailchimp', category: 'crm', status: 'soon', icon: 'mailchimp', blurb: 'Audiences and campaigns' },
  { id: 'zendesk', name: 'Zendesk', category: 'crm', status: 'soon', icon: 'zendesk', blurb: 'Support tickets' },
  { id: 'termii', name: 'Termii', category: 'crm', african: true, status: 'soon', monogram: 'T', color: '#0A78E8', blurb: 'SMS and OTP' },
  { id: 'africastalking', name: "Africa's Talking", category: 'crm', african: true, status: 'soon', monogram: 'AT', color: '#F59E0B', blurb: 'SMS, voice and USSD' },

  // Accounting
  { id: 'quickbooks', name: 'QuickBooks', category: 'accounting', status: 'soon', icon: 'quickbooks', blurb: 'Needs QuickBooks sign-in' },
  { id: 'xero', name: 'Xero', category: 'accounting', status: 'soon', icon: 'xero', blurb: 'Needs Xero sign-in' },
  { id: 'zoho', name: 'Zoho Books', category: 'accounting', status: 'soon', icon: 'zoho', blurb: 'Needs Zoho sign-in' },
  { id: 'sage', name: 'Sage', category: 'accounting', status: 'soon', icon: 'sage', blurb: 'Needs Sage sign-in' },
  { id: 'odoo', name: 'Odoo', category: 'accounting', status: 'soon', icon: 'odoo', blurb: 'ERP and invoices' },

  // Developer & automation
  { id: 'github', name: 'GitHub', category: 'developer', status: 'ready', icon: 'github', kind: 'api', url: 'https://api.github.com/user/repos?sort=updated', keyLabel: 'Fine-grained token (read-only)', help: 'GitHub → Settings → Developer settings → Fine-grained tokens → read-only access.', hosts: ['api.github.com'], blurb: 'Repos, issues and pull requests' },
  { id: 'zapier', name: 'Zapier', category: 'developer', status: 'ready', icon: 'zapier', kind: 'mcp', url: 'https://mcp.zapier.com/api/mcp/s/YOUR_SERVER/mcp', keyLabel: 'Access token (if your server needs one)', help: 'Zapier → MCP → create a server, add the apps you want, copy its server address. Only read actions work until approvals can run actions.', hosts: ['mcp.zapier.com'], blurb: 'Thousands of apps via MCP' },
  { id: 'mcp', name: 'Any MCP server', category: 'developer', status: 'ready', monogram: 'MCP', color: '#111827', kind: 'mcp', url: '', help: 'Paste the server address. Your crew can use its read-only tools.', blurb: 'Any tool with an MCP server' },
  { id: 'api', name: 'Any JSON API', category: 'developer', status: 'ready', monogram: '{ }', color: '#475569', kind: 'api', url: '', help: 'A JSON address your crew can read, with an optional key.', blurb: 'Read-only API' },
  { id: 'make', name: 'Make', category: 'developer', status: 'soon', icon: 'make', blurb: 'Scenarios via MCP' },
  { id: 'jira', name: 'Jira', category: 'developer', status: 'soon', icon: 'jira', blurb: 'Issues and sprints' },
];

/** Placeholder parts the owner still has to replace (YOUR-STORE, BASE_ID…). */
export function unfilledParts(url: string): string[] {
  return Array.from(new Set(String(url || '').match(/\b(?:YOUR[-_][A-Z]+(?:\.[A-Z]+)*|[A-Z]{2,}(?:_[A-Z]+)+|YOURSITE\.COM|YOURNAME)\b/g) || []));
}

/** "id:secret" → "Basic base64", leaves anything already prefixed alone. */
export function basicToken(raw: string, encode: (s: string) => string): string {
  const t = String(raw || '').trim();
  if (!t || /^(basic|bearer|token)\s/i.test(t) || !t.includes(':')) return t;
  return `Basic ${encode(t)}`;
}

/** Best catalog match for a saved connector (for its icon). */
export function catalogFor(c: { kind: string; url: string; name?: string }): CatalogEntry | undefined {
  const url = String(c.url || '').toLowerCase();
  const byHost = CONNECTOR_CATALOG.find((e) => e.hosts?.some((h) => url.includes(h.toLowerCase())));
  if (byHost) return byHost;
  const name = String(c.name || '').toLowerCase();
  const byName = CONNECTOR_CATALOG.find((e) => name && name.includes(e.name.toLowerCase()));
  if (byName) return byName;
  return CONNECTOR_CATALOG.find((e) => e.id === (c.kind === 'website' ? 'website' : c.kind === 'rss' ? 'rss' : c.kind === 'mcp' ? 'mcp' : 'api'));
}
