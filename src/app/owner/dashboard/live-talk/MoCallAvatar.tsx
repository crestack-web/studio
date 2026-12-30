'use client';

/**
 * Rigged MO for Live Talk — one canonical character (public/mo-thinking.svg
 * anatomy: round peach face #F5C9A0, flat dark-brown hair cap #2C1A0E,
 * large dark oval eyes + white glints, orange blush, wide smile, no
 * nose/ears, green #1DB954 body/V-neck) in two modes, like a call avatar:
 *
 *  - talking/listening/idle: face-forward, lip-sync from the TTS analyser
 *    (amplitude + spectral balance, smoothed), blink, gaze, breathing,
 *    listening nods/tilts.
 *  - working (thinking): the SAME MO at a realistic desk — detailed laptop
 *    (bezel, glowing screen with live UI/code activity, keyboard deck,
 *    trackpad), hands typing, headphones, desk surface, soft shadows.
 *
 * All motion is rAF writing transforms directly (no React re-render per
 * frame). prefers-reduced-motion renders a static pose.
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
  /** AnalyserNode tapped on MO's TTS playback, when available. */
  analyserRef?: React.RefObject<AnalyserNode | null>;
  /** 0..1 user mic level, for listening reactions. */
  micLevelRef?: React.RefObject<number>;
  size?: number;
}) {
  const rootRef = useRef<SVGSVGElement | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    const svg = rootRef.current;
    if (!svg) return;
    const q = (s: string) => svg.querySelector<SVGGElement>(s);
    const head = q('[data-rig="head"]');
    const eyes = q('[data-rig="eyes"]');
    const lids = q('[data-rig="lids"]');
    const mouthOpen = svg.querySelector<SVGEllipseElement>('[data-rig="mouth-open"]');
    const mouthSmile = svg.querySelector<SVGPathElement>('[data-rig="mouth-smile"]');
    const talkScene = q('[data-scene="talk"]');
    const workScene = q('[data-scene="work"]');
    const handL = q('[data-rig="hand-l"]');
    const handR = q('[data-rig="hand-r"]');
    const workHead = q('[data-rig="work-head"]');
    const codeLines = Array.from(svg.querySelectorAll<SVGRectElement>('[data-code]'));
    const cursor = svg.querySelector<SVGRectElement>('[data-cursor]');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let raf = 0;
    let open = 0; // smoothed mouth openness 0..1
    let wide = 0.6; // mouth width factor (spectral balance)
    let blinkAt = performance.now() + 1800;
    let blinkT = -1;
    let gazeX = 0, gazeY = 0, gazeTX = 0, gazeTY = 0, gazeAt = 0;
    let workMix = modeRef.current === 'working' ? 1 : 0;
    const freq = new Uint8Array(128);
    const wave = new Uint8Array(256);

    const frame = (now: number) => {
      const m = modeRef.current;
      const t = now / 1000;

      // --- smooth mode crossfade (talk <-> working scene) ---
      const target = m === 'working' ? 1 : 0;
      workMix += (target - workMix) * (reduced ? 1 : 0.06);
      if (talkScene) {
        talkScene.style.opacity = String(1 - workMix);
        talkScene.style.transform = `translateY(${workMix * 10}px) scale(${1 - workMix * 0.04})`;
      }
      if (workScene) {
        workScene.style.opacity = String(workMix);
        workScene.style.transform = `translateY(${(1 - workMix) * 14}px) scale(${0.97 + workMix * 0.03})`;
        workScene.style.pointerEvents = workMix > 0.5 ? 'auto' : 'none';
      }

      if (reduced) { raf = requestAnimationFrame(frame); return; }

      // --- lip-sync: analyser amplitude + spectral balance, smoothed ---
      let targetOpen = 0;
      if (m === 'talking') {
        const an = analyserRef?.current;
        if (an) {
          an.getByteTimeDomainData(wave);
          let sum = 0;
          for (let i = 0; i < wave.length; i++) { const v = (wave[i] - 128) / 128; sum += v * v; }
          const rms = Math.sqrt(sum / wave.length);
          targetOpen = Math.min(1, rms * 4.2);
          an.getByteFrequencyData(freq);
          let lo = 0, hi = 0;
          for (let i = 2; i < 24; i++) lo += freq[i];
          for (let i = 24; i < 80; i++) hi += freq[i];
          const ratio = hi / Math.max(1, lo + hi); // brighter -> wider mouth
          wide += (0.45 + ratio * 0.75 - wide) * 0.18;
        } else {
          // Browser-voice fallback: speech-like envelope, never robotic-flat.
          targetOpen = Math.max(0, 0.45 + 0.4 * Math.sin(t * 11) * Math.sin(t * 3.7 + 1.3));
          wide += (0.65 + 0.2 * Math.sin(t * 5.1) - wide) * 0.1;
        }
      }
      // Fast attack, slower release = natural jaw.
      open += (targetOpen - open) * (targetOpen > open ? 0.55 : 0.28);
      if (mouthOpen) {
        mouthOpen.setAttribute('rx', String(7 + wide * 9));
        mouthOpen.setAttribute('ry', String(0.8 + open * 10.5));
        mouthOpen.setAttribute('cy', String(196 + open * 3));
        mouthOpen.style.opacity = String(Math.min(1, open * 3));
      }
      if (mouthSmile) mouthSmile.style.opacity = String(1 - Math.min(1, open * 2.4));

      // --- blink ---
      if (now > blinkAt && blinkT < 0) { blinkT = now; blinkAt = now + 2200 + Math.random() * 2800; }
      let lid = 0;
      if (blinkT >= 0) {
        const p = (now - blinkT) / 190;
        if (p >= 1) blinkT = -1; else lid = Math.sin(p * Math.PI);
      }
      if (lids) lids.style.transform = `scaleY(${0.06 + lid * 0.94})`;

      // --- gaze: listening = attentive on user; working = screen; idle wanders ---
      if (now > gazeAt) {
        gazeAt = now + 1400 + Math.random() * 2200;
        if (m === 'listening') { gazeTX = (Math.random() - 0.5) * 3; gazeTY = -0.5 + Math.random(); }
        else if (m === 'working') { gazeTX = (Math.random() - 0.5) * 6; gazeTY = 3.2; }
        else if (m === 'talking') { gazeTX = (Math.random() - 0.5) * 4; gazeTY = (Math.random() - 0.5) * 2; }
        else { gazeTX = (Math.random() - 0.5) * 8; gazeTY = (Math.random() - 0.5) * 3; }
      }
      gazeX += (gazeTX - gazeX) * 0.07;
      gazeY += (gazeTY - gazeY) * 0.07;
      if (eyes) eyes.style.transform = `translate(${gazeX}px, ${gazeY}px)`;

      // --- head/body life: breathing, listening nods, talking emphasis ---
      const mic = micLevelRef?.current ?? 0;
      const breathe = Math.sin(t * 1.5) * 2.2;
      const nod = m === 'listening' ? Math.sin(t * 2.1) * (1.2 + Math.min(1, mic * 8) * 2.4) : 0;
      const emphasis = m === 'talking' ? open * 2.6 : 0;
      const tilt = m === 'listening' ? Math.sin(t * 0.55) * 2.4 : m === 'working' ? Math.sin(t * 0.8) * 1.1 : Math.sin(t * 0.7) * 1.4;
      if (head) head.style.transform = `translateY(${breathe + nod + emphasis}px) rotate(${tilt}deg)`;
      if (workHead) workHead.style.transform = `translateY(${breathe * 0.55 + Math.sin(t * 2.6) * 0.7}px) rotate(${tilt * 0.7}deg)`;

      // --- typing hands + live screen activity (working) ---
      if (workMix > 0.02) {
        const typeL = Math.max(0, Math.sin(t * 13.5)) * 3.4 + Math.max(0, Math.sin(t * 7.3 + 2)) * 1.6;
        const typeR = Math.max(0, Math.sin(t * 12.1 + Math.PI)) * 3.4 + Math.max(0, Math.sin(t * 8.9)) * 1.6;
        if (handL) handL.style.transform = `translate(${Math.sin(t * 3.1) * 2.4}px, ${-typeL}px)`;
        if (handR) handR.style.transform = `translate(${Math.sin(t * 2.7 + 1) * 2.4}px, ${-typeR}px)`;
        codeLines.forEach((line, i) => {
          const cycle = (t * 0.55 + i * 0.16) % 1.6;
          const w = cycle < 1 ? cycle : 1;
          line.style.transform = `scaleX(${0.15 + w * 0.85})`;
          line.style.opacity = String(0.35 + w * 0.6);
        });
        if (cursor) cursor.style.opacity = Math.sin(t * 5.2) > 0 ? '1' : '0.15';
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <svg
      ref={rootRef}
      className={styles.rig}
      viewBox="0 0 480 360"
      width={size}
      height={size * 0.75}
      role="img"
      aria-label="MO"
    >
      <defs>
        <linearGradient id="moDesk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9a37e" /><stop offset="1" stopColor="#a87f57" />
        </linearGradient>
        <linearGradient id="moScreen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1d2b3a" /><stop offset="1" stopColor="#101a26" />
        </linearGradient>
        <linearGradient id="moDeck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a4149" /><stop offset="1" stopColor="#22272e" />
        </linearGradient>
        <radialGradient id="moGlow" cx="0.5" cy="0.42" r="0.55">
          <stop offset="0" stopColor="#7bebd4" stopOpacity="0.28" /><stop offset="1" stopColor="#7bebd4" stopOpacity="0" />
        </radialGradient>
        <clipPath id="moScreenClip"><rect x="168" y="128" width="144" height="92" rx="5" /></clipPath>
      </defs>

      {/* ============ WORKING SCENE: MO at a real desk ============ */}
      <g data-scene="work" className={styles.scene}>
        <ellipse cx="240" cy="332" rx="196" ry="16" fill="#1c1917" opacity="0.14" />
        {/* wall hint + plant */}
        <circle cx="86" cy="96" r="34" fill="#1db954" opacity="0.10" />
        <g opacity="0.9">
          <path d="M64 300 q-4-34 8-52 M74 300 q2-40 20-54 M84 300 q8-30 26-40" stroke="#178a43" strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M56 300 h44 l-6 30 h-32 Z" fill="#b5651d" />
        </g>
        {/* MO behind desk: same canonical head/body, headphones on */}
        <g data-rig="work-head" className={styles.head}>
          {/* raised so face/eyes/headphones clear the laptop screen */}
          <g transform="translate(0 -36)">
          <ellipse cx="240" cy="238" rx="62" ry="34" fill="#1db954" />
          <rect x="222" y="196" width="36" height="34" rx="12" fill="#f5c9a0" />
          <polygon points="228,202 252,202 246,232 234,232" fill="#1db954" />
          <circle cx="240" cy="146" r="58" fill="#f5c9a0" />
          <path d="M182 136 C182 92 298 92 298 136 L298 118 C298 82 182 82 182 118 Z" fill="#2c1a0e" />
          <ellipse cx="218" cy="148" rx="9" ry="11" fill="#1a2b3c" />
          <ellipse cx="262" cy="148" rx="9" ry="11" fill="#1a2b3c" />
          <circle cx="221" cy="144" r="3" fill="#fff" /><circle cx="265" cy="144" r="3" fill="#fff" />
          <ellipse cx="198" cy="162" rx="10" ry="6" fill="#f4a535" opacity="0.45" />
          <ellipse cx="282" cy="162" rx="10" ry="6" fill="#f4a535" opacity="0.45" />
          <path d="M226 170 Q240 178 254 170" stroke="#cc7a3a" strokeWidth="4" strokeLinecap="round" fill="none" />
          {/* headphones */}
          <path d="M184 142 a58 58 0 0 1 112 0" stroke="#22272e" strokeWidth="10" fill="none" strokeLinecap="round" />
          <rect x="172" y="132" width="20" height="38" rx="9" fill="#22272e" />
          <rect x="288" y="132" width="20" height="38" rx="9" fill="#22272e" />
          <rect x="177" y="140" width="10" height="22" rx="5" fill="#1db954" />
          <rect x="293" y="140" width="10" height="22" rx="5" fill="#1db954" />
          </g>
        </g>
        {/* desk */}
        <rect x="52" y="296" width="376" height="16" rx="5" fill="url(#moDesk)" />
        <rect x="52" y="296" width="376" height="4" rx="2" fill="#e0c09a" />
        <rect x="76" y="312" width="12" height="34" fill="#8a6844" />
        <rect x="392" y="312" width="12" height="34" fill="#8a6844" />
        {/* mug */}
        <g><rect x="368" y="268" width="30" height="28" rx="5" fill="#6b3fe7" /><path d="M398 274 q16 4 0 16" stroke="#6b3fe7" strokeWidth="6" fill="none" /><path d="M376 260 q3-6 0-12 M388 260 q3-6 0-12" stroke="#b8ab9c" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.7" /></g>
        {/* laptop shrunk + lowered so it never hides MO's face */}
        <g transform="translate(43 48) scale(0.82)">
        <ellipse cx="240" cy="300" rx="118" ry="10" fill="#1c1917" opacity="0.18" />
        <rect x="158" y="118" width="164" height="112" rx="10" fill="#14181d" />
        <rect x="168" y="128" width="144" height="92" rx="5" fill="url(#moScreen)" />
        <g clipPath="url(#moScreenClip)">
          <rect x="168" y="128" width="144" height="16" fill="#243447" />
          <circle cx="178" cy="136" r="3" fill="#ff5f57" /><circle cx="188" cy="136" r="3" fill="#febc2e" /><circle cx="198" cy="136" r="3" fill="#28c840" />
          <rect x="216" y="132" width="72" height="8" rx="4" fill="#31465e" />
          <rect x="168" y="144" width="34" height="76" fill="#16222f" />
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} x="174" y={152 + i * 13} width={22 - (i % 3) * 5} height="6" rx="3" fill={i === 1 ? '#1db954' : '#33506e'} />
          ))}
          {[
            ['#7bebd4', 58], ['#e7a961', 84], ['#c4b5fd', 46], ['#7bebd4', 92], ['#f5c9a0', 64], ['#1db954', 76],
          ].map(([c, w], i) => (
            <rect key={i} data-code x={210 + (i % 3) * 8} y={152 + i * 11} width={w as number} height="6" rx="3" fill={c as string} className={styles.code} />
          ))}
          <rect data-cursor x="214" y="206" width="7" height="10" fill="#7bebd4" />
          <rect x="168" y="128" width="144" height="92" fill="url(#moGlow)" />
        </g>
        <circle cx="240" cy="123" r="2.4" fill="#3a4149" />
        {/* keyboard deck in perspective */}
        <polygon points="146,230 334,230 356,296 124,296" fill="url(#moDeck)" />
        <polygon points="146,230 334,230 340,248 140,248" fill="#454e59" opacity="0.55" />
        {[0, 1, 2].map((r) =>
          Array.from({ length: 12 }).map((_, c) => (
            <rect key={`${r}-${c}`} x={158 + c * 13.6 - r * 3} y={254 + r * 11} width="11" height="8" rx="2" fill="#4b545f" opacity={0.75 - r * 0.12} />
          ))
        )}
        <rect x="196" y="272" width="88" height="9" rx="4" fill="#4b545f" opacity="0.8" />
        <rect x="212" y="284" width="56" height="9" rx="4" fill="#39414b" />
        {/* arms + typing hands over the deck */}
        <path d="M196 246 q-26 26 -18 44" stroke="#1db954" strokeWidth="20" fill="none" strokeLinecap="round" />
        <path d="M284 246 q26 26 18 44" stroke="#1db954" strokeWidth="20" fill="none" strokeLinecap="round" />
        <g data-rig="hand-l" className={styles.hand}>
          <ellipse cx="188" cy="288" rx="17" ry="10" fill="#f5c9a0" />
          {[0, 1, 2, 3].map((i) => <rect key={i} x={176 + i * 8} y="292" width="6" height="11" rx="3" fill="#f5c9a0" />)}
        </g>
        <g data-rig="hand-r" className={styles.hand}>
          <ellipse cx="292" cy="288" rx="17" ry="10" fill="#f5c9a0" />
          {[0, 1, 2, 3].map((i) => <rect key={i} x={280 + i * 8} y="292" width="6" height="11" rx="3" fill="#f5c9a0" />)}
        </g>
        </g>
      </g>

      {/* ============ TALKING SCENE: face-forward canonical MO ============ */}
      <g data-scene="talk" className={styles.scene}>
        <ellipse cx="240" cy="330" rx="120" ry="13" fill="#1c1917" opacity="0.12" />
        <g data-rig="head" className={styles.head}>
          <ellipse cx="240" cy="292" rx="86" ry="46" fill="#1db954" />
          <rect x="214" y="238" width="52" height="46" rx="16" fill="#f5c9a0" />
          <polygon points="222,244 258,244 249,284 231,284" fill="#1db954" />
          <circle cx="240" cy="150" r="92" fill="#f5c9a0" />
          <path d="M148 134 C148 62 332 62 332 134 L332 104 C332 44 148 44 148 104 Z" fill="#2c1a0e" />
          <g data-rig="eyes" className={styles.eyes}>
            <ellipse cx="204" cy="152" rx="14" ry="17" fill="#1a2b3c" />
            <ellipse cx="276" cy="152" rx="14" ry="17" fill="#1a2b3c" />
            <circle cx="209" cy="145" r="5" fill="#fff" />
            <circle cx="281" cy="145" r="5" fill="#fff" />
          </g>
          <g data-rig="lids" className={styles.lids}>
            <ellipse cx="204" cy="152" rx="15" ry="18" fill="#f5c9a0" />
            <ellipse cx="276" cy="152" rx="15" ry="18" fill="#f5c9a0" />
          </g>
          <ellipse cx="172" cy="180" rx="16" ry="9" fill="#f4a535" opacity="0.45" />
          <ellipse cx="308" cy="180" rx="16" ry="9" fill="#f4a535" opacity="0.45" />
          <ellipse data-rig="mouth-open" cx="240" cy="196" rx="14" ry="1" fill="#7c3f21" opacity="0" />
          <ellipse cx="240" cy="200" rx="8" ry="3" fill="#d97b6c" opacity="0.55" />
          <path data-rig="mouth-smile" d="M206 188 Q240 212 274 188" stroke="#cc7a3a" strokeWidth="6" strokeLinecap="round" fill="none" />
        </g>
      </g>
    </svg>
  );
}
