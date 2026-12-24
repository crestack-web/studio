'use client';

import { useEffect, useState } from 'react';
import styles from './MoAvatar.module.css';

export type MoState = 'idle' | 'thinking' | 'celebrating' | 'lockin';
export type MoLoadingPhase = 'thinking' | 'lockin';

/** Transparent static poses (640px WebP in SVG wrappers) — MO floats on the
 *  page surface in Ask MO, no lavender box/frame. Welcome-page poses keep
 *  their framed lavender cards and use the non-`-t` assets. */
const SRC: Record<MoState, string> = {
  idle: '/mo/mo-waving-t.svg',
  thinking: '/mo/mo-thinking-t.svg',
  celebrating: '/mo/mo-celebrating-t.svg',
  lockin: '/mo/mo-lockin-t.svg',
};

/** Seamless transparent animated-WebP loops (256px, ~340-397KB raw;
 *  idle/thinking 10fps, lock-in MacBook loop 8fps) wrapped in SVG like
 *  the static poses. Only used where `loop` is set
 *  (header / empty state / loading row) — small per-message avatars stay
 *  static transparent poses. */
const LOOP_SRC: Partial<Record<MoState, string>> = {
  idle: '/mo/mo-idle-loop.svg',
  thinking: '/mo/mo-thinking-loop.svg',
  lockin: '/mo/mo-lockin-loop.svg',
};

/** After this long loading, MO escalates thinking → lock-in working loop. */
const LOCKIN_AFTER_MS = 6000;

/** Single shared loading phase per Ask MO surface, so the header avatar,
 *  loading row, status text and send button all switch thinking → lock-in
 *  at the same moment (one loading system, mirroring mo-sell Ask MO). */
export function useMoLoadingPhase(active: boolean): MoLoadingPhase {
  const [phase, setPhase] = useState<MoLoadingPhase>('thinking');
  useEffect(() => {
    setPhase('thinking');
    if (!active) return;
    const id = setTimeout(() => setPhase('lockin'), LOCKIN_AFTER_MS);
    return () => clearTimeout(id);
  }, [active]);
  return phase;
}

/** MO mascot presence, Muse-avatar style. With `loop`, idle = look-around
 *  loop, thinking/lockin = the loading loops (phase owned by the surface via
 *  useMoLoadingPhase). Without `loop`, static transparent poses get the CSS
 *  bob/bounce. prefers-reduced-motion swaps loops for static transparent
 *  poses via <picture> source media, so the loop file is not even
 *  downloaded. Decorative (alt=""); surrounding copy carries the meaning. */
export function MoAvatar({
  state = 'idle',
  size = 40,
  animated = true,
  loop = false,
}: {
  state?: MoState;
  size?: number;
  animated?: boolean;
  loop?: boolean;
}) {
  const loopSrc = loop && animated ? LOOP_SRC[state] : undefined;

  return (
    <span
      className={`${styles.wrap} ${animated && !loopSrc ? styles[state] : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {loopSrc ? (
        <picture>
          <source media="(prefers-reduced-motion: reduce)" srcSet={SRC[state]} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={loopSrc}
            alt=""
            width={256}
            height={256}
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        </picture>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={SRC[state]} alt="" width={640} height={640} draggable={false} />
      )}
    </span>
  );
}

/** The one Ask MO loading indicator (mirrors mo-sell): transparent MO loop
 *  (thinking → lock-in after 6s via the shared phase) + status text + three
 *  green dots. No bubble, no spinner. */
export function MoLoadingRow({
  phase,
  text,
  size = 48,
}: {
  phase: MoLoadingPhase;
  text: string;
  size?: number;
}) {
  return (
    <div className={styles.loadingRow} role="status" aria-live="polite">
      <MoAvatar state={phase} size={size} loop />
      <span className={styles.loadingText}>{text}</span>
      <span className={styles.loadingDots} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </div>
  );
}
