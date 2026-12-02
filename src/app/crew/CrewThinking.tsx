'use client';

/**
 * One-line "crew at work" status that describes the actual job: looking at a
 * photo, designing a post, laying out an invoice, searching the web, checking
 * a site, reading sales… Steps advance on their own timings; the last holds
 * until the reply lands, with a gentle note if it takes a while.
 */
import { useEffect, useMemo, useState } from 'react';
import styles from './Crew.module.css';
import { planThinking, slowNote, predictAgent } from '@/lib/crew/thinking-shared';

export default function CrewThinking({
  room,
  question,
  photos = 0,
  files = [],
  nameFor,
  avatarFor,
}: {
  room: string;
  question: string;
  photos?: number;
  files?: string[];
  nameFor: (id: string) => string;
  avatarFor: (id: string) => string;
}) {
  const steps = useMemo(() => planThinking({ question, photos, files, room, nameFor }), [question, photos, files.join('|'), room]); // eslint-disable-line react-hooks/exhaustive-deps
  const [idx, setIdx] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    setIdx(0);
    setElapsed(0);
    const started = Date.now();
    const tick = window.setInterval(() => setElapsed(Date.now() - started), 1000);
    return () => window.clearInterval(tick);
  }, [steps]);

  useEffect(() => {
    const ms = steps[idx]?.ms || 0;
    if (!ms || idx >= steps.length - 1) return;
    const t = window.setTimeout(() => setIdx((i) => Math.min(i + 1, steps.length - 1)), ms);
    return () => window.clearTimeout(t);
  }, [idx, steps]);

  // Show the teammate who is most likely doing the work once Mo has handed it over.
  const isHQ = room === 'mo' || room === 'crew';
  const worker = isHQ && idx > 0 ? predictAgent(question) || 'mo' : isHQ ? 'mo' : room;
  const note = slowNote(elapsed, steps);

  return (
    <div className={styles.tRow} role="status" aria-live="polite">
      <img key={worker} className={`${styles.tAvatar} ${styles.thinkAvatar}`} src={avatarFor(worker)} alt="" />
      <div className={styles.thinkCol}>
        <div className={styles.thinkLine}>
          <span className={styles.thinkOrb} aria-hidden />
          <span key={idx} className={`${styles.thinkText} ${styles.thinkShimmer}`}>
            {steps[idx]?.text || 'Working on it'}
          </span>
        </div>
        <div className={styles.thinkMeta}>
          <span className={styles.thinkDots} aria-hidden>
            {steps.map((_, i) => (
              <i key={i} className={i < idx ? styles.thinkDone : i === idx ? styles.thinkNow : ''} />
            ))}
          </span>
          {elapsed >= 4000 && <span>{Math.round(elapsed / 1000)}s</span>}
          {note && <span>· {note}</span>}
        </div>
      </div>
    </div>
  );
}
