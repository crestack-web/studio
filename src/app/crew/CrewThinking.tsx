'use client';

/**
 * One-line "crew at work" status. Each step replaces the previous one with a
 * short fade/slide; nothing stacks. Steps mirror what the server does for a
 * request and advance on a timer; the last step holds until the reply lands.
 */
import { useEffect, useState } from 'react';
import styles from './Crew.module.css';

function topicStep(q: string): string {
  const s = q.toLowerCase();
  if (/owe|debt|credit|collect|follow.?up/.test(s)) return 'Going through who owes you';
  if (/stock|restock|inventory|run(ning)? (low|out)|supplier/.test(s)) return 'Checking your stock';
  if (/sale|sold|revenue|profit|cash|expense|spend|margin|week|month|today/.test(s)) return 'Reading your sales';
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
    ? ['Thinking', `${name} is picking teammates`, topicStep(question), 'Writing your answer']
    : ['Thinking', topicStep(question), 'Writing your answer'];
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => setIdx((i) => Math.min(i + 1, steps.length - 1)), 1800);
    return () => window.clearInterval(t);
  }, [steps.length]);

  return (
    <div className={styles.msgRow} role="status" aria-live="polite">
      <img className={styles.msgAvatar} src={avatar} alt="" />
      <div className={styles.thinkLine}>
        <span className={styles.thinkOrb} aria-hidden />
        <span key={idx} className={`${styles.thinkText} ${styles.thinkShimmer}`}>
          {steps[idx]}
        </span>
      </div>
    </div>
  );
}
