'use client';

/** Small actions under a crew reply: copy, and thumbs up/down that teach the crew. */
import { useState } from 'react';
import styles from './Crew.module.css';

export default function MsgActions({ agent, text, getToken }: { agent: string; text: string; getToken: () => Promise<string> }) {
  const [copied, setCopied] = useState(false);
  const [rated, setRated] = useState<'up' | 'down' | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text.replace(/\[\[doc:[0-9a-f-]{36}\|([^\]]+)\]\]/gi, '$1').replace(/!\[[^\]]*\]\(([^)]+)\)/g, '$1'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  async function rate(rating: 'up' | 'down') {
    if (rated) return;
    const note = rating === 'down' ? window.prompt('What should have been better? (optional)') || '' : '';
    setRated(rating);
    try {
      const t = await getToken();
      await fetch('/api/crew', {
        method: 'POST',
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'feedback', agent, rating, excerpt: text.slice(0, 240), note }),
      });
    } catch {
      /* ignore */
    }
  }

  const icon = (d: string) => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );

  return (
    <div className={styles.msgActions}>
      <button type="button" onClick={copy} aria-label="Copy reply" title={copied ? 'Copied' : 'Copy'}>
        {copied ? icon('M5 12l5 5L20 7') : icon('M9 9h10v10H9zM5 15V5h10')}
      </button>
      <button type="button" onClick={() => rate('up')} aria-label="Good reply" title="Good reply" aria-pressed={rated === 'up'} className={rated === 'up' ? styles.msgActOn : ''} disabled={Boolean(rated)}>
        {icon('M7 10v11H4V10zM7 10l4-7a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7')}
      </button>
      <button type="button" onClick={() => rate('down')} aria-label="Bad reply" title="Bad reply" aria-pressed={rated === 'down'} className={rated === 'down' ? styles.msgActOn : ''} disabled={Boolean(rated)}>
        {icon('M17 14V3h3v11zM17 14l-4 7a2 2 0 0 1-3-2l1-5H5a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 6.4 3H17')}
      </button>
      {rated && <span className={styles.msgActNote}>Thanks, the crew will remember</span>}
    </div>
  );
}
