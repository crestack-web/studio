/**
 * Crew documents: shared parsing and export helpers (client, server, tests).
 * Documents are Markdown; spreadsheets are CSV.
 */

export type DocKind = 'document' | 'spreadsheet';
export type DocSummary = { id: string; title: string; kind: DocKind; agent: string; updatedAt: string; size: number };
export type CrewDocument = DocSummary & { content: string; createdAt: string };

export type Run = { text: string; bold?: boolean; italic?: boolean; code?: boolean };
export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'code'; text: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'hr' };

const DOC_MARKER = /\[\[doc:([0-9a-f-]{36})\|([^\]]{1,160})\]\]/gi;
export function docMarker(id: string, title: string): string {
  return `[[doc:${id}|${String(title || 'Document').replace(/[\[\]|\n]/g, ' ').trim().slice(0, 150)}]]`;
}
export function docMarkerRegex(): RegExp {
  return new RegExp(DOC_MARKER.source, 'gi');
}

function splitRow(line: string): string[] {
  let l = line.trim();
  if (l.startsWith('|')) l = l.slice(1);
  if (l.endsWith('|')) l = l.slice(0, -1);
  return l.split('|').map((c) => c.trim());
}

export function parseBlocks(md: string): Block[] {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ type: 'paragraph', text: para.join(' ').trim() });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) {
      flush();
      continue;
    }
    if (t.startsWith('```')) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      out.push({ type: 'code', text: code.join('\n') });
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(t);
    if (h) {
      flush();
      out.push({ type: 'heading', level: Math.min(3, h[1].length) as 1 | 2 | 3, text: h[2].replace(/\s+#+$/, '').trim() });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      flush();
      out.push({ type: 'hr' });
      continue;
    }
    if (t.startsWith('|') && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].trim())) {
      flush();
      const head = splitRow(t);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(splitRow(lines[i++]));
      i--;
      out.push({ type: 'table', head, rows: rows.map((r) => head.map((_, c) => r[c] ?? '')) });
      continue;
    }
    const ul = /^[-*+]\s+(.*)$/.exec(t);
    const ol = /^\d+[.)]\s+(.*)$/.exec(t);
    if (ul || ol) {
      flush();
      const ordered = Boolean(ol);
      const text = (ul || ol)![1];
      const last = out[out.length - 1];
      if (last && last.type === 'list' && last.ordered === ordered) last.items.push(text);
      else out.push({ type: 'list', ordered, items: [text] });
      continue;
    }
    const q = /^>\s?(.*)$/.exec(t);
    if (q) {
      flush();
      const last = out[out.length - 1];
      if (last && last.type === 'quote') last.text += ' ' + q[1];
      else out.push({ type: 'quote', text: q[1] });
      continue;
    }
    para.push(t);
  }
  flush();
  return out;
}

/** Inline Markdown: **bold**, *italic* / _italic_, `code`, [text](url) -> text. */
export function parseInline(text: string): Run[] {
  const src = String(text || '').replace(/\[([^\]]+)\]\((?:[^)\s]+)\)/g, '$1');
  const runs: Run[] = [];
  const re = /\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) runs.push({ text: src.slice(last, m.index) });
    if (m[1] || m[2]) runs.push({ text: m[1] || m[2], bold: true });
    else if (m[3] || m[4]) runs.push({ text: m[3] || m[4], italic: true });
    else runs.push({ text: m[5], code: true });
    last = m.index + m[0].length;
  }
  if (last < src.length) runs.push({ text: src.slice(last) });
  return runs.filter((r) => r.text);
}

export function plainInline(text: string): string {
  return parseInline(text)
    .map((r) => r.text)
    .join('');
}

/** CSV / semicolon / tab separated text to rows. */
export function parseCsv(text: string): string[][] {
  const src = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!src) return [];
  const first = src.split('\n')[0];
  const delim = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell.trim());
  rows.push(row);
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
}

/** Text the built-in PDF fonts can draw (WinAnsi). */
export function pdfSafe(text: string): string {
  return String(text || '')
    .replace(/\u20a6\s?/g, 'NGN ')
    .replace(/[\u2018\u2019\u201b]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2022\u25cf\u25aa]/g, '\u2022')
    .replace(/[^\x20-\x7e\xa1-\xff\u2022\u20ac]/g, '');
}

export function fileBase(title: string): string {
  return (
    String(title || 'document')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 60) || 'document'
  );
}

function esc(s: string): string {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function inlineHtml(text: string): string {
  return parseInline(text)
    .map((r) => (r.bold ? `<b>${esc(r.text)}</b>` : r.italic ? `<i>${esc(r.text)}</i>` : r.code ? `<code>${esc(r.text)}</code>` : esc(r.text)))
    .join('');
}

/** Word-compatible HTML (.doc) for a document or spreadsheet. */
export function wordHtml(title: string, content: string, kind: DocKind, brand?: { logoUrl?: string; footer?: string }): string {
  const blocks: Block[] = kind === 'spreadsheet' ? (() => {
    const rows = parseCsv(content);
    return rows.length ? [{ type: 'table', head: rows[0], rows: rows.slice(1) } as Block] : [];
  })() : parseBlocks(content);
  const body = blocks
    .map((b) => {
      switch (b.type) {
        case 'heading':
          return `<h${b.level}>${inlineHtml(b.text)}</h${b.level}>`;
        case 'paragraph':
          return `<p>${inlineHtml(b.text)}</p>`;
        case 'list':
          return `<${b.ordered ? 'ol' : 'ul'}>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join('')}</${b.ordered ? 'ol' : 'ul'}>`;
        case 'quote':
          return `<blockquote>${inlineHtml(b.text)}</blockquote>`;
        case 'code':
          return `<pre>${esc(b.text)}</pre>`;
        case 'hr':
          return '<hr/>';
        case 'table':
          return `<table><thead><tr>${b.head.map((h) => `<th>${inlineHtml(h)}</th>`).join('')}</tr></thead><tbody>${b.rows
            .map((r) => `<tr>${r.map((c) => `<td>${inlineHtml(c)}</td>`).join('')}</tr>`)
            .join('')}</tbody></table>`;
      }
    })
    .join('\n');
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#111827;line-height:1.45}h1{font-size:20pt;color:#0f766e}h2{font-size:15pt}h3{font-size:12.5pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d1d5db;padding:5pt 7pt;text-align:left;vertical-align:top}th{background:#eef6f5}blockquote{border-left:3pt solid #0f766e;margin-left:0;padding-left:10pt;color:#374151}pre{font-family:Consolas,monospace;background:#f3f4f6;padding:8pt}</style></head>
<body>${brand?.logoUrl && /^https:\/\//.test(brand.logoUrl) ? `<p style="text-align:right"><img src="${esc(brand.logoUrl)}" width="64" alt=""/></p>` : ''}<h1>${esc(title)}</h1>${body}${brand?.footer ? `<hr/><p style="font-size:9pt;color:#6b7280;text-align:center">${esc(brand.footer)}</p>` : ''}</body></html>`;
}

export function docWordCount(content: string): number {
  return (String(content || '').match(/\S+/g) || []).length;
}
