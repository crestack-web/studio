// Structural guardrails for firestore.rules.
//
// These tests do NOT evaluate rule semantics (that needs the Firestore
// emulator with @firebase/rules-unit-testing before publishing). They pin
// the invariants that must never regress in the file itself:
//   - no unconditional allow (`if true`) and no helper that returns true
//   - deny-by-default catch-all present
//   - the do-not-publish header warning present
//   - no admin bypass, claims-only membership
//   - sensitive collections stay in the owner-only tier
//   - public reads only through the named isPublicCatalog() helper
//
// Run: node --test tests/security-firestore-rules.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const rulesPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'firestore.rules');
const rules = readFileSync(rulesPath, 'utf8');

// Strip // comments so prose mentioning a pattern cannot trip (or satisfy)
// a check meant for actual rule code. Header-warning checks use raw text.
const code = rules
  .split('\n')
  .map((line) => line.replace(/\/\/.*$/, ''))
  .join('\n');

test('no unconditional allow: zero `if true`', () => {
  assert.equal((code.match(/\bif\s+true\b/g) || []).length, 0);
});

test('no helper unconditionally returns true', () => {
  assert.equal((code.match(/\breturn\s+true\b/g) || []).length, 0);
});

test('deny-by-default catch-all present', () => {
  assert.match(
    code,
    /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/,
  );
});

test('header warning: repo is not deployed, publish only after claims + emulator', () => {
  assert.match(rules, /NOT the deployed ruleset/);
  assert.match(rules, /DO NOT PUBLISH/);
  assert.match(rules, /custom\n\/\/\s+claims \(businessId, role\) are derived server-side/);
  assert.match(rules, /emulator/);
});

test('no admin bypass in client rules', () => {
  assert.doesNotMatch(code, /function\s+isAdmin\b/);
  assert.doesNotMatch(code, /claimRole\(\)\s*==\s*['"]admin['"]/);
});

test('membership is claims-only (no user-doc lookup grants access)', () => {
  assert.match(code, /'businessId' in request\.auth\.token/);
  assert.doesNotMatch(code, /\bget\(\/databases\//);
  assert.doesNotMatch(code, /\bexists\(\/databases\//);
});

test('owner-only tier holds the sensitive collections', () => {
  const ownerTier = code.match(/function isOwnerCollection[\s\S]*?\n    \}/)?.[0] ?? '';
  for (const name of [
    'bankAccounts', 'bankTransactions', 'staff', 'auditTrail',
    'cashReconciliations', 'payroll', 'walletTransactions',
    'supplierLedger', 'invitations',
  ]) {
    assert.ok(ownerTier.includes(`'${name}'`), `${name} must be owner-only`);
  }
});

test('member tier does not contain owner-only collections', () => {
  const memberTier = code.match(/function isMemberCollection[\s\S]*?\n    \}/)?.[0] ?? '';
  for (const name of ['bankAccounts', 'bankTransactions', 'staff', 'auditTrail', 'cashReconciliations', 'payroll']) {
    assert.ok(!memberTier.includes(`'${name}'`), `${name} must not be member-accessible`);
  }
});

test('public reads only via isPublicCatalog(), on catalog surfaces only', () => {
  const publicAllows = code.match(/allow [^;]*isPublicCatalog\(\)[^;]*;/g) || [];
  assert.ok(publicAllows.length > 0, 'expected some public catalog reads');
  for (const allow of publicAllows) {
    assert.match(allow, /^allow get(, list)?:/, `public allow must be read-only: ${allow}`);
  }
  // The helper itself is the single greppable public surface.
  assert.equal((code.match(/function isPublicCatalog/g) || []).length, 1);
});

test('users: privilege fields cannot be self-granted', () => {
  assert.match(code, /hasAny\(\['role', 'businessId', 'plan'/);
  assert.match(code, /\['admin', 'superadmin'/);
  const usersBlock = code.match(/match \/users\/\{userId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(usersBlock, /allow delete: if false;/);
  assert.match(usersBlock, /allow list: if false;/);
});

test('server-issued collections have no client writes', () => {
  for (const name of ['statements', 'conversations', 'ugcOrders', 'referrals']) {
    const block = code.match(new RegExp(`match /${name}/\\{\\w+\\} \\{[\\s\\S]*?\\n    \\}`))?.[0] ?? '';
    assert.ok(block, `${name} match block missing`);
    assert.match(block, /allow create, update, delete: if false;/, `${name} must deny client writes`);
  }
});

test('storeIndex is get-only public (no slug enumeration)', () => {
  const block = code.match(/match \/storeIndex\/\{storeSlug\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(block, /allow get: if isPublicCatalog\(\);/);
  assert.match(block, /allow list: if false;/);
});
