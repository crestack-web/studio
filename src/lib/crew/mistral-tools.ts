/**
 * Crew tools that run on Mistral's hosted connectors (Conversations API):
 *  - web search with sources (web_search)
 *  - image generation (image_generation), saved to Supabase Storage
 */
import { getSupabaseAdmin } from '@/lib/supabase-server';

const API = 'https://api.mistral.ai/v1';
const MEDIA_BUCKET = 'crew-media';

async function converse(inputs: string, tools: Array<Record<string, unknown>>, model: string): Promise<any> {
  const key = process.env.MISTRAL_API_KEY;
  if (!key) throw new Error('The AI service is not configured.');
  const res = await fetch(`${API}/conversations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, inputs, tools, store: false, completion_args: { temperature: 0.3 } }),
    signal: AbortSignal.timeout(75000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(JSON.stringify({ event: 'crew_tool_failed', tool: tools[0]?.type, status: res.status, detail: detail.slice(0, 300) }));
    throw new Error(`The ${String(tools[0]?.type || 'tool').replace('_', ' ')} service is unavailable right now (${res.status}).`);
  }
  return res.json();
}

function chunksOf(json: any): any[] {
  const out: any[] = [];
  for (const entry of json?.outputs || []) {
    if (entry?.type !== 'message.output') continue;
    if (typeof entry.content === 'string') out.push({ type: 'text', text: entry.content });
    else if (Array.isArray(entry.content)) out.push(...entry.content);
  }
  return out;
}

export type WebSource = { title: string; url: string };

export async function webSearch(query: string): Promise<{ text: string; sources: WebSource[] }> {
  const q = String(query || '').trim().slice(0, 400);
  if (!q) throw new Error('Nothing to search for.');
  const json = await converse(
    `Search the web and answer concisely with the key facts, figures and dates. Question: ${q}`,
    [{ type: 'web_search' }],
    process.env.CREW_SEARCH_MODEL || 'mistral-medium-latest'
  );
  let text = '';
  const sources: WebSource[] = [];
  const seen = new Set<string>();
  for (const c of chunksOf(json)) {
    if (c?.type === 'text') text += String(c.text || '');
    else if (c?.type === 'tool_reference' && c.url && /^https?:\/\//.test(String(c.url))) {
      const url = String(c.url);
      if (!seen.has(url)) {
        seen.add(url);
        sources.push({ title: String(c.title || c.source || new URL(url).hostname).slice(0, 120), url });
      }
    }
  }
  return { text: text.trim(), sources: sources.slice(0, 8) };
}

async function downloadFile(fileId: string): Promise<Buffer> {
  const res = await fetch(`${API}/files/${encodeURIComponent(fileId)}/content`, {
    headers: { Authorization: `Bearer ${process.env.MISTRAL_API_KEY}`, Accept: 'application/octet-stream' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Could not download the image (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

export async function storeImage(businessId: string, bytes: Buffer, ext: string): Promise<string> {
  const admin = getSupabaseAdmin();
  const safeBiz = String(businessId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'crew';
  const path = `${safeBiz}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const type = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
  let up = await admin.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) {
    await admin.storage.createBucket(MEDIA_BUCKET, { public: true, fileSizeLimit: 10 * 1024 * 1024 }).catch(() => null);
    up = await admin.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: type, upsert: false });
  }
  if (up.error) throw new Error(`Could not save the image: ${up.error.message}`);
  return admin.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function generateImage(
  prompt: string,
  businessId: string,
  size?: { width: number; height: number }
): Promise<{ url: string; caption: string }> {
  const p = String(prompt || '').trim().slice(0, 2500);
  if (!p) throw new Error('Describe the image to create.');
  const json = await converse(
    `Generate one image. Do not add text to the image unless asked. Image: ${p}`,
    [{ type: 'image_generation' }],
    process.env.CREW_IMAGE_MODEL || 'mistral-medium-latest'
  );
  const file = chunksOf(json).find((c) => c?.type === 'tool_file' && c.file_id);
  if (!file) throw new Error('The image service did not return an image. Try describing it differently.');
  let bytes = await downloadFile(String(file.file_id));
  let ext = String(file.file_type || 'png').toLowerCase().replace(/[^a-z]/g, '') || 'png';
  if (size) {
    // Crop to the exact platform size, keeping the most interesting part.
    try {
      const sharp = (await import('sharp')).default;
      bytes = await sharp(bytes)
        .resize(size.width, size.height, { fit: 'cover', position: sharp.strategy.attention })
        .jpeg({ quality: 90, mozjpeg: true })
        .toBuffer();
      ext = 'jpg';
    } catch (e: any) {
      console.warn('[crew] image resize failed', e?.message);
    }
  }
  const url = await storeImage(businessId, bytes, ext);
  return { url, caption: p.slice(0, 80) };
}

/** Save a photo the owner attached in chat (data URL from the browser). */
export async function storeDataUrlImage(businessId: string, dataUrl: string): Promise<string> {
  const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('That photo format is not supported. Use JPG, PNG or WebP.');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > 3_000_000) throw new Error('That photo is too large.');
  return storeImage(businessId, bytes, m[1] === 'jpeg' ? 'jpg' : m[1]);
}
