// Pure helpers for the app/site studio: split one HTML file into readable
// files and highlight code without any dependencies. Safe on client and server.

export type SiteLang = 'html' | 'css' | 'js';
export type SiteFile = { name: string; lang: SiteLang; code: string };
export type TokType = 'txt' | 'com' | 'str' | 'kw' | 'num' | 'tag' | 'attr' | 'fn' | 'prop' | 'punct';
export type Tok = { t: TokType; v: string };

function dedent(s: string): string {
  const lines = String(s || '').replace(/^\s*\n/, '').replace(/\s+$/, '').split('\n');
  const ind = Math.min(...lines.filter((l) => l.trim()).map((l) => (l.match(/^[ \t]*/) || [''])[0].length));
  const cut = Number.isFinite(ind) ? ind : 0;
  return lines.map((l) => l.slice(Math.min(cut, (l.match(/^[ \t]*/) || [''])[0].length))).join('\n');
}

/** index.html + styles.css + script.js, the way a developer would lay it out. */
export function splitSiteFiles(html: string): SiteFile[] {
  const css: string[] = [];
  const js: string[] = [];
  let page = String(html || '').replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, body: string) => {
    if (!body.trim()) return '';
    css.push(dedent(body));
    return css.length === 1 ? '<link rel="stylesheet" href="styles.css">' : '';
  });
  page = page.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs: string, body: string) => {
    if (/\bsrc\s*=/i.test(attrs) || /type\s*=\s*["']?(application\/(ld\+)?json|text\/template|importmap)/i.test(attrs) || !body.trim()) return m;
    js.push(dedent(body));
    return js.length === 1 ? '<script src="script.js"></script>' : '';
  });
  page = page.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const files: SiteFile[] = [{ name: 'index.html', lang: 'html', code: page + '\n' }];
  if (css.length) files.push({ name: 'styles.css', lang: 'css', code: css.join('\n\n') + '\n' });
  if (js.length) files.push({ name: 'script.js', lang: 'js', code: js.join('\n\n') + '\n' });
  return files;
}

const JS_KW =
  'const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|from|export|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|this|null|undefined|true|false|void|delete|yield';
const JS_RE = new RegExp(
  [
    String.raw`(\/\/[^\n]*|\/\*[\s\S]*?\*\/)`,
    String.raw`(\x60(?:\\[\s\S]|[^\x60\\])*\x60|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")`,
    String.raw`\b(${JS_KW})\b`,
    String.raw`(\b\d+(?:\.\d+)?\b)`,
    String.raw`([A-Za-z_$][\w$]*)(?=\s*\()`,
    String.raw`([{}()[\];,.=<>+\-*/!&|?:]+)`,
  ].join('|'),
  'g'
);
const JS_TYPES: TokType[] = ['com', 'str', 'kw', 'num', 'fn', 'punct'];

const CSS_RE = new RegExp(
  [
    String.raw`(\/\*[\s\S]*?\*\/)`,
    String.raw`('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")`,
    String.raw`(@[\w-]+)`,
    String.raw`(--?[A-Za-z][\w-]*|[a-z][\w-]*)(?=\s*:[^{};]*(?:;|\}|$))`,
    String.raw`(#[0-9a-fA-F]{3,8}\b|-?\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|vmin|vmax|s|ms|fr|deg|ch)?)`,
    String.raw`([.#][A-Za-z_][\w-]*|::?[a-z-]+)`,
    String.raw`([{}();:,>+~])`,
  ].join('|'),
  'g'
);
const CSS_TYPES: TokType[] = ['com', 'str', 'kw', 'prop', 'num', 'fn', 'punct'];

function scan(code: string, re: RegExp, types: TokType[]): Tok[] {
  const out: Tok[] = [];
  let last = 0;
  re.lastIndex = 0;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    if (!m[0]) {
      re.lastIndex++;
      continue;
    }
    if (m.index > last) out.push({ t: 'txt', v: code.slice(last, m.index) });
    const g = m.slice(1).findIndex((x) => x !== undefined);
    out.push({ t: g >= 0 ? types[g] : 'txt', v: m[0] });
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push({ t: 'txt', v: code.slice(last) });
  return out;
}

function scanHtml(code: string): Tok[] {
  const out: Tok[] = [];
  const re = /(<!--[\s\S]*?-->)|(<!DOCTYPE[^>]*>)|(<\/?[A-Za-z][\w:-]*)([^>]*?)(\/?>)/gi;
  let last = 0;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    if (m.index > last) out.push({ t: 'txt', v: code.slice(last, m.index) });
    if (m[1]) out.push({ t: 'com', v: m[1] });
    else if (m[2]) out.push({ t: 'kw', v: m[2] });
    else {
      out.push({ t: 'tag', v: m[3] });
      const attrs = m[4] || '';
      const ar = /([\w:@.-]+)|(=)|("[^"]*"|'[^']*')/g;
      let al = 0;
      for (let a = ar.exec(attrs); a; a = ar.exec(attrs)) {
        if (a.index > al) out.push({ t: 'txt', v: attrs.slice(al, a.index) });
        out.push({ t: a[1] ? 'attr' : a[2] ? 'punct' : 'str', v: a[0] });
        al = a.index + a[0].length;
      }
      if (al < attrs.length) out.push({ t: 'txt', v: attrs.slice(al) });
      out.push({ t: 'tag', v: m[5] });
    }
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push({ t: 'txt', v: code.slice(last) });
  return out;
}

/** Highlighted tokens, split into lines for a numbered code view. */
export function highlightLines(code: string, lang: SiteLang): Tok[][] {
  const src = String(code || '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const toks = lang === 'html' ? scanHtml(src) : lang === 'css' ? scan(src, CSS_RE, CSS_TYPES) : scan(src, JS_RE, JS_TYPES);
  const lines: Tok[][] = [[]];
  for (const tok of toks) {
    const parts = tok.v.split('\n');
    parts.forEach((p, i) => {
      if (i > 0) lines.push([]);
      if (p) lines[lines.length - 1].push({ t: tok.t, v: p });
    });
  }
  return lines;
}

export function fileBytes(code: string): string {
  const n = new TextEncoder().encode(code).length;
  return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
}
