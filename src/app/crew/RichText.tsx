'use client';

/** Renders crew text with images and links (https only), everything else as plain text. */
import styles from './Crew.module.css';
import { splitRich } from '@/lib/crew/web-shared';

export default function RichText({ text }: { text: string }) {
  const parts = splitRich(text);
  return (
    <>
      {parts.map((p, i) =>
        p.type === 'text' ? (
          <span key={i}>{p.text}</span>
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
