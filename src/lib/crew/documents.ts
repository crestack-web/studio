/** Crew documents (server): quotes, invoices, reports, letters and spreadsheets. */
import { getSupabaseAdmin } from '@/lib/supabase-server';
import type { CrewDocument, DocKind, DocSummary } from './doc-shared';

const MAX_CONTENT = 200_000;
const ID = /^[0-9a-f-]{36}$/i;

function summary(r: any): DocSummary {
  return {
    id: String(r.id),
    title: String(r.title || 'Untitled'),
    kind: r.kind === 'spreadsheet' ? 'spreadsheet' : 'document',
    agent: String(r.agent || 'mo'),
    updatedAt: String(r.updated_at || r.created_at || ''),
    size: typeof r.content === 'string' ? r.content.length : Number(r.size || 0),
  };
}

export async function createDocument(
  businessId: string,
  input: { title: string; kind?: string; content: string; agent?: string; userId?: string }
): Promise<DocSummary> {
  const title = String(input.title || '').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Untitled document';
  const content = String(input.content || '').slice(0, MAX_CONTENT);
  if (!content.trim()) throw new Error('The document is empty.');
  const kind: DocKind = input.kind === 'spreadsheet' ? 'spreadsheet' : 'document';
  const { data, error } = await getSupabaseAdmin()
    .from('crew_documents')
    .insert({ business_id: businessId, title, kind, content, agent: input.agent || 'mo', created_by: input.userId || null })
    .select('id,title,kind,agent,content,created_at,updated_at')
    .single();
  if (error) {
    if (/crew_documents/.test(error.message)) throw new Error('Documents need database update 0045.');
    throw new Error(error.message);
  }
  return summary(data);
}

export async function listDocuments(businessId: string): Promise<{ available: boolean; documents: DocSummary[] }> {
  const { data, error } = await getSupabaseAdmin()
    .from('crew_documents')
    .select('id,title,kind,agent,created_at,updated_at')
    .eq('business_id', businessId)
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error) {
    console.warn('[crew] documents', error.message);
    return { available: false, documents: [] };
  }
  return { available: true, documents: (data || []).map(summary) };
}

export async function getDocument(businessId: string, id: string): Promise<CrewDocument | null> {
  if (!ID.test(id)) return null;
  const { data, error } = await getSupabaseAdmin()
    .from('crew_documents')
    .select('id,title,kind,agent,content,created_at,updated_at')
    .eq('business_id', businessId)
    .eq('id', id)
    .maybeSingle();
  if (error || !data) return null;
  return { ...summary(data), content: String(data.content || ''), createdAt: String(data.created_at || '') };
}

export async function updateDocument(businessId: string, id: string, patch: { title?: string; content?: string }): Promise<CrewDocument> {
  if (!ID.test(id)) throw new Error('Document not found.');
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof patch.title === 'string' && patch.title.trim()) update.title = patch.title.replace(/\s+/g, ' ').trim().slice(0, 150);
  if (typeof patch.content === 'string') update.content = patch.content.slice(0, MAX_CONTENT);
  const { error } = await getSupabaseAdmin().from('crew_documents').update(update).eq('business_id', businessId).eq('id', id);
  if (error) throw new Error(error.message);
  const doc = await getDocument(businessId, id);
  if (!doc) throw new Error('Document not found.');
  return doc;
}

export async function deleteDocument(businessId: string, id: string) {
  if (!ID.test(id)) throw new Error('Document not found.');
  const { error } = await getSupabaseAdmin().from('crew_documents').delete().eq('business_id', businessId).eq('id', id);
  if (error) throw new Error(error.message);
  return listDocuments(businessId);
}

export async function documentsForPrompt(businessId: string): Promise<string> {
  const { documents } = await listDocuments(businessId).catch(() => ({ documents: [] as DocSummary[] }));
  return documents
    .slice(0, 6)
    .map((d) => `- ${d.id} · "${d.title}" (${d.kind})`)
    .join('\n');
}
