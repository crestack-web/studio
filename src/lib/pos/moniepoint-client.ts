/**
 * Server-only Moniepoint POS API client (Lane A).
 * Base: https://api.pos.moniepoint.com  (override MONIEPOINT_POS_BASE_URL)
 * Auth: Authorization: Bearer <API_KEY>  (merchant's own API client key,
 * scoped to their business; scopes transaction:push / transaction:read /
 * webhook:read / webhook:write).
 */
import 'server-only';
import {
  parsePosPayload,
  type ParsedPosEvent,
} from './moniepoint-parse';

export const MONIEPOINT_BASE_URL =
  process.env.MONIEPOINT_POS_BASE_URL?.replace(/\/$/, '') ||
  'https://api.pos.moniepoint.com';

export class MoniepointError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function request(
  apiKey: string,
  path: string,
  init: { method: string; body?: unknown }
): Promise<{ status: number; json: unknown }> {
  const res = await fetch(`${MONIEPOINT_BASE_URL}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    // Terminal push must not hang the cashier flow forever.
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text().catch(() => '');
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 500) };
  }
  return { status: res.status, json };
}

function errorMessage(json: unknown, fallback: string): string {
  const obj = (json || {}) as Record<string, unknown>;
  const msg =
    (typeof obj.message === 'string' && obj.message) ||
    (typeof obj.error === 'string' && obj.error) ||
    (Array.isArray(obj.errors) && obj.errors.join('; ')) ||
    '';
  return msg ? `${fallback}: ${msg}` : fallback;
}

export type IntrospectResult = {
  businesses: { id: string; businessName: string | null }[];
  raw: unknown;
};

/** GET /v1/introspect — verify API key + list businesses on it. */
export async function introspect(apiKey: string): Promise<IntrospectResult> {
  const { status, json } = await request(apiKey, '/v1/introspect', { method: 'GET' });
  if (status < 200 || status >= 300) {
    throw new MoniepointError(
      errorMessage(json, `Moniepoint rejected the API key (HTTP ${status})`),
      status,
      json
    );
  }
  const obj = (json || {}) as Record<string, unknown>;
  const list = Array.isArray(obj.businesses) ? obj.businesses : [];
  const businesses = list.map((b: any) => ({
    id: String(b?.id ?? b?.businessId ?? ''),
    businessName:
      typeof b?.businessName === 'string'
        ? b.businessName
        : typeof b?.name === 'string'
          ? b.name
          : null,
  })).filter((b) => b.id);
  return { businesses, raw: json };
}

export type PushInput = {
  terminalSerial: string;
  /** Provider-unit integer amount (see amount_unit config). */
  amount: number;
  merchantReference: string;
  paymentMethod: 'ANY' | 'CARD_PURCHASE' | 'POS_TRANSFER';
};

/** POST /v1/transactions — push amount to terminal. 202 = accepted. */
export async function pushTransaction(
  apiKey: string,
  input: PushInput
): Promise<{ status: number; json: unknown }> {
  const { status, json } = await request(apiKey, '/v1/transactions', {
    method: 'POST',
    body: {
      terminalSerial: input.terminalSerial,
      amount: input.amount,
      merchantReference: input.merchantReference,
      transactionType: 'PURCHASE',
      paymentMethod: input.paymentMethod,
    },
  });
  if (status === 202 || (status >= 200 && status < 300)) {
    return { status, json };
  }
  throw new MoniepointError(
    errorMessage(json, `Moniepoint push failed (HTTP ${status})`),
    status,
    json
  );
}

/** GET /v1/transactions/merchants/{reference} — outcome source of truth. */
export async function getTransactionStatus(
  apiKey: string,
  merchantReference: string
): Promise<{ parsed: ParsedPosEvent; raw: unknown }> {
  const { status, json } = await request(
    apiKey,
    `/v1/transactions/merchants/${encodeURIComponent(merchantReference)}`,
    { method: 'GET' }
  );
  if (status === 404) {
    throw new MoniepointError('Transaction does not exist at Moniepoint yet', 404, json);
  }
  if (status < 200 || status >= 300) {
    throw new MoniepointError(
      errorMessage(json, `Moniepoint status check failed (HTTP ${status})`),
      status,
      json
    );
  }
  return { parsed: parsePosPayload(json), raw: json };
}
