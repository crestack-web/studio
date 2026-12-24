/**
 * Unit tests for Moniepoint POS pure logic (parse / match / dedupe /
 * signature / encryption / amount units).
 * Run: node scripts/test-moniepoint-pos.mjs
 * (Node 22 type-stripping imports the .ts sources directly.)
 */
import assert from 'node:assert';
import { createHmac, randomBytes } from 'node:crypto';

process.env.POS_CREDENTIALS_ENCRYPTION_KEY = randomBytes(32).toString('base64');

const parse = await import('../src/lib/pos/moniepoint-parse.ts');
const cryptoLib = await import('../src/lib/pos/crypto.ts');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// Amount units
check('kobo conversion', () => {
  assert.equal(parse.nairaToProviderAmount(100, 'kobo'), 10000);
  assert.equal(parse.nairaToProviderAmount(100, 'naira'), 100);
  assert.equal(parse.providerAmountToKobo(10000, 'kobo'), 10000);
  assert.equal(parse.providerAmountToKobo(100, 'naira'), 10000);
});

// Status payload parsing (documented shape)
check('parse PROCESSED approved', () => {
  const p = parse.parsePosPayload({
    clientId: 'api-client-xyz',
    businessOwnerId: 1,
    terminalSerial: 'P260xyz',
    requestAmount: 11000,
    transactionReference: 'TXN1',
    merchantReference: 'BUSMO-1',
    transactionType: 'PURCHASE',
    requestPaymentMethod: 'ANY',
    actualPaymentMethod: 'CARD_PURCHASE',
    actualAmount: 11000,
    processingStatus: 'PROCESSED',
    responseCode: '00',
    responseMessage: 'Approved',
  });
  assert.equal(p.outcome, 'approved');
  assert.equal(p.merchantReference, 'BUSMO-1');
  assert.equal(p.actualAmount, 11000);
});

check('PROCESSED with decline code is declined', () => {
  const p = parse.parsePosPayload({
    merchantReference: 'R2',
    processingStatus: 'PROCESSED',
    responseCode: '51',
    actualAmount: 5000,
  });
  assert.equal(p.outcome, 'declined');
});

check('PENDING and CANCELLED', () => {
  assert.equal(
    parse.parsePosPayload({ merchantReference: 'R', processingStatus: 'PENDING' }).outcome,
    'pending'
  );
  assert.equal(
    parse.parsePosPayload({ merchantReference: 'R', processingStatus: 'CANCELLED' }).outcome,
    'cancelled'
  );
});

check('nested webhook envelope parsing', () => {
  const p = parse.parsePosPayload({
    eventType: 'V1_POS_TRANSACTION',
    data: {
      merchantReference: 'BUSMO-9',
      terminalSerial: 'P1',
      actualAmount: 250000,
      processingStatus: 'PROCESSED',
      responseCode: '00',
    },
  });
  assert.equal(p.merchantReference, 'BUSMO-9');
  assert.equal(p.outcome, 'approved');
  assert.equal(p.eventType, 'V1_POS_TRANSACTION');
});

// Strict match gate
check('match ok / amount mismatch / terminal mismatch', () => {
  const expected = { merchantReference: 'BUSMO-1', amountKobo: 11000, terminalSerial: 'P260xyz' };
  const good = parse.parsePosPayload({
    merchantReference: 'BUSMO-1', terminalSerial: 'P260xyz',
    actualAmount: 11000, processingStatus: 'PROCESSED', responseCode: '00',
  });
  assert.equal(parse.matchesPaymentRequest(good, expected, 'kobo').ok, true);

  const wrongAmount = parse.parsePosPayload({
    merchantReference: 'BUSMO-1', terminalSerial: 'P260xyz',
    actualAmount: 10000, processingStatus: 'PROCESSED', responseCode: '00',
  });
  assert.equal(parse.matchesPaymentRequest(wrongAmount, expected, 'kobo').ok, false);

  const wrongTerminal = parse.parsePosPayload({
    merchantReference: 'BUSMO-1', terminalSerial: 'OTHER',
    actualAmount: 11000, processingStatus: 'PROCESSED', responseCode: '00',
  });
  assert.equal(parse.matchesPaymentRequest(wrongTerminal, expected, 'kobo').ok, false);

  // naira-unit connection: provider amount 110 == 11000 kobo
  const nairaUnit = parse.parsePosPayload({
    merchantReference: 'BUSMO-1', terminalSerial: 'P260xyz',
    actualAmount: 110, processingStatus: 'PROCESSED', responseCode: '00',
  });
  assert.equal(parse.matchesPaymentRequest(nairaUnit, expected, 'naira').ok, true);
});

// Dedupe
check('webhook dedupe keys stable', () => {
  const payload = {
    merchantReference: 'BUSMO-1', actualAmount: 11000,
    processingStatus: 'PROCESSED', responseCode: '00', transactionReference: 'T1',
  };
  const a = parse.webhookDedupeKey(parse.parsePosPayload(payload), JSON.stringify(payload));
  const b = parse.webhookDedupeKey(parse.parsePosPayload(payload), JSON.stringify(payload));
  assert.equal(a, b);
  const withId = parse.webhookDedupeKey(
    parse.parsePosPayload({ ...payload, eventId: 'evt-123' }), '{}'
  );
  assert.equal(withId, 'evt:evt-123');
});

// Signature verification variants
check('webhook signature HMAC variants', () => {
  const secret = 'whsec_test';
  const body = JSON.stringify({ merchantReference: 'BUSMO-1' });
  const hex256 = createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(
    parse.verifyWebhookSignature(body, { 'x-moniepoint-signature': hex256 }, secret),
    true
  );
  assert.equal(
    parse.verifyWebhookSignature(body, { 'x-signature': `sha256=${hex256}` }, secret),
    true
  );
  assert.equal(
    parse.verifyWebhookSignature(body, { 'x-signature': 'deadbeef' }, secret),
    false
  );
  assert.equal(parse.verifyWebhookSignature(body, {}, secret), null);
});

// Encryption round-trip + tamper detection
check('credential encryption round-trip', () => {
  const ct = cryptoLib.encryptCredentials({ apiKey: 'sk_live_x', webhookSecret: 's3' });
  assert.ok(!ct.includes('sk_live_x'));
  const back = cryptoLib.decryptCredentials(ct);
  assert.equal(back.apiKey, 'sk_live_x');
  assert.equal(back.webhookSecret, 's3');
  const tampered = ct.slice(0, -2) + (ct.endsWith('A') ? 'B' : 'A') + ct.slice(-1);
  assert.throws(() => cryptoLib.decryptCredentials(tampered));
});

check('encryption fails closed without key', () => {
  const saved = process.env.POS_CREDENTIALS_ENCRYPTION_KEY;
  delete process.env.POS_CREDENTIALS_ENCRYPTION_KEY;
  assert.equal(cryptoLib.posEncryptionConfigured(), false);
  assert.throws(() => cryptoLib.encryptSecret('x'));
  process.env.POS_CREDENTIALS_ENCRYPTION_KEY = saved;
});

check('merchant reference format', () => {
  const ref = parse.newMerchantReference();
  assert.match(ref, /^BUSMO-[A-Z0-9]+-[A-Z0-9]+$/);
  assert.notEqual(parse.newMerchantReference(), parse.newMerchantReference());
});

console.log(`\n${passed} checks passed`);
