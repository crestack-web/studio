/**
 * MO call avatar motion semantics.
 * Run: npx tsx src/lib/ask-mo/mo-call-motion.test.ts
 */
import {
  blinkAmount,
  moCallStateForPhase,
  mouthScale,
  normalizeAmplitude,
  normalizeMicLevel,
  smoothAmplitude,
} from './mo-call-motion';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

// State truth: working only while actually working, talking only speaking.
assert(moCallStateForPhase('speaking') === 'talking', 'speaking → talking');
assert(moCallStateForPhase('thinking') === 'working', 'thinking → working');
assert(moCallStateForPhase('listening') === 'listening', 'listening → listening');
assert(moCallStateForPhase('paused') === 'idle', 'paused → idle, never working');
assert(moCallStateForPhase('starting') === 'idle', 'starting → idle');
assert(moCallStateForPhase('error') === 'idle', 'error → idle');

// Mouth still in silence/pauses, opens with real amplitude.
assert(normalizeAmplitude(0) === 0, 'silence amp 0');
assert(normalizeAmplitude(0.005) === 0, 'noise floor amp 0');
assert(mouthScale(0) < 0.2, 'mouth nearly closed in pause');
assert(mouthScale(1) === 1, 'mouth fully open at peak');
assert(mouthScale(0.5) > mouthScale(0.1), 'mouth tracks amplitude');
assert(normalizeAmplitude(0.2) > 0.9, 'loud speech near full amp');

// Listening reacts to real mic, quiet room = no reaction.
assert(normalizeMicLevel(0) === 0, 'quiet mic no lean');
assert(normalizeMicLevel(0.05) > 0.5, 'speaking mic reacts');

// Smoothing: attack faster than release, converges.
assert(smoothAmplitude(0, 1) > smoothAmplitude(1, 0) - 0.5, 'attack present');
let v = 0;
for (let i = 0; i < 30; i++) v = smoothAmplitude(v, 0.8);
assert(Math.abs(v - 0.8) < 0.01, 'smoothing converges');

// Blink envelope.
assert(blinkAmount(1000, 1000) === 1, 'blink centre closed');
assert(blinkAmount(1200, 1000) === 0, 'outside blink open');

console.log('mo-call-motion: all assertions passed');
