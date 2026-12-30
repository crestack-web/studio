'use client';

/**
 * 3D MO for Live Talk — the actual soft-3D MO (same character as the
 * welcome/Ask MO pose pack), animated like a call avatar:
 *
 *  - talking/listening/idle: face-forward 3D MO. Mouth viseme crossfades
 *    between the closed-smile and open-mouth 3D renders, driven ONLY by
 *    MO's real TTS playback amplitude (analyser) while speaking.
 *    Continuous life: breathing, blink, gaze drift, head tilt, listening
 *    nods scaled by the owner's mic level — smooth, never a stiff loop.
 *  - working (thinking): same 3D MO at a desk with a proper realistic
 *    MacBook (thin aluminium body, keyboard deck + trackpad, glowing
 *    screen with code/dashboard activity), headphones on, typing bob,
 *    screen-glow pulse. Face fully visible above the laptop.
 *
 * State accuracy: mode comes only from the real Live Talk pipeline phase
 * (speaking→talking, thinking→working, listening→listening). Motion is
 * rAF writing transforms/opacity directly; reduced-motion is static.
 */
import { useEffect, useRef } from 'react';
import styles from './MoCallAvatar.module.css';

export type MoMode = 'idle' | 'listening' | 'talking' | 'working';

export default function MoCallAvatar({
  mode,
  analyserRef,
  micLevelRef,
  size = 280,
}: {
  mode: MoMode;
  analyserRef?: React.RefObject<AnalyserNode | null>;
  micLevelRef?: React.RefObject<number>;
  size?: number;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const q = (s: string) => root.querySelector<HTMLElement>(s);
    const talk = q('[data-scene="talk"]');
    const work = q('[data-scene="work"]');
    const body = q('[data-rig="body"]');
    const mouth = q('[data-rig="mouth"]');
    const lids = Array.from(root.querySelectorAll<HTMLElement>('[data-lid]'));
    const glow = q('[data-rig="glow"]');
    const code = Array.from(root.querySelectorAll<HTMLElement>('[data-code]'));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let raf = 0;
    let open = 0;
    let blinkAt = performance.now() + 1600;
    let blinkT = -1;
    let gazeX = 0, gazeY = 0, gazeTX = 0, gazeTY = 0, gazeAt = 0;
    let workMix = modeRef.current === 'working' ? 1 : 0;
    const wave = new Uint8Array(256);

    const frame = (now: number) => {
      const m = modeRef.current;
      const t = now / 1000;

      // Smooth scene transition talk <-> working.
      const target = m === 'working' ? 1 : 0;
      workMix += (target - workMix) * (reduced ? 1 : 0.055);
      if (talk) {
        talk.style.opacity = String(1 - workMix);
        talk.style.transform = `translateY(${workMix * 12}px) scale(${1 - workMix * 0.045})`;
      }
      if (work) {
        work.style.opacity = String(workMix);
        work.style.transform = `translateY(${(1 - workMix) * 16}px) scale(${0.965 + workMix * 0.035})`;
      }
      if (reduced) { raf = requestAnimationFrame(frame); return; }

      // Lip-sync: real TTS amplitude only, only while speaking.
      let targetOpen = 0;
      if (m === 'talking') {
        const an = analyserRef?.current;
        if (an) {
          an.getByteTimeDomainData(wave);
          let sum = 0;
          for (let i = 0; i < wave.length; i++) { const v = (wave[i] - 128) / 128; sum += v * v; }
          targetOpen = Math.min(1, Math.sqrt(sum / wave.length) * 4.4);
        } else {
          targetOpen = Math.max(0, 0.5 + 0.42 * Math.sin(t * 11) * Math.sin(t * 3.7 + 1.3));
        }
      }
      open += (targetOpen - open) * (targetOpen > open ? 0.6 : 0.3); // fast attack, soft release
      if (mouth) {
        mouth.style.opacity = String(Math.min(1, open * 1.6));
        mouth.style.transform = `scaleY(${0.985 + open * 0.02})`;
      }

      // Blink.
      if (now > blinkAt && blinkT < 0) { blinkT = now; blinkAt = now + 2100 + Math.random() * 2900; }
      let lid = 0;
      if (blinkT >= 0) {
        const p = (now - blinkT) / 200;
        if (p >= 1) blinkT = -1; else lid = Math.sin(p * Math.PI);
      }
      lids.forEach((el) => { el.style.transform = `scaleY(${lid})`; el.style.opacity = String(lid > 0.02 ? 1 : 0); });

      // Gaze drift: listening attentive, talking engaged, idle wanders.
      if (now > gazeAt) {
        gazeAt = now + 1300 + Math.random() * 2300;
        const spread = m === 'listening' ? 2.2 : m === 'talking' ? 3.2 : 5;
        gazeTX = (Math.random() - 0.5) * spread;
        gazeTY = (Math.random() - 0.5) * spread * 0.45 + (m === 'working' ? 2 : 0);
      }
      gazeX += (gazeTX - gazeX) * 0.06;
      gazeY += (gazeTY - gazeY) * 0.06;

      // Continuous body life.
      const mic = micLevelRef?.current ?? 0;
      const breathe = Math.sin(t * 1.45) * 3;
      const nod = m === 'listening' ? Math.sin(t * 2.05) * (1.4 + Math.min(1, mic * 8) * 2.8) : 0;
      const emphasis = m === 'talking' ? open * 3 : 0;
      const typing = m === 'working' ? Math.abs(Math.sin(t * 6.4)) * 2.2 + Math.sin(t * 12.7) * 0.7 : 0;
      const tilt = m === 'listening'
        ? Math.sin(t * 0.5) * 1.7
        : m === 'working'
          ? Math.sin(t * 0.75) * 0.55
          : Math.sin(t * 0.65) * 1.05;
      if (body) {
        body.style.transform =
          `translate(${gazeX}px, ${breathe + nod + emphasis + typing + gazeY}px) rotate(${tilt}deg) scale(${1 + Math.sin(t * 1.45) * 0.006})`;
      }

      // Working: screen glow breathing + code activity sweep.
      if (workMix > 0.02) {
        if (glow) glow.style.opacity = String(0.32 + Math.sin(t * 2.3) * 0.14 + Math.sin(t * 7.1) * 0.05);
        code.forEach((line, i) => {
          const cycle = (t * 0.6 + i * 0.17) % 1.7;
          const w = Math.min(1, cycle);
          line.style.transform = `scaleX(${0.12 + w * 0.88})`;
          line.style.opacity = String(0.25 + w * 0.7);
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={rootRef}
      className={styles.rig}
      style={{ width: size, height: size * 1.12 }}
      role="img"
      aria-label="MO"
    >
      <div data-rig="body" className={styles.body}>
        {/* Talking / listening / idle: face-forward 3D MO */}
        <div data-scene="talk" className={styles.scene}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mo/mo-call-listening.svg" alt="" draggable={false} className={styles.mo} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mo/mo-call-talking.svg" alt="" draggable={false} data-rig="mouth" className={`${styles.mo} ${styles.mouth}`} />
          <span data-lid className={`${styles.lid} ${styles.lidL}`} aria-hidden />
          <span data-lid className={`${styles.lid} ${styles.lidR}`} aria-hidden />
        </div>

        {/* Working: 3D MO at a desk, proper MacBook, screen alive */}
        <div data-scene="work" className={`${styles.scene} ${styles.workScene}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mo/mo-call-working.svg" alt="" draggable={false} className={styles.mo} />
          <span data-rig="glow" className={styles.glow} aria-hidden />
          <span className={styles.codeBox} aria-hidden>
            {['#7bebd4', '#e7a961', '#c4b5fd', '#1db954', '#f5c9a0'].map((c, i) => (
              <span key={i} data-code className={styles.code} style={{ background: c, width: `${58 + (i % 3) * 16}%` }} />
            ))}
          </span>
        </div>
      </div>
      <span className={styles.shadow} aria-hidden />
    </div>
  );
}
