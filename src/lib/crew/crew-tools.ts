/**
 * Tools the crew can call while answering: site checks, web search, reading a
 * page, creating images and reading from the owner's connectors.
 */
import { checkSite, readPage } from './web';
import { formatSiteReport } from './web-shared';
import { webSearch, generateImage, type WebSource } from './mistral-tools';
import { runConnector, websiteConnectorUrl } from './connectors';
import { createDocument, updateDocument, getDocument } from './documents';
import { docMarker } from './doc-shared';
import { SOCIAL_FORMATS, buildSocialPrompt, socialFormat } from './social-shared';
import { useQuota } from './usage';
import { getBrand } from './brand';

export type ToolArtifacts = {
  images: Array<{ url: string; caption: string }>;
  sources: WebSource[];
  used: string[];
  docs?: Array<{ id: string; title: string }>;
};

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
      name: 'create_social_post',
      description:
        'Design a social media post image sized exactly for the platform (Instagram post/portrait/story, WhatsApp status, Facebook, X, LinkedIn, TikTok/Reels cover, flyer, YouTube thumbnail). Use this instead of create_image for anything meant to be posted. After it returns, write the caption and hashtags yourself.',
      parameters: {
        type: 'object',
        properties: {
          platform: { type: 'string', enum: SOCIAL_FORMATS.map((f) => f.id) },
          subject: { type: 'string', description: 'What to show: the product, scene, people, setting, with concrete visual detail' },
          goal: { type: 'string', description: 'e.g. weekend sale, new arrival, announcement, holiday greeting, testimonial' },
          headline: { type: 'string', description: 'Optional text on the image, 2 to 6 words (e.g. "50% OFF THIS WEEKEND"). Leave empty for no text.' },
          offer: { type: 'string', description: 'Offer or price to convey, exactly as the owner said' },
          style: { type: 'string', enum: ['photo', 'lifestyle', 'bold', 'minimal', 'luxury', 'playful', 'illustration', '3d'] },
          colors: { type: 'string', description: 'Brand colours, e.g. "teal and white"' },
          mood: { type: 'string' },
        },
        required: ['platform', 'subject'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_document',
      description:
        'Create a document or spreadsheet the owner can open, edit and download as PDF or Word: quotes, invoices, receipts, reports, letters, proposals, price lists, plans, policies, checklists, CVs. Only call this when you have the key details.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Clear title, e.g. "Quote for Ada Stores, 2 Dec 2026"' },
          kind: { type: 'string', enum: ['document', 'spreadsheet'] },
          content: {
            type: 'string',
            description:
              'The full document. For a document: Markdown with ## headings, short paragraphs, bullet lists and | tables | for line items and totals. For a spreadsheet: CSV with a header row.',
          },
        },
        required: ['title', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_document',
      description: 'Replace an existing document with a full new version (use the id from RECENT DOCUMENTS).',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' }, title: { type: 'string' }, content: { type: 'string', description: 'The complete new content' } },
        required: ['id', 'content'],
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
  {
    type: 'function',
    function: {
      name: 'create_app',
      description: 'Build a new web app or website for the owner (single page). It appears under Apps with Preview and Code. Use when the owner asks you to build, make or create an app, site, page, calculator, tracker, form or landing page.',
      parameters: {
        type: 'object',
        properties: { request: { type: 'string', description: 'What the app should do and look like, with the owner\'s details (name, colours, sections, items).' } },
        required: ['request'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_app',
      description: 'Change one of the owner\'s existing apps (from the Apps page). The new version replaces the old one and the preview updates. Use whenever the owner asks to change, fix, restyle or add to an app.',
      parameters: {
        type: 'object',
        properties: {
          app: { type: 'string', description: 'The app title (or id). Leave empty if they have only one app.' },
          request: { type: 'string', description: 'Exactly what to change.' },
        },
        required: ['request'],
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
  create_document: 'Created a document',
  create_social_post: 'Designed a social post',
  update_document: 'Updated a document',
  create_app: 'Built an app',
  update_app: 'Updated an app',
};

export async function runCrewTool(
  name: string,
  args: any,
  ctx: { businessId: string; artifacts: ToolArtifacts; agentId?: string; businessName?: string }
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
      const quota = await useQuota(ctx.businessId, 'search');
      if (!quota.ok) return `Daily web search limit reached (${quota.limit}). Tell the owner it resets tomorrow and answer from what you know, clearly marked as not freshly checked.`;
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
      const quota = await useQuota(ctx.businessId, 'image');
      if (!quota.ok) return `Daily image limit reached (${quota.limit}). Tell the owner it resets tomorrow.`;
      const img = await generateImage(String(a.prompt || ''), ctx.businessId);
      ctx.artifacts.images.push(img);
      return `Image created and already shown to the owner below your reply. Do not paste its link. Describe it in one short sentence.`;
    }
    case 'create_social_post': {
      if (ctx.artifacts.images.length >= 2) return 'Image limit reached for this reply (2).';
      const quota = await useQuota(ctx.businessId, 'image');
      if (!quota.ok) return `Daily image limit reached (${quota.limit}). Tell the owner it resets tomorrow.`;
      const { brand } = await getBrand(ctx.businessId).catch(() => ({ brand: {} as any }));
      if (!a.colors && brand.colors) a.colors = brand.colors;
      const f = socialFormat(String(a.platform || ''));
      const prompt = buildSocialPrompt(a, brand.name || ctx.businessName || '');
      const img = await generateImage(prompt, ctx.businessId, { width: f.width, height: f.height });
      ctx.artifacts.images.push({ url: img.url, caption: `${f.label}: ${String(a.goal || a.subject || '').slice(0, 60)}` });
      return [
        `${f.label} image created at ${f.width}x${f.height} and shown to the owner below your reply. Do not paste its link.`,
        a.headline ? `It should carry the headline "${String(a.headline)}"; ask the owner to check the spelling on the image.` : '',
        'Now write, ready to copy: 1) the caption (hook first line, one to three short lines, a clear call to action), 2) 5 to 10 hashtags mixing broad, niche and local, 3) the best time to post in Lagos time. Remind them they post it themselves.',
      ]
        .filter(Boolean)
        .join(' ');
    }
    case 'create_document': {
      const docs = (ctx.artifacts.docs ||= []);
      if (docs.length >= 3) return 'Document limit reached for this reply (3).';
      const d = await createDocument(ctx.businessId, {
        title: String(a.title || ''),
        kind: a.kind === 'spreadsheet' ? 'spreadsheet' : 'document',
        content: String(a.content || ''),
        agent: ctx.agentId,
      });
      docs.push({ id: d.id, title: d.title });
      return `Document "${d.title}" saved (id ${d.id}). A card that opens it is shown to the owner automatically. Do not paste the document into chat: reply with one or two sentences on what it contains and anything they should check.`;
    }
    case 'update_document': {
      const id = String(a.id || '');
      const existing = await getDocument(ctx.businessId, id);
      if (!existing) return 'No document with that id. Create a new one instead.';
      const d = await updateDocument(ctx.businessId, id, { title: a.title ? String(a.title) : undefined, content: String(a.content || '') });
      const docs = (ctx.artifacts.docs ||= []);
      if (!docs.some((x) => x.id === d.id)) docs.push({ id: d.id, title: d.title });
      return `Document "${d.title}" updated. The owner sees the new version on its card.`;
    }
    case 'create_app':
    case 'update_app': {
      const { listSites, generateSite } = await import('./sites');
      let id = '';
      if (name === 'update_app') {
        const { sites } = await listSites(ctx.businessId);
        const key = String(a.app || '').toLowerCase().trim();
        const s =
          sites.find((x) => x.id === a.app) ||
          sites.find((x) => x.title.toLowerCase() === key) ||
          sites.find((x) => key && x.title.toLowerCase().includes(key)) ||
          (sites.length === 1 ? sites[0] : undefined);
        if (!s) return `No app matches "${a.app || ''}". The owner's apps: ${sites.map((x) => x.title).join(', ') || 'none yet'}. Ask which one, or create a new app.`;
        id = s.id;
      }
      try {
        const site = await generateSite(ctx.businessId, `crew:${ctx.agentId || 'spark'}`, { id: id || undefined, prompt: String(a.request || '') });
        return `App "${site.title}" ${id ? `updated to version ${site.version}` : 'created'}. The owner sees it under Apps (Preview and Code)${site.published && site.slug ? ` and the live link /s/${site.slug} now shows the new version` : ''}. Reply in one or two sentences on what changed. Do not paste code.`;
      } catch (e: any) {
        return `The app was NOT changed: ${String(e?.message || 'the builder failed')}. Tell the owner plainly and suggest what to try.`;
      }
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
  if (artifacts.docs?.length) out += '\n\n' + artifacts.docs.map((d) => docMarker(d.id, d.title)).join('\n');
  if (artifacts.images.length) out += '\n\n' + artifacts.images.map((i) => `![${i.caption.replace(/[\[\]]/g, '')}](${i.url})`).join('\n');
  if (!voice && artifacts.sources.length) {
    const fresh = artifacts.sources.filter((s) => !out.includes(s.url)).slice(0, 5);
    if (fresh.length) out += '\n\nSources: ' + fresh.map((s) => `[${s.title.replace(/[\[\]]/g, '')}](${s.url})`).join(' · ');
  }
  return out;
}
