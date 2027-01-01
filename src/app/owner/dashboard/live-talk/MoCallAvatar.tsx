'use client';

/**
 * MO Live Talk avatar — the actual 3D MO, animated from the real call.
 *
 * Why the old one felt like a simulation: speaking was a static pose
 * bouncing on a CSS timer (even while TTS loaded or paused, mouth never
 * moved), listening was a waving loop that ignored the user's voice,
 * and states hard-swapped images. This canvas avatar is driven by the
 * call itself:
 *  - talking: mouth + head bob from the actual TTS analyser amplitude,
 *    still during pauses/silence (browser-voice fallback uses word
 *    boundary pulses that decay to still);
 *  - listening: lean/nod from the user's real mic level;
 *  - working: only while MO is actually thinking/working — face plus
 *    the back of a plain silver MacBook lid (screen faces MO, never
 *    painted on the lid back), typing bob + screen glow on his face;
 *  - blink, gaze drift and breathing throughout; state changes
 *    crossfade instead of hard-swapping.
 * Eye/mouth patch geometry matches the approved preview renders.
 */
import { useEffect, useRef } from 'react';
import {
  blinkAmount,
  mouthScale,
  normalizeAmplitude,
  normalizeMicLevel,
  smoothAmplitude,
  type MoCallState,
} from '@/lib/ask-mo/mo-call-motion';

export type { MoCallState };

const SRC: Record<Exclude<MoCallState, 'idle'>, string> = {
  talking: '/mo/mo-call-talking.svg',
  listening: '/mo/mo-call-listening.svg',
  working: '/mo/mo-call-working.svg',
};

/** Eye boxes + mouth box as fractions, measured on the approved stills. */
const EYES: Record<string, [number, number, number, number][]> = {
  talking: [
    [0.332, 0.398, 0.423, 0.513],
    [0.543, 0.38, 0.634, 0.493],
  ],
  listening: [
    [0.357, 0.383, 0.441, 0.481],
    [0.537, 0.352, 0.616, 0.45],
  ],
  working: [
    [0.405, 0.401, 0.475, 0.481],
    [0.56, 0.394, 0.62, 0.475],
  ],
};
const MOUTH: [number, number, number, number] = [0.43, 0.542, 0.57, 0.613];

type Loaded = { img: HTMLImageElement; clean: HTMLCanvasElement };

function skinFill(ctx: CanvasRenderingContext2D, img: HTMLImageElement, box: number[], S: number) {
  // Fill box with a vertical gradient sampled just above/below it, so the
  // scaled eye/mouth patch sits on clean skin (same trick as the preview).
  const [x0, y0, x1, y1] = box.map((v) => v * S);
  const sample = document.createElement('canvas');
  sample.width = img.naturalWidth;
  sample.height = img.naturalHeight;
  const sctx = sample.getContext('2d');
  if (!sctx) return;
  sctx.drawImage(img, 0, 0);
  const sx = Math.floor(((x0 + x1) / 2 / S) * img.naturalWidth);
  const topY = Math.max(0, Math.floor((y0 / S) * img.naturalHeight) - 8);
  const botY = Math.min(img.naturalHeight - 1, Math.floor((y1 / S) * img.naturalHeight) + 8);
  const top = sctx.getImageData(sx, topY, 1, 1).data;
  const bot = sctx.getImageData(sx, botY, 1, 1).data;
  const grad = ctx.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, `rgb(${top[0]},${top[1]},${top[2]})`);
  grad.addColorStop(1, `rgb(${bot[0]},${bot[1]},${bot[2]})`);
  ctx.fillStyle = grad;
  ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
}

function makeClean(img: HTMLImageElement, state: string, S: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, S, S);
  for (const b of EYES[state]) skinFill(ctx, img, b, S);
  if (state === 'talking') skinFill(ctx, img, MOUTH, S);
  return c;
}

function patch(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  box: number[],
  S: number,
  sy: number,
  dx: number,
  dy: number
) {
  const [x0, y0, x1, y1] = box.map((v) => v * S);
  const w = x1 - x0;
  const h = (y1 - y0) * Math.max(0.06, sy);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x0 + w / 2 + dx, y0 + (y1 - y0) / 2 + dy, w / 2, (y1 - y0) / 2, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(
    img,
    box[0] * img.naturalWidth,
    box[1] * img.naturalHeight,
    (box[2] - box[0]) * img.naturalWidth,
    (box[3] - box[1]) * img.naturalHeight,
    x0 + dx,
    y0 + ((y1 - y0) - h) / 2 + dy,
    w,
    h
  );
  ctx.restore();
}

export function MoCallAvatar({
  state,
  size = 104,
  analyserRef,
  micLevelRef,
  speechPulseRef,
}: {
  state: MoCallState;
  size?: number;
  /** AnalyserNode on MO's TTS audio element — real speech amplitude. */
  analyserRef: React.MutableRefObject<AnalyserNode | null>;
  /** Smoothed user mic RMS from the call pipeline. */
  micLevelRef: React.MutableRefObject<number>;
  /** Browser-voice fallback: set to 1 on each word boundary, decays. */
  speechPulseRef: React.MutableRefObject<number>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<MoCallState>(state);
  const prevRef = useRef<{ state: MoCallState; at: number } | null>(null);
  if (stateRef.current !== state) {
    prevRef.current = { state: stateRef.current, at: performance.now() };
    stateRef.current = state;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const S = 256;
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const loaded: Partial<Record<string, Loaded>> = {};
    let alive = true;
    (Object.keys(SRC) as (keyof typeof SRC)[]).forEach((key) => {
      const img = new Image();
      img.onload = () => {
        if (alive) loaded[key] = { img, clean: makeClean(img, key, S) };
      };
      img.src = SRC[key];
    });

    let raf = 0;
    let amp = 0;
    let mic = 0;
    let blinkAt = performance.now() + 1400;
    const t0 = performance.now();
    const freq = new Uint8Array(2048);

    const drawState = (st: MoCallState, now: number, alpha: number) => {
      const key = st === 'idle' ? 'listening' : st;
      const entry = loaded[key];
      if (!entry) return;
      const t = (now - t0) / 1000;
      const breathe = 1 + 0.006 * Math.sin((t * Math.PI * 2) / 3.2);
      let scale = breathe;
      let dy = 0;
      let rot = 0;
      if (st === 'talking') {
        scale *= 1 + 0.01 * amp;
        dy = -3 * amp;
        rot = 0.01 * Math.sin(t * 2.2) * amp;
      } else if (st === 'listening') {
        scale *= 1 + 0.012 * mic;
        dy = 2.5 * mic;
        rot = 0.018 * Math.sin((t * Math.PI * 2) / 4) + 0.02 * mic;
      } else if (st === 'working') {
        dy = 0.9 * Math.sin(t * 14);
        rot = 0.004 * Math.sin(t * 7);
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(S / 2, S);
      ctx.rotate(rot);
      ctx.scale(scale, scale);
      ctx.translate(-S / 2, -S + dy);

      const frame = document.createElement('canvas');
      frame.width = S;
      frame.height = S;
      const fctx = frame.getContext('2d')!;
      fctx.drawImage(entry.clean, 0, 0);
      const blink = reduced ? 0 : blinkAmount(now, blinkAt);
      const gx = st === 'working' ? 0 : 1.6 * Math.sin(t * (st === 'listening' ? 1.4 : 0.9));
      const gy = st === 'working' ? 2.2 : 0;
      for (const b of EYES[key]) patch(fctx, entry.img, b, S, Math.max(0.08, 1 - blink * 0.92), gx, gy);
      if (st === 'talking') patch(fctx, entry.img, MOUTH, S, mouthScale(amp), 0, 0);
      ctx.drawImage(frame, 0, 0);

      if (st === 'working') {
        const glow = ctx.createRadialGradient(S * 0.5, S * 0.44, 8, S * 0.5, S * 0.44, S * 0.34);
        const flicker = 0.05 + 0.018 * Math.sin(t * 5.3) + 0.012 * Math.sin(t * 13.7);
        glow.addColorStop(0, `rgba(255,214,170,${flicker})`);
        glow.addColorStop(1, 'rgba(255,214,170,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, S, S);
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      if (!alive) return;
      // Real TTS amplitude from the analyser; pulse fallback decays to 0.
      let target = 0;
      const analyser = analyserRef.current;
      if (analyser) {
        const data = freq.subarray(0, analyser.fftSize);
        analyser.getByteTimeDomainData(data as Uint8Array<ArrayBuffer>);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        target = normalizeAmplitude(Math.sqrt(sum / data.length));
      }
      if (speechPulseRef.current > 0) {
        target = Math.max(target, speechPulseRef.current);
        speechPulseRef.current = Math.max(0, speechPulseRef.current - 0.045);
      }
      amp = reduced ? 0 : smoothAmplitude(amp, stateRef.current === 'talking' ? target : 0);
      mic = smoothAmplitude(mic, normalizeMicLevel(micLevelRef.current));
      if (now > blinkAt + 120) blinkAt = now + 2200 + Math.random() * 2400;

      ctx.clearRect(0, 0, S, S);
      const prev = prevRef.current;
      const fade = prev ? Math.min(1, (now - prev.at) / 320) : 1;
      if (prev && fade < 1) drawState(prev.state, now, 1 - fade);
      else prevRef.current = null;
      drawState(stateRef.current, now, fade);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={256}
      height={256}
      style={{ width: size, height: size, borderRadius: '50%', display: 'block' }}
      aria-hidden="true"
    />
  );
}
