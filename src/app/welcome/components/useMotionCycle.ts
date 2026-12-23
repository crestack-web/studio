'use client';

// Shared looping-animation driver for the welcome motion graphics:
// cycles steps on an interval, pauses off-screen and when the user
// pauses it, and freezes on the final state for prefers-reduced-motion.

import { useEffect, useRef, useState } from 'react';

export function useMotionCycle(stepCount: number, stepMs: number) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const [reduced, setReduced] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    if (mq.matches) setStep(stepCount - 1);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [stepCount]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const animating = playing && inView && !reduced;

  useEffect(() => {
    if (!animating) return;
    const id = setInterval(() => setStep((s) => (s + 1) % stepCount), stepMs);
    return () => clearInterval(id);
  }, [animating, stepCount, stepMs]);

  const jumpTo = (i: number) => {
    setStep(i);
    setPlaying(false);
  };

  return { step, setStep, playing, setPlaying, reduced, animating, rootRef, jumpTo };
}
