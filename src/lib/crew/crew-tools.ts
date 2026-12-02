/**
 * Tools the crew can call while answering: site checks, web search, reading a
 * page, creating images and reading from the owner's connectors.
 */
import { checkSite, readPage } from './web';
import { formatSiteReport } from './web-shared';
import { webSearch, generateImage, type WebSource } from './mistral-tools';
import { runConnector, websiteConnectorUrl } from './connectors';

export type ToolArtifacts = { images: Array<{ url: string; caption: string }>; sources: WebSource[]; used: string[] };

export const CREW_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'check_site',
      description:
        "Run a website check: whether it loads, speed, HTTPS, broken links, SEO basics (title, description, headings, share image), mobile tag, robots.txt and sitemap. Leave url empty to check the owner's saved website.",
      parameters: { type: 'object', properties: { url: { type: 'string', description: 'Website address, e.g. busmo.io' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_web',
      description: 'Search the internet for current information (prices, news, competitors, suppliers, regulations, events). Returns an answer with sources.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_page',
      description: 'Open a specific public web page and read its text.',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_image',
      description: 'Create an image (flyer artwork, product shot, social post, logo idea, illustration). The image is shown to the owner automatically.',
      parameters: {
        type: 'object',
        properties: { prompt: { type: 'string', description: 'Detailed description: subject, style, colours, layout, mood.' } },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'use_connector',
      description:
        "Read from one of the owner's connectors. Website: runs a site check. Feed: latest posts. API: fetches its data. MCP server: leave tool empty to list its tools, then call a read-only tool with args.",
      parameters: {
        type: 'object',
        properties: {
          connector: { type: 'string', description: 'Connector name' },
          tool: { type: 'string', description: 'MCP tool name (MCP servers only)' },
          args: { type: 'object', description: 'MCP tool arguments' },
        },
        required: ['connector'],
      },
    },
  },
] as const;

export const TOOL_LABELS: Record<string, string> = {
  check_site: 'Checked the site',
  search_web: 'Searched the web',
  read_page: 'Read a web page',
  create_image: 'Created an image',
  use_connector: 'Used a connector',
};

export async function runCrewTool(
  name: string,
  args: any,
  ctx: { businessId: string; artifacts: ToolArtifacts }
): Promise<string> {
  const a = args && typeof args === 'object' ? args : {};
  ctx.artifacts.used.push(name);
  switch (name) {
    case 'check_site': {
      const url = String(a.url || '').trim() || (await websiteConnectorUrl(ctx.businessId));
      if (!url) return 'No website given and none saved. Ask the owner for the address or to add their website under Tools & connectors.';
      return formatSiteReport(await checkSite(url));
    }
    case 'search_web': {
      const r = await webSearch(String(a.query || ''));
      ctx.artifacts.sources.push(...r.sources.filter((s) => !ctx.artifacts.sources.some((x) => x.url === s.url)));
      return `${r.text || 'No answer found.'}\n\nSources:\n${r.sources.map((s) => `- ${s.title}: ${s.url}`).join('\n') || '- none'}`;
    }
    case 'read_page': {
      const p = await readPage(String(a.url || ''));
      ctx.artifacts.sources.push({ title: p.title || new URL(p.url).hostname, url: p.url });
      return `Page: ${p.title || p.url}\n${p.text}`;
    }
    case 'create_image': {
      if (ctx.artifacts.images.length >= 2) return 'Image limit reached for this reply (2).';
      const img = await generateImage(String(a.prompt || ''), ctx.businessId);
      ctx.artifacts.images.push(img);
      return `Image created and already shown to the owner below your reply. Do not paste its link. Describe it in one short sentence.`;
    }
    case 'use_connector':
      return runConnector(ctx.businessId, String(a.connector || ''), { tool: a.tool ? String(a.tool) : undefined, args: a.args });
    default:
      return `Unknown tool ${name}.`;
  }
}

/** Add created images and sources to the reply text (rendered as images/links in chat). */
export function withArtifacts(text: string, artifacts: ToolArtifacts, voice = false): string {
  let out = text.trim();
  if (artifacts.images.length) out += '\n\n' + artifacts.images.map((i) => `![${i.caption.replace(/[\[\]]/g, '')}](${i.url})`).join('\n');
  if (!voice && artifacts.sources.length) {
    const fresh = artifacts.sources.filter((s) => !out.includes(s.url)).slice(0, 5);
    if (fresh.length) out += '\n\nSources: ' + fresh.map((s) => `[${s.title.replace(/[\[\]]/g, '')}](${s.url})`).join(' · ');
  }
  return out;
}
