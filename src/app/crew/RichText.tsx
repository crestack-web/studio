'use client';

/** Renders crew text with document cards, images and links (https only); everything else as plain text. */
import styles from './Crew.module.css';
import { splitRich } from '@/lib/crew/web-shared';

export function openCrewDoc(id: string) {
  window.dispatchEvent(new CustomEvent('crew:open-doc', { detail: { id } }));
}

export default function RichText({ text }: { text: string }) {
  const parts = splitRich(text);
  return (
    <>
      {parts.map((p, i) =>
        p.type === 'text' ? (
          <span key={i}>{p.text}</span>
        ) : p.type === 'doc' ? (
          <button key={i} type="button" className={styles.docCard} onClick={() => openCrewDoc(p.id)}>
            <span className={styles.docIcon}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <path d="M14 3v5h5M8.5 13h7M8.5 16.5h5" />
              </svg>
            </span>
            <span className={styles.docCardText}>
              <strong>{p.title}</strong>
              <span>Open · edit · download PDF or Word</span>
            </span>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={styles.docCardArrow}>
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        ) : p.type === 'image' ? (
          <a key={i} href={p.url} target="_blank" rel="noopener noreferrer" className={styles.richImgLink}>
            <img src={p.url} alt={p.alt} className={styles.richImg} loading="lazy" />
          </a>
        ) : (
          <a key={i} href={p.url} target="_blank" rel="noopener noreferrer nofollow" className={styles.richLink}>
            {p.text}
          </a>
        )
      )}
    </>
  );
}
