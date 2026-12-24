/** App builder: generation (Mistral) and storage (crew_sites). */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { getMistralClient, FLAGSHIP_MODEL, FALLBACK_MODELS } from '@/ai/mistral';
import {
  MAX_SITES,
  MAX_HTML_BYTES,
  extractHtml,
  titleFrom,
  sanitizePrompt,
  sanitizeSlug,
  publishProblems,
  parseRepo,
  checkGithubToken,
  pagesUrl,
  type CrewSite,
} from './sites-shared';

const LIST_COLS = 'id, title, prompt, slug, published, version, updated_at, github_repo, github_pages_url';

const SYSTEM = [
  'You are Spark, the app builder on Busmo Crew.',
  'Return ONE complete, self-contained HTML document (starting with <!doctype html>) that implements the request as a single-page web app or website.',
  'Rules:',
  '- Use only inline <style> and vanilla JavaScript in <script>. No external scripts, stylesheets, fonts or images (use CSS, SVG or emoji).',
  '- Mobile-first, clean and modern, readable at 360px wide. Include a <title>.',
  '- If data must be saved, use localStorage. There is no server or database.',
  '- Never build login pages, password fields, or forms that collect card numbers, bank PINs, BVN or other sensitive personal data, and never imitate another company.',
  '- Output only the HTML document. No explanations.',
].join('\n');

async function callModel(messages: Array<{ role: string; content: string }>, opts: { maxTokens?: number; requireEnd?: boolean } = {}): Promise<string> {
  if (!process.env.MISTRAL_API_KEY) throw new Error('The AI service is not configured.');
  const mistral = getMistralClient();
  let lastError = 'The AI did not return an app.';
  for (const model of Array.from(new Set(['codestral-latest', FLAGSHIP_MODEL, ...FALLBACK_MODELS]))) {
    try {
      const result = await mistral.chat.complete({ model, messages: messages as any, temperature: 0.2, maxTokens: opts.maxTokens || 8000 } as any);
      const content: any = (result as any)?.choices?.[0]?.message?.content;
      const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((c: any) => c?.text || '').join('') : '';
      const html = extractHtml(text);
      if (html && opts.requireEnd && !/<\/html>\s*$/i.test(html)) {
        lastError = 'The update was cut off before the end of the app. Try a smaller change.';
        continue;
      }
      if (html) {
        if (new TextEncoder().encode(html).length > MAX_HTML_BYTES) throw new Error('The generated app is too large. Ask for something simpler.');
        return html;
      }
    } catch (e: any) {
      lastError = e?.message || lastError;
      console.warn('[crew] site model failed', model, lastError);
    }
  }
  throw new Error(lastError);
}

export async function listSites(businessId: string): Promise<{ available: boolean; sites: CrewSite[] }> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from('crew_sites').select(LIST_COLS).eq('business_id', businessId).order('updated_at', { ascending: false });
  if (error) {
    console.warn('[crew] listSites', error.message);
    return { available: false, sites: [] };
  }
  return { available: true, sites: (data || []) as CrewSite[] };
}

export async function getSite(businessId: string, id: string): Promise<CrewSite | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin.from('crew_sites').select(`${LIST_COLS}, html`).eq('business_id', businessId).eq('id', id).maybeSingle();
  return (data || null) as CrewSite | null;
}

/** Create a new app, or refine an existing one with a change request. */
export async function generateSite(businessId: string, userId: string, input: { id?: unknown; prompt?: unknown }) {
  const prompt = sanitizePrompt(input.prompt);
  const admin = getSupabaseAdmin();
  const id = input.id ? String(input.id) : '';

  if (id) {
    const current = await getSite(businessId, id);
    if (!current?.html) throw new Error('App not found.');
    const html = await callModel([
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Here is the current app:\n\n${current.html}\n\nChange it as follows and return the full updated HTML document with the change applied (keep everything else):\n${prompt}` },
    ], { maxTokens: 16000, requireEnd: /<\/html>/i.test(current.html) });
    if (html.replace(/\s+/g, '') === current.html.replace(/\s+/g, '')) {
      throw new Error('The app came back unchanged. Say exactly what to change, e.g. which button, section, text or colour.');
    }
    const { data, error } = await admin
      .from('crew_sites')
      .update({ html, title: titleFrom(html, current.title), version: current.version + 1, updated_at: new Date().toISOString() })
      .eq('business_id', businessId)
      .eq('id', id)
      .select(`${LIST_COLS}, html`)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as CrewSite;
  }

  const { available, sites } = await listSites(businessId);
  if (!available) throw new Error('The app builder is not set up yet (database update 0042 is missing).');
  if (sites.length >= MAX_SITES) throw new Error(`You can have up to ${MAX_SITES} apps. Delete one to build another.`);
  const html = await callModel([
    { role: 'system', content: SYSTEM },
    { role: 'user', content: prompt },
  ]);
  const { data, error } = await admin
    .from('crew_sites')
    .insert({ business_id: businessId, prompt, html, title: titleFrom(html, prompt.slice(0, 60)), created_by: userId })
    .select(`${LIST_COLS}, html`)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as CrewSite;
}

export async function publishSite(businessId: string, id: string, rawSlug: unknown) {
  const site = await getSite(businessId, id);
  if (!site?.html) throw new Error('App not found.');
  const problems = publishProblems(site.html);
  if (problems.length) throw new Error(problems.join(' '));
  const slug = sanitizeSlug(rawSlug || site.slug || site.title);
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('crew_sites')
    .update({ slug, published: true, updated_at: new Date().toISOString() })
    .eq('business_id', businessId)
    .eq('id', id)
    .select(LIST_COLS)
    .maybeSingle();
  if (error) {
    if (/duplicate|unique/i.test(error.message)) throw new Error('That link is taken. Try another.');
    throw new Error(error.message);
  }
  return data as CrewSite;
}

export async function unpublishSite(businessId: string, id: string) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_sites').update({ published: false }).eq('business_id', businessId).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteSite(businessId: string, id: string) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from('crew_sites').delete().eq('business_id', businessId).eq('id', id);
  if (error) throw new Error(error.message);
}

/** Public lookup for /s/<slug>. Only published apps. */
export async function getPublishedSite(slug: string): Promise<{ html: string; title: string } | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin.from('crew_sites').select('html, title').eq('slug', slug).eq('published', true).maybeSingle();
  return (data || null) as { html: string; title: string } | null;
}

// ---------------------------------------------------------------------------
// GitHub push via the REST API. The owner's token is used for this one request
// and is never stored, logged or returned.
// ---------------------------------------------------------------------------
async function gh(token: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'busmo-crew',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  return { status: res.status, json };
}

function ghError(step: string, r: { status: number; json: any }) {
  const msg = String(r.json?.message || '').slice(0, 160);
  if (r.status === 401) return new Error('GitHub rejected the token. Check it has not expired.');
  if (r.status === 403 || r.status === 404)
    return new Error(`GitHub refused to ${step}. Make sure the token can access this repo (Contents: read and write${step === 'create the repo' ? ', Administration: read and write' : ''}).`);
  return new Error(`GitHub could not ${step}${msg ? `: ${msg}` : ''}.`);
}

function b64(text: string) {
  return Buffer.from(text, 'utf8').toString('base64');
}

export async function pushSiteToGitHub(
  businessId: string,
  id: string,
  input: { token?: unknown; repo?: unknown; createRepo?: unknown; makePublicWithPages?: unknown }
) {
  const site = await getSite(businessId, id);
  if (!site?.html) throw new Error('App not found.');
  const token = checkGithubToken(input.token);
  const { owner: wantedOwner, name } = parseRepo(input.repo || site.slug || site.title);
  const withPages = input.makePublicWithPages === true;

  const me = await gh(token, 'GET', '/user');
  if (me.status !== 200) throw ghError('read your account', me);
  const login: string = me.json.login;
  const owner = wantedOwner || login;

  let repo = await gh(token, 'GET', `/repos/${owner}/${name}`);
  if (repo.status === 404 && input.createRepo !== false) {
    const created =
      owner === login
        ? await gh(token, 'POST', '/user/repos', {
            name,
            private: !withPages,
            auto_init: true,
            description: `${site.title} - built with Busmo Crew`,
          })
        : await gh(token, 'POST', `/orgs/${owner}/repos`, { name, private: !withPages, auto_init: true });
    if (created.status !== 201) throw ghError('create the repo', created);
    repo = { status: 200, json: created.json };
  }
  if (repo.status !== 200) throw ghError('open the repo', repo);
  const branch: string = repo.json.default_branch || 'main';

  async function put(path: string, content: string, message: string, onlyIfMissing = false) {
    const existing = await gh(token, 'GET', `/repos/${owner}/${name}/contents/${path}?ref=${encodeURIComponent(branch)}`);
    if (existing.status === 200 && onlyIfMissing) return;
    const r = await gh(token, 'PUT', `/repos/${owner}/${name}/contents/${path}`, {
      message,
      content: b64(content),
      branch,
      ...(existing.status === 200 && existing.json?.sha ? { sha: existing.json.sha } : {}),
    });
    if (r.status !== 200 && r.status !== 201) throw ghError(`save ${path}`, r);
  }

  await put('index.html', site.html, `Update ${site.title} (v${site.version}) from Busmo Crew`);
  await put(
    'README.md',
    `# ${site.title}\n\nBuilt with [Busmo Crew](https://www.busmo.io/crew).\n\nOpen \`index.html\` in a browser to run it.\n`,
    'Add README',
    true
  );

  let pages: string | null = null;
  let pagesNote: string | null = null;
  if (withPages) {
    if (repo.json.private) {
      pagesNote = 'The repo is private, so GitHub Pages may need a paid GitHub plan. Make the repo public to host it free.';
    } else {
      const pg = await gh(token, 'POST', `/repos/${owner}/${name}/pages`, { source: { branch, path: '/' } });
      if (pg.status === 201 || pg.status === 409) {
        pages = pagesUrl(owner, name);
        pagesNote = pg.status === 201 ? 'GitHub Pages is switching on. The site can take a minute or two to appear.' : null;
      } else {
        pagesNote = 'The code was pushed, but GitHub Pages could not be turned on. Give the token Pages: read and write, or enable Pages in the repo settings.';
      }
    }
  }

  const repoUrl = `https://github.com/${owner}/${name}`;
  const admin = getSupabaseAdmin();
  await admin
    .from('crew_sites')
    .update({ github_repo: `${owner}/${name}`, github_pages_url: pages, github_pushed_at: new Date().toISOString() })
    .eq('business_id', businessId)
    .eq('id', id);
  return { repoUrl, pagesUrl: pages, note: pagesNote };
}
