'use client';

/**
 * Crew message renderer: Markdown (bold, lists, headings, tables, links) with
 * copyable code boxes, document cards ([[doc:id|title]]) and https images.
 * Raw HTML is never rendered.
 */
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styles from './Crew.module.css';
import { docMarkerRegex } from '@/lib/crew/doc-shared';

export function openCrewDoc(id: string) {
  window.dispatchEvent(new CustomEvent('crew:open-doc', { detail: { id } }));
}

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  }
  return (
    <div className={styles.codeBox}>
      <div className={styles.codeHead}>
        <span>{lang && lang !== 'text' ? lang.toUpperCase() : 'Ready to copy'}</span>
        <button type="button" onClick={copy} aria-label="Copy">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {copied ? <path d="M5 12l5 5L20 7" /> : <path d="M9 9h10v10H9zM5 15V5h10" />}
          </svg>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className={styles.codePre}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function DocCard({ id, title }: { id: string; title: string }) {
  return (
    <button type="button" className={styles.docCard} onClick={() => openCrewDoc(id)}>
      <span className={styles.docIcon}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5M8.5 13h7M8.5 16.5h5" />
        </svg>
      </span>
      <span className={styles.docCardText}>
        <strong>{title}</strong>
        <span>Open · edit · download PDF or Word</span>
      </span>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={styles.docCardArrow}>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

const components: any = {
  a: ({ href, children }: any) =>
    typeof href === 'string' && /^(https?:|mailto:|tel:)/i.test(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={styles.richLink}>
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: ({ src, alt }: any) =>
    typeof src === 'string' && /^https:\/\//i.test(src) ? (
      <a href={src} target="_blank" rel="noopener noreferrer" className={styles.richImgLink}>
        <img src={src} alt={alt || 'Image'} className={styles.richImg} loading="lazy" />
      </a>
    ) : null,
  pre: ({ children }: any) => <>{children}</>,
  code: ({ node, className, children }: any) => {
    const text = String(children ?? '').replace(/\n$/, '');
    const lang = /language-([\w+-]+)/.exec(className || '')?.[1];
    const multiLine = node?.position && node.position.start.line !== node.position.end.line;
    return lang || multiLine ? <CodeBlock code={text} lang={lang} /> : <code className={styles.mdInline}>{children}</code>;
  },
  table: ({ children }: any) => (
    <div className={styles.mdTableWrap}>
      <table className={styles.mdTable}>{children}</table>
    </div>
  ),
};

export default function RichText({ text }: { text: string }) {
  const src = String(text || '');
  const parts: Array<{ md: string } | { id: string; title: string }> = [];
  const re = docMarkerRegex();
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) parts.push({ md: src.slice(last, m.index) });
    parts.push({ id: m[1], title: m[2] });
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push({ md: src.slice(last) });
  return (
    <div className={styles.md}>
      {parts.map((p, i) =>
        'md' in p ? (
          p.md.trim() ? (
            <ReactMarkdown key={i} remarkPlugins={[remarkGfm]} components={components}>
              {p.md}
            </ReactMarkdown>
          ) : null
        ) : (
          <DocCard key={i} id={p.id} title={p.title} />
        )
      )}
    </div>
  );
}
