/**
 * Build a clean, branded PDF from a crew document (Markdown) or spreadsheet (CSV).
 * Runs in the browser with pdf-lib (already a dependency); load it with import().
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { parseBlocks, parseInline, parseCsv, pdfSafe, plainInline, type Block, type DocKind } from './doc-shared';

const ACCENT = rgb(0.059, 0.463, 0.431);
const INK = rgb(0.067, 0.094, 0.153);
const MUTED = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.84, 0.86, 0.88);
const HEAD_FILL = rgb(0.93, 0.965, 0.96);

type Fonts = { regular: PDFFont; bold: PDFFont; italic: PDFFont; boldItalic: PDFFont; mono: PDFFont };
type Word = { text: string; font: PDFFont; size: number };

export async function buildPdf(doc: {
  title: string;
  content: string;
  kind: DocKind;
  byline?: string;
  /** Brand logo bytes (PNG or JPEG) and a contact line for the footer. */
  logo?: Uint8Array;
  footer?: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const title = pdfSafe(doc.title || 'Document');
  pdf.setTitle(title);
  pdf.setCreator('Busmo Crew');
  pdf.setProducer('Busmo Crew');
  const fonts: Fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
    boldItalic: await pdf.embedFont(StandardFonts.HelveticaBoldOblique),
    mono: await pdf.embedFont(StandardFonts.Courier),
  };

  let blocks: Block[];
  if (doc.kind === 'spreadsheet') {
    const rows = parseCsv(doc.content);
    blocks = rows.length ? [{ type: 'table', head: rows[0], rows: rows.slice(1) }] : [{ type: 'paragraph', text: '(empty spreadsheet)' }];
  } else {
    blocks = parseBlocks(doc.content);
    if (blocks[0]?.type === 'heading' && plainInline(blocks[0].text).trim().toLowerCase() === (doc.title || '').trim().toLowerCase()) blocks = blocks.slice(1);
  }
  const wide = blocks.some((b) => b.type === 'table' && b.head.length > 6);
  const size: [number, number] = wide ? [841.89, 595.28] : [595.28, 841.89];
  const M = 54;
  const maxW = size[0] - M * 2;
  let page: PDFPage = pdf.addPage(size);
  let y = size[1] - M;

  const newPage = () => {
    page = pdf.addPage(size);
    y = size[1] - M;
  };
  const ensure = (h: number) => {
    if (y - h < M + 18) newPage();
  };

  const fontFor = (r: { bold?: boolean; italic?: boolean; code?: boolean }, base: 'regular' | 'bold' = 'regular') => {
    if (r.code) return fonts.mono;
    const b = r.bold || base === 'bold';
    return b && r.italic ? fonts.boldItalic : b ? fonts.bold : r.italic ? fonts.italic : fonts.regular;
  };

  /** Wrap styled text into lines that fit `width`. */
  const wrap = (text: string, sizePt: number, width: number, base: 'regular' | 'bold' = 'regular', italic = false): Word[][] => {
    const words: Word[] = [];
    for (const r of parseInline(text)) {
      const font = fontFor({ ...r, italic: r.italic || italic }, base);
      for (const part of pdfSafe(r.text).split(/(\s+)/)) {
        if (!part) continue;
        words.push({ text: part, font, size: sizePt });
      }
    }
    const lines: Word[][] = [];
    let line: Word[] = [];
    let w = 0;
    for (const wd of words) {
      const isSpace = /^\s+$/.test(wd.text);
      const ww = wd.font.widthOfTextAtSize(isSpace ? ' ' : wd.text, wd.size);
      if (!isSpace && w + ww > width && line.length) {
        while (line.length && /^\s+$/.test(line[line.length - 1].text)) line.pop();
        lines.push(line);
        line = [];
        w = 0;
      }
      if (isSpace && !line.length) continue;
      line.push(isSpace ? { ...wd, text: ' ' } : wd);
      w += ww;
    }
    if (line.length) lines.push(line);
    return lines.length ? lines : [[]];
  };

  const drawLines = (lines: Word[][], x: number, lineH: number, color = INK) => {
    for (const ln of lines) {
      ensure(lineH);
      let cx = x;
      for (const wd of ln) {
        page.drawText(wd.text, { x: cx, y: y - wd.size, size: wd.size, font: wd.font, color });
        cx += wd.font.widthOfTextAtSize(wd.text, wd.size);
      }
      y -= lineH;
    }
  };

  // Brand logo, top right
  let logoW = 0;
  if (doc.logo && doc.logo.length > 8) {
    try {
      const isPng = doc.logo[0] === 0x89 && doc.logo[1] === 0x50;
      const img = isPng ? await pdf.embedPng(doc.logo) : await pdf.embedJpg(doc.logo);
      const s = Math.min(54 / img.width, 54 / img.height);
      const w = img.width * s;
      const h = img.height * s;
      page.drawImage(img, { x: size[0] - M - w, y: y - h + 4, width: w, height: h });
      logoW = w + 12;
    } catch {
      /* unsupported image: skip the logo */
    }
  }

  // Title block
  for (const ln of wrap(title, 21, maxW - logoW, 'bold')) {
    ensure(28);
    let cx = M;
    for (const wd of ln) {
      page.drawText(wd.text, { x: cx, y: y - 21, size: 21, font: wd.font, color: INK });
      cx += wd.font.widthOfTextAtSize(wd.text, 21);
    }
    y -= 27;
  }
  const byline = pdfSafe(doc.byline || `Prepared by Busmo Crew · ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`);
  page.drawText(byline, { x: M, y: y - 9.5, size: 9.5, font: fonts.regular, color: MUTED });
  y -= 18;
  page.drawRectangle({ x: M, y: y - 2, width: 46, height: 3, color: ACCENT });
  y -= 18;

  for (const b of blocks) {
    switch (b.type) {
      case 'heading': {
        const s = b.level === 1 ? 16 : b.level === 2 ? 13.5 : 12;
        y -= b.level === 1 ? 10 : 8;
        ensure(s * 2.4);
        drawLines(wrap(b.text, s, maxW, 'bold'), M, s * 1.35, b.level === 1 ? ACCENT : INK);
        y -= 3;
        break;
      }
      case 'paragraph':
        drawLines(wrap(b.text, 10.8, maxW), M, 15.4);
        y -= 7;
        break;
      case 'quote': {
        const lines = wrap(b.text, 10.8, maxW - 16, 'regular', true);
        const top = y;
        drawLines(lines, M + 14, 15.4, rgb(0.22, 0.25, 0.31));
        page.drawRectangle({ x: M, y: y + 4, width: 3, height: Math.max(12, Math.min(top - y - 2, 700)), color: ACCENT });
        y -= 7;
        break;
      }
      case 'list':
        b.items.forEach((item, idx) => {
          const lines = wrap(item, 10.8, maxW - 18);
          ensure(15.4);
          const marker = b.ordered ? `${idx + 1}.` : '\u2022';
          page.drawText(marker, { x: M + 2, y: y - 10.8, size: 10.8, font: b.ordered ? fonts.regular : fonts.bold, color: ACCENT });
          drawLines(lines, M + 18, 15.4);
          y -= 2.5;
        });
        y -= 6;
        break;
      case 'code': {
        const codeLines = pdfSafe(b.text).split('\n');
        for (const cl of codeLines) {
          ensure(13);
          page.drawRectangle({ x: M, y: y - 13, width: maxW, height: 13, color: rgb(0.955, 0.96, 0.965) });
          page.drawText(cl.slice(0, 110), { x: M + 6, y: y - 10, size: 9, font: fonts.mono, color: INK });
          y -= 13;
        }
        y -= 8;
        break;
      }
      case 'hr':
        ensure(14);
        y -= 6;
        page.drawLine({ start: { x: M, y }, end: { x: M + maxW, y }, thickness: 0.8, color: LINE });
        y -= 10;
        break;
      case 'table': {
        const cols = b.head.length || 1;
        const all = [b.head, ...b.rows];
        const lens = Array.from({ length: cols }, (_, c) => Math.max(4, ...all.map((r) => Math.min(40, plainInline(r[c] || '').length))));
        const total = lens.reduce((a, n) => a + n, 0);
        const widths = lens.map((n) => Math.max(40, (n / total) * maxW));
        const scale = maxW / widths.reduce((a, n) => a + n, 0);
        for (let i = 0; i < widths.length; i++) widths[i] *= scale;
        const fs = cols > 6 ? 8.6 : 9.8;
        const drawRow = (cells: string[], head: boolean) => {
          const wrapped = cells.map((c, i) => wrap(c || '', fs, widths[i] - 10, head ? 'bold' : 'regular'));
          const h = Math.max(...wrapped.map((l) => l.length)) * (fs * 1.35) + 9;
          if (y - h < M + 18) {
            newPage();
            if (!head) drawRow(b.head, true);
          }
          let x = M;
          if (head) page.drawRectangle({ x: M, y: y - h, width: maxW, height: h, color: HEAD_FILL });
          wrapped.forEach((lines, i) => {
            let ly = y - 5;
            for (const ln of lines) {
              let cx = x + 5;
              for (const wd of ln) {
                page.drawText(wd.text, { x: cx, y: ly - fs, size: fs, font: wd.font, color: INK });
                cx += wd.font.widthOfTextAtSize(wd.text, fs);
              }
              ly -= fs * 1.35;
            }
            x += widths[i];
          });
          page.drawLine({ start: { x: M, y: y - h }, end: { x: M + maxW, y: y - h }, thickness: 0.6, color: LINE });
          if (head) page.drawLine({ start: { x: M, y }, end: { x: M + maxW, y }, thickness: 0.6, color: LINE });
          y -= h;
        };
        y -= 2;
        drawRow(b.head, true);
        for (const r of b.rows) drawRow(r, false);
        y -= 12;
        break;
      }
    }
  }

  const pages = pdf.getPages();
  const contact = pdfSafe(doc.footer || '').slice(0, 140);
  pages.forEach((p, i) => {
    if (contact) {
      const cw = fonts.regular.widthOfTextAtSize(contact, 8);
      p.drawText(contact, { x: (p.getWidth() - cw) / 2, y: 38, size: 8, font: fonts.regular, color: MUTED });
    }
    const label = `${title.slice(0, 60)}  ·  Page ${i + 1} of ${pages.length}`;
    const w = fonts.regular.widthOfTextAtSize(label, 8);
    p.drawText(label, { x: (p.getWidth() - w) / 2, y: 26, size: 8, font: fonts.regular, color: MUTED });
  });
  return pdf.save();
}
