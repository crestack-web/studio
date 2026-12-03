/** Crew connectors: shared types and rules (client + server + tests). */

export type ConnectorKind = 'website' | 'rss' | 'api' | 'mcp';
export const CONNECTOR_KINDS: Array<{ kind: ConnectorKind; label: string; hint: string; needsToken: boolean }> = [
  { kind: 'website', label: 'Website', hint: 'Your site. Crew can run checks on it.', needsToken: false },
  { kind: 'rss', label: 'News or blog feed', hint: 'An RSS/Atom feed. Crew can read the latest posts.', needsToken: false },
  { kind: 'api', label: 'API (read-only)', hint: 'A JSON endpoint your crew can read, with an optional key.', needsToken: false },
  { kind: 'mcp', label: 'MCP server', hint: 'Connect other business tools through their MCP server address. Read-only.', needsToken: false },
];

export type PublicConnector = {
  id: string;
  kind: ConnectorKind;
  name: string;
  url: string;
  hasSecret: boolean;
  status: string;
  statusDetail: string;
  tools: string[];
  createdAt: string;
  /** Signed-in account (for "Sign in with…" connectors). */
  account?: string;
  oauth?: string;
};

const READ_VERBS = /^(get|list|search|read|fetch|find|query|lookup|describe|show|view|retrieve|count|check)([_\-.A-Z]|$)/i;

/** Crew can only run MCP tools that don't change anything. */
export function isReadOnlyTool(tool: { name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } }): boolean {
  if (tool.annotations?.readOnlyHint === true) return true;
  if (tool.annotations?.readOnlyHint === false || tool.annotations?.destructiveHint === true) return false;
  return READ_VERBS.test(String(tool.name || ''));
}

export function cleanConnectorName(name: string, fallbackUrl: string): string {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (n) return n;
  try {
    return new URL(fallbackUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'Connector';
  }
}

/** Parse the first items of an RSS or Atom feed. */
export function parseFeed(xml: string, max = 10): Array<{ title: string; link: string; date: string }> {
  const items = String(xml || '').match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  const pick = (block: string, tag: string) =>
    (new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block)?.[1] || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, '')
      .trim();
  return items.slice(0, max).map((b) => ({
    title: pick(b, 'title').slice(0, 200),
    link: pick(b, 'link') || /<link[^>]*href=["']([^"']+)["']/i.exec(b)?.[1] || '',
    date: pick(b, 'pubDate') || pick(b, 'updated') || pick(b, 'published'),
  }));
}
