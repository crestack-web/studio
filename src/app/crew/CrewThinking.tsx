'use client';

/**
 * Live "crew at work" status shown while a reply is being prepared.
 * Steps mirror what the server really does for each request: read the
 * message, (in Crew HQ) pick teammates, read the business records, write
 * the answer. It advances on a timer and never claims a step finished
 * before the reply arrives; the last step stays active until then.
 */
import { useEffect, useState } from 'react';
import styles from './Crew.module.css';

function topicStep(q: string): string {
  const s = q.toLowerCase();
  if (/owe|debt|credit|collect|follow.?up/.test(s)) return 'Going through who owes you';
  if (/stock|restock|inventory|run(ning)? (low|out)|supplier/.test(s)) return 'Checking your stock levels';
  if (/sale|sold|revenue|profit|cash|expense|spend|margin|week|month|today/.test(s)) return 'Reading your sales and money';
  return 'Looking through your records';
}

export default function CrewThinking({
  room,
  question,
  name,
  avatar,
}: {
  room: string;
  question: string;
  name: string;
  avatar: string;
}) {
  const isHQ = room === 'mo' || room === 'crew';
  const steps = isHQ
    ? ['Reading your request', `${name} is picking the right teammates`, topicStep(question), 'Writing your answer']
    : [`${name} is reading your message`, topicStep(question), 'Writing your answer'];
  const [idx, setIdx] = useState(0);
  const [secs, setSecs] = useState(0);

  useEffect(() => {
    const step = window.setInterval(() => setIdx((i) => Math.min(i + 1, steps.length - 1)), 1700);
    const clock = window.setInterval(() => setSecs((s) => s + 1), 1000);
    return () => {
      window.clearInterval(step);
      window.clearInterval(clock);
    };
  }, [steps.length]);

  return (
    <div className={styles.msgRow} role="status" aria-live="polite">
      <img className={`${styles.msgAvatar} ${styles.thinkAvatar}`} src={avatar} alt="" />
      <div className={styles.thinkCard}>
        {steps.slice(0, idx).map((s) => (
          <div key={s} className={styles.thinkDone}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12l5 5L20 7" />
            </svg>
            {s}
          </div>
        ))}
        <div className={styles.thinkNow}>
          <span className={styles.thinkOrb} aria-hidden />
          <span className={styles.thinkShimmer}>{steps[idx]}</span>
          {secs >= 5 && <span className={styles.thinkTime}>{secs}s</span>}
        </div>
      </div>
    </div>
  );
}
