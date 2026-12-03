/**
 * Per-service connector fields. Each named service gets only the inputs it
 * needs (store name, sheet link, base ID…), derived from the blanks in its
 * address template, and pasted links are trimmed down to the right ID.
 */
import { unfilledParts } from './connector-catalog';

export type FieldSpec = { key: string; label: string; placeholder?: string; hint?: string };
type Known = Omit<FieldSpec, 'key'> & { host?: boolean; extract?: (v: string) => string };

const stripHost = (v: string) => v.trim().replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '');
const sub = (suffix: RegExp) => (v: string) => stripHost(v).replace(suffix, '');
const pick = (re: RegExp) => (v: string) => (v.match(re) || [])[1] || v.trim();

const KNOWN: Record<string, Known> = {
  'YOUR-STORE': { label: 'Store name', placeholder: 'mystore', hint: 'The part before .myshopify.com', host: true, extract: sub(/\.myshopify\.com$/i) },
  'YOUR-SHOP.COM': { label: 'Shop address', placeholder: 'myshop.com', host: true, extract: stripHost },
  'YOURSITE.COM': { label: 'Site address', placeholder: 'myblog.com', host: true, extract: stripHost },
  'YOUR-SUBDOMAIN': { label: 'Zendesk subdomain', placeholder: 'mycompany', hint: 'The part before .zendesk.com', host: true, extract: sub(/\.zendesk\.com$/i) },
  'YOUR-SITE': { label: 'Atlassian site', placeholder: 'mycompany', hint: 'The part before .atlassian.net', host: true, extract: sub(/\.atlassian\.net$/i) },
  'YOUR-DC': { label: 'Data centre', placeholder: 'us21', hint: 'The letters after the dash at the end of your API key', host: true, extract: (v) => v.trim().replace(/^.*-/, '') },
  STORE_HASH: { label: 'Store hash', placeholder: 'abc123de', hint: 'From the API path: /stores/<hash>/', extract: pick(/stores\/([a-z0-9]+)/i) },
  BASE_ID: { label: 'Base link or ID', placeholder: 'https://airtable.com/app…', hint: 'Open the base and paste its link', extract: pick(/\b(app[A-Za-z0-9]{8,})/) },
  TABLE_NAME: { label: 'Table name', placeholder: 'Orders', hint: 'Or paste the table link', extract: pick(/\b(tbl[A-Za-z0-9]{8,})/) },
  SHEET_ID: { label: 'Sheet link', placeholder: 'https://docs.google.com/spreadsheets/d/…', extract: pick(/\/d\/([\w-]{20,})/) },
  PAGE_ID: {
    label: 'Page link',
    placeholder: 'https://www.notion.so/…',
    extract: (v) => {
      const m = v.replace(/-/g, '').match(/([0-9a-f]{32})(?:[?#]|$)/i);
      return m ? m[1] : v.trim();
    },
  },
  CHANNEL_ID: { label: 'Channel ID or link', placeholder: 'UC…', hint: 'YouTube → your channel → About → Share → Copy channel ID', extract: pick(/(UC[\w-]{20,})/) },
  YOURNAME: {
    label: 'Username',
    placeholder: 'yourname',
    extract: (v) =>
      v.trim().replace(/^https?:\/\//i, '').replace(/^(www\.)?medium\.com\/@?/i, '').replace(/\.substack\.com.*$/i, '').replace(/^@/, '').replace(/\/.*$/, ''),
  },
  ACCOUNT_SID: { label: 'Account SID', placeholder: 'AC…' },
  YOUR_USERNAME: { label: 'App username', placeholder: 'sandbox' },
  SHOP_ID: { label: 'Shop ID', placeholder: '12345678' },
  IG_USER_ID: { label: 'Instagram account ID', placeholder: '17841…' },
  YOUR_API_KEY: { label: 'Trello API key', placeholder: 'From your Power-Up admin page' },
};

function humanize(k: string) {
  const s = k.replace(/^YOUR[-_]/, '').replace(/[-_.]+/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fieldsFor(template: string, overrides: Record<string, Partial<FieldSpec>> = {}): FieldSpec[] {
  return unfilledParts(template).map((key) => {
    const k = KNOWN[key];
    return { key, label: k?.label || humanize(key), placeholder: k?.placeholder, hint: k?.hint, ...(overrides[key] || {}) };
  });
}

/** What actually goes into the address for one field. */
export function fieldValue(key: string, raw: string): string {
  const k = KNOWN[key];
  const v = String(raw || '').trim();
  if (!v) return '';
  const out = (k?.extract ? k.extract(v) : v).trim();
  return k?.host ? out.toLowerCase() : encodeURIComponent(out);
}

export function fillTemplate(template: string, values: Record<string, string>): string {
  let url = String(template || '');
  for (const key of unfilledParts(url)) {
    const v = fieldValue(key, values[key] || '');
    if (v) url = url.split(key).join(v);
  }
  return url;
}
