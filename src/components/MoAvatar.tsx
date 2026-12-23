'use client';

import styles from './MoAvatar.module.css';

export type MoState = 'idle' | 'thinking' | 'celebrating';

const SRC: Record<MoState, string> = {
  idle: '/mo/mo-waving.svg',
  thinking: '/mo/mo-thinking.svg',
  celebrating: '/mo/mo-celebrating.svg',
};

/** MO mascot presence, Muse-avatar style: gentle idle bob/breathe,
 *  head-tilt + pulsing dots while thinking, happy bounce when celebrating.
 *  Decorative (alt=""); surrounding copy carries the meaning. */
export function MoAvatar({
  state = 'idle',
  size = 40,
  animated = true,
}: {
  state?: MoState;
  size?: number;
  animated?: boolean;
}) {
  return (
    <span
      className={`${styles.wrap} ${animated ? styles[state] : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <img src={SRC[state]} alt="" width={512} height={512} draggable={false} />
      {state === 'thinking' && animated ? (
        <span className={styles.dots}>
          <span />
          <span />
          <span />
        </span>
      ) : null}
    </span>
  );
}
