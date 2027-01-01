/**
 * Security regression tests for purpose-bound auth tokens
 * (2027-01-01 audit, critical #1: confirmation/reset token confusion).
 *
 * Run: node --test tests/security-tokens.test.mjs
 * (Node >= 22.6 type-stripping loads the TS libs directly; a tiny loader
 * resolves the "@/..." path alias used inside them.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { register } from 'node:module';

// Deterministic environment: same base secret for both token types, which
// is the worst case — purpose binding must hold even then.
process.env.EMAIL_CONFIRM_SECRET = 'test-base-secret';
delete process.env.PASSWORD_RESET_SECRET;
delete process.env.NEXT_PUBLIC_APP_URL;
delete process.env.NEXT_PUBLIC_SITE_URL;
process.env.NODE_ENV = 'production';

const srcDir = new URL('../src/', import.meta.url).href;
const loader = `
export async function resolve(specifier, context, next) {
  if (specifier.startsWith('@/')) {
    return { url: ${JSON.stringify(srcDir)} + specifier.slice(2) + '.ts', shortCircuit: true };
  }
  return next(specifier, context);
}`;
register('data:text/javascript,' + encodeURIComponent(loader));

const confirm = await import('../src/lib/email-confirmation.ts');
const reset = await import('../src/lib/password-reset-token.ts');

const USER_ID = '11111111-2222-3333-4444-555555555555';
const EMAIL = 'victim@example.com';

function b64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodePayload(token) {
  const [payloadB64] = token.split('.');
  return JSON.parse(
    Buffer.from(payloadB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
  );
}

/** Sign an arbitrary payload with an arbitrary key (attacker/forgery tool). */
function sign(payloadObj, key) {
  const payload = b64url(JSON.stringify(payloadObj));
  const sig = createHmac('sha256', key).update(payload).digest();
  return `${payload}.${b64url(sig)}`;
}

test('legitimate tokens verify for their own purpose', () => {
  const confirmToken = confirm.createEmailConfirmToken(USER_ID, EMAIL);
  const confirmPayload = confirm.verifyEmailConfirmToken(confirmToken);
  assert.equal(confirmPayload.purpose, 'email-confirm');
  assert.equal(confirmPayload.userId, USER_ID);
  assert.equal(confirmPayload.email, EMAIL);
  assert.ok(confirmPayload.jti && confirmPayload.iat && confirmPayload.exp > confirmPayload.iat);

  const resetToken = reset.createPasswordResetToken(USER_ID, EMAIL);
  const resetPayload = reset.verifyPasswordResetToken(resetToken);
  assert.equal(resetPayload.purpose, 'password-reset');
  assert.equal(resetPayload.userId, USER_ID);
  assert.ok(resetPayload.jti && resetPayload.iat);
});

test('ATTACK: confirmation token is rejected by the reset verifier', () => {
  const confirmToken = confirm.createEmailConfirmToken(USER_ID, EMAIL);
  assert.throws(() => reset.verifyPasswordResetToken(confirmToken), /Invalid/);
});

test('ATTACK: reset token is rejected by the confirmation verifier', () => {
  const resetToken = reset.createPasswordResetToken(USER_ID, EMAIL);
  assert.throws(() => confirm.verifyEmailConfirmToken(resetToken), /Invalid/);
});

test('ATTACK: tampering the purpose claim breaks the signature', () => {
  const confirmToken = confirm.createEmailConfirmToken(USER_ID, EMAIL);
  const [, sig] = confirmToken.split('.');
  const forgedPayload = { ...decodePayload(confirmToken), purpose: 'password-reset' };
  const forged = `${b64url(JSON.stringify(forgedPayload))}.${sig}`;
  assert.throws(() => reset.verifyPasswordResetToken(forged), /Invalid/);
  assert.throws(() => confirm.verifyEmailConfirmToken(forged), /Invalid/);
});

test('purpose claim is enforced even with a valid signature for that purpose key', () => {
  // Even if a payload were somehow signed with the reset-purpose derived
  // key, a mismatched purpose claim must be rejected (defense in depth).
  const resetKey = createHmac('sha256', 'test-base-secret')
    .update('busmo:password-reset:v2')
    .digest();
  const now = Date.now();
  const wrongPurpose = sign(
    { purpose: 'email-confirm', userId: USER_ID, email: EMAIL, iat: now, exp: now + 60000, jti: 'x' },
    resetKey
  );
  assert.throws(() => reset.verifyPasswordResetToken(wrongPurpose), /Invalid/);

  const confirmKey = createHmac('sha256', 'test-base-secret')
    .update('busmo:email-confirm:v2')
    .digest();
  const wrongPurpose2 = sign(
    { purpose: 'password-reset', userId: USER_ID, email: EMAIL, iat: now, exp: now + 60000, jti: 'x' },
    confirmKey
  );
  assert.throws(() => confirm.verifyEmailConfirmToken(wrongPurpose2), /Invalid/);
});

test('ATTACK: pre-fix tokens (no purpose, raw-secret signature) no longer verify anywhere', () => {
  const now = Date.now();
  const legacy = sign(
    { userId: USER_ID, email: EMAIL, exp: now + 60 * 60 * 1000 },
    'test-base-secret'
  );
  assert.throws(() => reset.verifyPasswordResetToken(legacy), /Invalid/);
  assert.throws(() => confirm.verifyEmailConfirmToken(legacy), /Invalid/);
});

test('expired tokens are rejected', () => {
  const confirmKey = createHmac('sha256', 'test-base-secret')
    .update('busmo:email-confirm:v2')
    .digest();
  const now = Date.now();
  const expired = sign(
    { purpose: 'email-confirm', userId: USER_ID, email: EMAIL, iat: now - 100000, exp: now - 1000, jti: 'x' },
    confirmKey
  );
  assert.throws(() => confirm.verifyEmailConfirmToken(expired), /expired/);
});

test('dedicated PASSWORD_RESET_SECRET works and stays purpose-bound', () => {
  process.env.PASSWORD_RESET_SECRET = 'separate-reset-secret';
  try {
    const resetToken = reset.createPasswordResetToken(USER_ID, EMAIL);
    assert.equal(reset.verifyPasswordResetToken(resetToken).userId, USER_ID);
    assert.throws(() => confirm.verifyEmailConfirmToken(resetToken), /Invalid/);
    const confirmToken = confirm.createEmailConfirmToken(USER_ID, EMAIL);
    assert.throws(() => reset.verifyPasswordResetToken(confirmToken), /Invalid/);
  } finally {
    delete process.env.PASSWORD_RESET_SECRET;
  }
});

test('single-use freshness: token issued before last account update is rejected', () => {
  const payload = reset.verifyPasswordResetToken(
    reset.createPasswordResetToken(USER_ID, EMAIL)
  );
  // Account untouched since issue -> fresh.
  reset.assertResetTokenFresh(
    payload,
    new Date(payload.iat - 60000).toISOString()
  );
  reset.assertResetTokenFresh(payload, null);
  // A successful reset bumps updated_at past iat -> replay must fail.
  assert.throws(
    () =>
      reset.assertResetTokenFresh(
        payload,
        new Date(payload.iat + 5000).toISOString()
      ),
    /already been used/
  );
});

test('origin allowlist: arbitrary Origin is never reflected into links', () => {
  for (const build of [confirm.buildConfirmEmailUrl, reset.buildResetUrl]) {
    assert.ok(build('tok', 'https://evil.example.com').startsWith('https://www.busmo.io/'));
    assert.ok(build('tok', 'https://busmo.io.evil.example.com').startsWith('https://www.busmo.io/'));
    assert.ok(build('tok', 'https://evil.busmo.io').startsWith('https://www.busmo.io/'));
    assert.ok(build('tok', 'http://www.busmo.io').startsWith('https://www.busmo.io/'));
    assert.ok(build('tok', 'not a url').startsWith('https://www.busmo.io/'));
    assert.ok(build('tok', undefined).startsWith('https://www.busmo.io/'));
    // Allowlisted origins are preserved.
    assert.ok(build('tok', 'https://busmo.io').startsWith('https://busmo.io/'));
    assert.ok(build('tok', 'https://www.busmo.io').startsWith('https://www.busmo.io/'));
    // Paths/query on an allowlisted origin do not leak into the link.
    assert.ok(
      build('tok', 'https://www.busmo.io/some/path?x=1').startsWith(
        'https://www.busmo.io/'
      )
    );
  }
});

test('origin allowlist: localhost only outside production', () => {
  process.env.NODE_ENV = 'development';
  try {
    assert.ok(
      confirm.buildConfirmEmailUrl('tok', 'http://localhost:3000').startsWith(
        'http://localhost:3000/'
      )
    );
    assert.ok(
      reset.buildResetUrl('tok', 'http://127.0.0.1:3000').startsWith(
        'http://127.0.0.1:3000/'
      )
    );
  } finally {
    process.env.NODE_ENV = 'production';
  }
  assert.ok(
    confirm.buildConfirmEmailUrl('tok', 'http://localhost:3000').startsWith(
      'https://www.busmo.io/'
    )
  );
});

test('origin allowlist: configured app URL env is honoured', () => {
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.busmo.example';
  try {
    assert.ok(
      confirm.buildConfirmEmailUrl('tok', 'https://app.busmo.example').startsWith(
        'https://app.busmo.example/'
      )
    );
    assert.ok(
      reset.buildResetUrl('tok', 'https://evil.example.com').startsWith(
        'https://app.busmo.example/'
      )
    );
  } finally {
    delete process.env.NEXT_PUBLIC_APP_URL;
  }
});
