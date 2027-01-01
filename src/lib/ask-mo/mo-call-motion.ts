/**
 * MO Live Talk avatar motion math — pure helpers so the "is it real?"
 * behaviour is testable: mouth follows actual speech amplitude and is
 * still in pauses, listening leans with the user's real mic level,
 * working only while MO is actually working (thinking phase).
 */
export type MoCallState = 'talking' | 'listening' | 'working' | 'idle';
export type LiveTalkPhase = 'starting' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'error';

export function moCallStateForPhase(phase: LiveTalkPhase): MoCallState {
  if (phase === 'speaking') return 'talking';
  if (phase === 'thinking') return 'working';
  if (phase === 'listening') return 'listening';
  return 'idle';
}

/** RMS (0..~0.5 for speech) → 0..1 amplitude with a noise floor. */
export function normalizeAmplitude(rmsValue: number): number {
  if (!Number.isFinite(rmsValue) || rmsValue <= 0.008) return 0;
  return Math.min(1, (rmsValue - 0.008) / 0.16);
}

/** Mic RMS from the call pipeline → 0..1 listening reaction. */
export function normalizeMicLevel(level: number): number {
  if (!Number.isFinite(level) || level <= 0.004) return 0;
  return Math.min(1, level * 14);
}

/**
 * Mouth patch vertical scale. Silence (amp 0) = nearly closed and
 * still — the old avatar bounced on a timer even when MO was silent.
 */
export function mouthScale(amp: number): number {
  const a = Math.max(0, Math.min(1, amp));
  return 0.14 + 0.86 * a;
}

/** Smooth amplitude: fast attack, slower release, no jitter. */
export function smoothAmplitude(prev: number, next: number): number {
  const k = next > prev ? 0.55 : 0.22;
  return prev + (next - prev) * k;
}

/** Blink envelope: 1 at blink centre, 0 outside ±90ms. */
export function blinkAmount(nowMs: number, blinkAtMs: number): number {
  const d = Math.abs(nowMs - blinkAtMs);
  return d >= 90 ? 0 : 1 - d / 90;
}
