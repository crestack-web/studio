/**
 * Pure parsing/mapping for Moniepoint POS API payloads.
 *
 * Verified from Moniepoint docs (2026-12-24):
 *  - POST /v1/transactions body: { terminalSerial, amount (int),
 *    merchantReference, transactionType: 'PURCHASE',
 *    paymentMethod: 'CARD_PURCHASE' | 'POS_TRANSFER' | 'ANY' }
 *    Success = HTTP 202 Accepted. Duplicate reference = 400
 *    "Transaction exists".
 *  - GET /v1/transactions/merchants/{merchantReference} returns
 *    { clientId, businessOwnerId, terminalSerial, requestAmount,
 *      transactionReference, merchantReference, transactionType,
 *      requestPaymentMethod, actualPaymentMethod, actualAmount,
 *      processingStatus: 'PROCESSED'|'CANCELLED'|'PENDING',
 *      responseCode, responseMessage, metaData }
 *  - Webhook subscriptions deliver V1_POS_TRANSACTION events and
 *    Moniepoint shows a webhook secret at subscription time.
 *
 * NOT yet verified against a real terminal (see
 * MONIEPOINT_INTEGRATION.md ₦100 live-test checklist):
 *  - amount unit: docs example amount=11000; third-party code
 *    comments say minor units (kobo). Default 'kobo', switchable
 *    per connection.
 *  - exact webhook payload shape + signature header/algorithm.
 *    Parsing below is tolerant (field variants, nested data),
 *    and a webhook alone NEVER marks a sale paid: it triggers a
 *    status-API confirmation, which is the source of truth.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type AmountUnit = 'kobo' | 'naira';

export function nairaToProviderAmount(amountNaira: number, unit: AmountUnit): number {
  const kobo = Math.round(amountNaira * 100);
  return unit === 'kobo' ? kobo : Math.round(amountNaira);
}

export function providerAmountToKobo(amount: number, unit: AmountUnit): number {
  return unit === 'kobo' ? Math.round(amount) : Math.round(amount * 100);
}

export type PosOutcome =
  | 'approved'
  | 'declined'
  | 'cancelled'
  | 'pending'
  | 'reversed'
  | 'unknown';

export type ParsedPosEvent = {
  merchantReference: string | null;
  transactionReference: string | null;
  terminalSerial: string | null;
  /** Raw provider amount (unit per connection config), if present. */
  amount: number | null;
  actualAmount: number | null;
  outcome: PosOutcome;
  responseCode: string | null;
  responseMessage: string | null;
  actualPaymentMethod: string | null;
  eventType: string | null;
  eventId: string | null;
};

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return null;
}

function pickNumber(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) {
      return Number(v);
    }
  }
  return null;
}

/** Unwrap { data: {...} } / { event: {...} } style envelopes. */
function unwrap(payload: unknown): Record<string, unknown> {
  const root = asRecord(payload);
  for (const key of ['data', 'event', 'payload', 'transaction', 'body']) {
    const inner = asRecord(root[key]);
    if (Object.keys(inner).length > 0 && (inner.merchantReference || inner.reference || inner.processingStatus || inner.status)) {
      return { ...root, ...inner };
    }
  }
  return root;
}

export function outcomeFromStatus(
  processingStatus: string | null,
  responseCode: string | null,
  genericStatus: string | null
): PosOutcome {
  const ps = String(processingStatus || '').toUpperCase();
  const gs = String(genericStatus || '').toUpperCase();
  const code = String(responseCode || '').trim();

  if (ps === 'PENDING' || gs === 'PENDING' || gs === 'PROCESSING') return 'pending';
  if (ps === 'CANCELLED' || gs === 'CANCELLED' || gs === 'CANCELED') return 'cancelled';
  if (gs === 'REVERSED' || gs === 'REFUNDED' || ps === 'REVERSED') return 'reversed';
  if (
    ['DECLINED', 'FAILED', 'FAILURE', 'REJECTED', 'ERROR'].includes(gs) ||
    ps === 'DECLINED' ||
    ps === 'FAILED'
  ) {
    return 'declined';
  }
  if (ps === 'PROCESSED' || gs === 'PROCESSED') {
    // PROCESSED with a non-00 response code is a decline at the
    // terminal (e.g. insufficient funds), not an approval.
    if (code && code !== '00') return 'declined';
    return 'approved';
  }
  if (['APPROVED', 'SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'PAID'].includes(gs)) {
    if (code && code !== '00') return 'declined';
    return 'approved';
  }
  return 'unknown';
}

export function parsePosPayload(payload: unknown): ParsedPosEvent {
  const obj = unwrap(payload);
  const processingStatus = pickString(obj, ['processingStatus', 'processing_status']);
  const genericStatus = pickString(obj, ['status', 'transactionStatus', 'state', 'result']);
  const responseCode = pickString(obj, ['responseCode', 'response_code', 'code']);
  return {
    merchantReference: pickString(obj, [
      'merchantReference',
      'merchant_reference',
      'reference',
      'merchantRef',
    ]),
    transactionReference: pickString(obj, [
      'transactionReference',
      'transaction_reference',
      'providerReference',
      'rrn',
    ]),
    terminalSerial: pickString(obj, [
      'terminalSerial',
      'terminal_serial',
      'terminalSerialNumber',
      'serialNumber',
    ]),
    amount: pickNumber(obj, ['requestAmount', 'amount', 'requestedAmount']),
    actualAmount: pickNumber(obj, ['actualAmount', 'actual_amount', 'paidAmount']),
    outcome: outcomeFromStatus(processingStatus, responseCode, genericStatus),
    responseCode,
    responseMessage: pickString(obj, ['responseMessage', 'response_message', 'message']),
    actualPaymentMethod: pickString(obj, [
      'actualPaymentMethod',
      'paymentMethod',
      'actual_payment_method',
    ]),
    eventType: pickString(obj, ['eventType', 'event_type', 'type', 'event']),
    eventId: pickString(obj, ['eventId', 'event_id', 'subscriptionEventId', 'id']),
  };
}

/**
 * Strict match gate before any sale is marked paid.
 * Amounts compared in kobo. Terminal serial compared when the
 * provider reports one; a missing serial does not block (status
 * API is keyed by our unique reference) but a DIFFERENT serial does.
 */
export function matchesPaymentRequest(
  parsed: ParsedPosEvent,
  expected: { merchantReference: string; amountKobo: number; terminalSerial: string },
  unit: AmountUnit
): { ok: boolean; reason?: string } {
  if (!parsed.merchantReference) return { ok: false, reason: 'missing_reference' };
  if (parsed.merchantReference !== expected.merchantReference) {
    return { ok: false, reason: 'reference_mismatch' };
  }
  if (
    parsed.terminalSerial &&
    parsed.terminalSerial !== expected.terminalSerial
  ) {
    return { ok: false, reason: 'terminal_mismatch' };
  }
  const rawAmount = parsed.actualAmount ?? parsed.amount;
  if (rawAmount == null) return { ok: false, reason: 'missing_amount' };
  const paidKobo = providerAmountToKobo(rawAmount, unit);
  if (paidKobo !== expected.amountKobo) {
    return { ok: false, reason: `amount_mismatch:${paidKobo}!=${expected.amountKobo}` };
  }
  return { ok: true };
}

/** Dedupe key for webhook deliveries (retries must be no-ops). */
export function webhookDedupeKey(parsed: ParsedPosEvent, rawBody: string): string {
  if (parsed.eventId) return `evt:${parsed.eventId}`;
  const basis = [
    parsed.merchantReference || '',
    parsed.outcome,
    parsed.actualAmount ?? parsed.amount ?? '',
    parsed.transactionReference || '',
    parsed.responseCode || '',
  ].join('|');
  if (basis.replace(/\|/g, '')) {
    return `ref:${createHash('sha256').update(basis).digest('hex')}`;
  }
  return `raw:${createHash('sha256').update(rawBody).digest('hex')}`;
}

const SIGNATURE_HEADERS = [
  'x-moniepoint-signature',
  'x-signature',
  'x-webhook-signature',
  'signature',
  'x-hub-signature-256',
  'x-hub-signature',
];

/**
 * Best-effort webhook signature verification. Moniepoint shows a
 * secret when the subscription is created, but the exact header /
 * algorithm for POS webhooks is not documented publicly. We try
 * the common HMAC variants; the caller must still confirm via
 * the status API before marking paid, so a false negative here
 * never loses a payment and a false positive never creates one.
 *
 * Returns: true = verified, false = signature present but invalid,
 * null = no recognisable signature header.
 */
export function verifyWebhookSignature(
  rawBody: string,
  headers: Record<string, string | null | undefined>,
  secret: string
): boolean | null {
  if (!secret) return null;
  let presented: string | null = null;
  for (const h of SIGNATURE_HEADERS) {
    const v = headers[h];
    if (v && String(v).trim()) {
      presented = String(v).trim();
      break;
    }
  }
  if (!presented) return null;
  const presentedNorm = presented.replace(/^sha256=/i, '').replace(/^sha512=/i, '');
  const candidates: string[] = [];
  for (const algo of ['sha256', 'sha512', 'sha1'] as const) {
    const digest = createHmac(algo, secret).update(rawBody).digest();
    candidates.push(digest.toString('hex'), digest.toString('base64'));
  }
  // Some providers send the secret itself as a bearer/basic token.
  candidates.push(secret);
  const presentedBuf = Buffer.from(presentedNorm);
  for (const c of candidates) {
    const buf = Buffer.from(c);
    if (buf.length === presentedBuf.length && timingSafeEqual(buf, presentedBuf)) {
      return true;
    }
  }
  return false;
}

export function newMerchantReference(): string {
  // Short, unique, terminal-friendly. Also the sale idempotency key.
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `BUSMO-${Date.now().toString(36).toUpperCase()}-${rand}`;
}
