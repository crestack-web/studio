/**
 * MO Live Talk identity prompt semantics.
 * Run: npx tsx src/lib/ask-mo/live-talk-identity.test.ts
 */
import { isLiveTalkChannel, MO_LIVE_TALK_IDENTITY_PROMPT } from './live-talk-identity';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

assert(isLiveTalkChannel({ channel: 'live_talk' }), 'live_talk channel detected');
assert(!isLiveTalkChannel({ channel: 'chat' }), 'chat channel not live talk');
assert(!isLiveTalkChannel({}), 'missing channel not live talk');
assert(!isLiveTalkChannel(null), 'null body safe');
assert(!isLiveTalkChannel('live_talk'), 'string body safe');

const p = MO_LIVE_TALK_IDENTITY_PROMPT;
assert(/You are MO/.test(p), 'identity: MO');
assert(/voice call with the owner/.test(p), 'identity: on call with owner');
assert(/Greet like a call/.test(p), 'greeting etiquette');
assert(/Say goodbye like a call/.test(p), 'goodbye etiquette');
assert(/Speak briefly/.test(p), 'brief spoken answers');
assert(/No markdown/.test(p), 'no unhearable formatting');
assert(/Confirm hearing/.test(p), 'confirm hearing');
assert(/Never narrate the screen/.test(p), 'no UI narration');
assert(/Match the owner's language/.test(p), 'language matches owner');
assert(/voice never approves an action/.test(p), 'action approval preserved');
assert(/Never claim to be a human/.test(p), 'honest identity');

console.log('live-talk-identity: all assertions passed');
