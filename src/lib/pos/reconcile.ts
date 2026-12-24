/**
 * Idempotent reconciliation for POS payment requests.
 *
 * Exactly-once guarantees:
 *  1. A payment request is CLAIMED by an atomic status transition
 *     (pending -> approved). Only the claim winner records the sale
 *     and deducts stock; webhook retries / poll races lose the claim
 *     and become no-ops.
 *  2. The sale row uses merchant_reference as metadata.offlineId,
 *     the same idempotency key /api/sales/record checks, so even a
 *     client-side retry cannot double-record.
 *  3. Stock deducts only inside the claim winner, once.
 *
 * A webhook alone never marks paid: callers confirm via the
 * Moniepoint status API first (confirmFromProvider), then apply
 * the strictly-matched outcome here.
 */
import 'server-only';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { decryptCredentials } from './crypto';
import { getTransactionStatus, MoniepointError } from './moniepoint-client';
import {
  matchesPaymentRequest,
  providerAmountToKobo,
  type AmountUnit,
  type ParsedPosEvent,
} from './moniepoint-parse';

export type PosRequestRow = Record<string, any>;

export async function loadRequestByReference(
  merchantReference: string
): Promise<{ request: PosRequestRow; connection: PosRequestRow } | null> {
  const sb = getSupabaseAdmin();
  const { data: request } = await sb
    .from('pos_payment_requests')
    .select('*')
    .eq('merchant_reference', merchantReference)
    .maybeSingle();
  if (!request) return null;
  const { data: connection } = await sb
    .from('pos_connections')
    .select('*')
    .eq('id', (request as any).connection_id)
    .maybeSingle();
  if (!connection) return null;
  return { request, connection };
}

async function recordSaleOnce(request: PosRequestRow): Promise<string> {
  const sb = getSupabaseAdmin();
  const businessId = String(request.business_id);
  const reference = String(request.merchant_reference);
  const draft = (request.sale_draft || {}) as Record<string, any>;

  // Idempotency: same key /api/sales/record checks.
  const { data: existing } = await sb
    .from('sales')
    .select('id')
    .eq('business_id', businessId)
    .contains('metadata', { offlineId: reference })
    .limit(1)
    .maybeSingle();
  if (existing?.id) return String(existing.id);

  const products = (Array.isArray(draft.products) ? draft.products : []).map(
    (p: any) => ({
      productId: String(p.productId || p.id || ''),
      name: String(p.name || 'Product'),
      price: Number(p.price) || 0,
      costPrice: Number(p.costPrice || p.cost || 0) || 0,
      quantity: Number(p.quantity || p.qty || 1) || 1,
    })
  );
  const total = Number(draft.total) || Number(request.amount_kobo) / 100;
  const profit = products.reduce(
    (acc: number, p: any) => acc + (p.price - p.costPrice) * p.quantity,
    0
  );
  const totalCost = products.reduce(
    (acc: number, p: any) => acc + p.costPrice * p.quantity,
    0
  );
  const saleId = crypto.randomUUID();
  const now = new Date().toISOString();
  const metadata: Record<string, unknown> = {
    products,
    items: products,
    total,
    totalRevenue: total,
    totalCost,
    profit,
    paymentMethods: { moniepoint_pos: total },
    paymentBreakdown: [{ method: 'moniepoint_pos', amount: total, received: true }],
    notes: draft.note ? String(draft.note).slice(0, 2000) : '',
    soldBy: draft.staffId || request.created_by || null,
    soldByName: draft.staffName || 'Staff',
    recordedBy: {
      uid: request.created_by || null,
      displayName: draft.staffName || 'Staff',
      role: draft.staffRole || 'Staff',
      staffId: draft.staffId || null,
    },
    source: 'moniepoint_pos',
    offlineId: reference,
    posMerchantReference: reference,
    posTerminalSerial: request.terminal_serial,
    posActualPaymentMethod: request.actual_payment_method || null,
    isReturn: false,
    saleType: 'sale',
    customerId: draft.customerId || undefined,
    customerName: draft.customerName || undefined,
  };
  const row: Record<string, unknown> = {
    id: saleId,
    business_id: businessId,
    items: products,
    total_amount: total,
    total_revenue: total,
    profit,
    payment_method: 'moniepoint_pos',
    status: 'completed',
    created_at: now,
    metadata,
  };
  let insertErr = (await sb.from('sales').insert(row)).error;
  if (insertErr) {
    const minimal = {
      id: saleId,
      business_id: businessId,
      items: products,
      total_amount: total,
      payment_method: 'moniepoint_pos',
      status: 'completed',
      created_at: now,
      metadata,
    };
    insertErr = (await sb.from('sales').insert(minimal)).error;
  }
  if (insertErr) {
    throw new Error(`Failed to record POS sale: ${insertErr.message}`);
  }

  // Stock deducts here, once, only for the claim winner.
  if (String(draft.inventoryDeductionMode || '') !== 'warehouse') {
    for (const p of products) {
      if (!p.productId) continue;
      const { data: prod } = await sb
        .from('products')
        .select('id, stock_level')
        .eq('id', p.productId)
        .eq('business_id', businessId)
        .maybeSingle();
      if (!prod) continue;
      const current = Number((prod as any).stock_level) || 0;
      await sb
        .from('products')
        .update({
          stock_level: Math.max(0, current - p.quantity),
          updated_at: now,
        })
        .eq('id', p.productId)
        .eq('business_id', businessId);
    }
  }
  return saleId;
}

export type ApplyResult = {
  status: string;
  saleId?: string | null;
  duplicate?: boolean;
  reason?: string;
};

/**
 * Apply a provider-confirmed outcome to a payment request.
 * `parsed` must come from the status API (or a signature-verified
 * webhook that the caller also confirmed). Strict match enforced.
 */
export async function applyOutcome(
  request: PosRequestRow,
  connection: PosRequestRow,
  parsed: ParsedPosEvent,
  rawProviderResponse: unknown
): Promise<ApplyResult> {
  const sb = getSupabaseAdmin();
  const unit = (connection.amount_unit || 'kobo') as AmountUnit;
  const now = new Date().toISOString();

  if (request.status !== 'pending') {
    return { status: request.status, saleId: request.sale_id, duplicate: true };
  }

  if (parsed.outcome === 'pending' || parsed.outcome === 'unknown') {
    await sb
      .from('pos_payment_requests')
      .update({ provider_response: rawProviderResponse as any, updated_at: now })
      .eq('id', request.id)
      .eq('status', 'pending');
    return { status: 'pending' };
  }

  const match = matchesPaymentRequest(
    parsed,
    {
      merchantReference: String(request.merchant_reference),
      amountKobo: Number(request.amount_kobo),
      terminalSerial: String(request.terminal_serial),
    },
    unit
  );

  const actualKobo =
    parsed.actualAmount != null
      ? providerAmountToKobo(parsed.actualAmount, unit)
      : parsed.amount != null
        ? providerAmountToKobo(parsed.amount, unit)
        : null;

  if (parsed.outcome === 'approved' && !match.ok) {
    // Money may have moved but does not match the sale: flag for
    // owner review, never auto-record.
    await sb
      .from('pos_payment_requests')
      .update({
        status: 'mismatch',
        actual_amount_kobo: actualKobo,
        actual_payment_method: parsed.actualPaymentMethod,
        provider_transaction_reference: parsed.transactionReference,
        response_code: parsed.responseCode,
        response_message: `Mismatch: ${match.reason}. ${parsed.responseMessage || ''}`.trim(),
        provider_response: rawProviderResponse as any,
        resolved_at: now,
        updated_at: now,
      })
      .eq('id', request.id)
      .eq('status', 'pending');
    return { status: 'mismatch', reason: match.reason };
  }

  const nextStatus =
    parsed.outcome === 'approved'
      ? 'approved'
      : parsed.outcome === 'cancelled'
        ? 'cancelled'
        : parsed.outcome === 'reversed'
          ? 'reversed'
          : 'declined';

  // Atomic claim: only one caller transitions out of pending.
  const { data: claimed } = await sb
    .from('pos_payment_requests')
    .update({
      status: nextStatus,
      actual_amount_kobo: actualKobo,
      actual_payment_method: parsed.actualPaymentMethod,
      provider_transaction_reference: parsed.transactionReference,
      response_code: parsed.responseCode,
      response_message: parsed.responseMessage,
      provider_response: rawProviderResponse as any,
      resolved_at: now,
      updated_at: now,
    })
    .eq('id', request.id)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();

  if (!claimed) {
    const { data: current } = await sb
      .from('pos_payment_requests')
      .select('status, sale_id')
      .eq('id', request.id)
      .maybeSingle();
    return {
      status: String(current?.status || request.status),
      saleId: current?.sale_id || null,
      duplicate: true,
    };
  }

  if (nextStatus !== 'approved') {
    return { status: nextStatus };
  }

  const saleId = await recordSaleOnce(claimed as PosRequestRow);
  await sb
    .from('pos_payment_requests')
    .update({ sale_id: saleId, updated_at: new Date().toISOString() })
    .eq('id', request.id);
  return { status: 'approved', saleId };
}

/**
 * Confirm a payment with Moniepoint's status API and reconcile.
 * Used by the webhook handler (webhook = trigger, API = truth)
 * and the cashier poll fallback.
 */
export async function confirmFromProvider(
  merchantReference: string
): Promise<ApplyResult & { found: boolean }> {
  const loaded = await loadRequestByReference(merchantReference);
  if (!loaded) return { found: false, status: 'not_found' };
  const { request, connection } = loaded;
  if (request.status !== 'pending') {
    return {
      found: true,
      status: request.status,
      saleId: request.sale_id,
      duplicate: true,
    };
  }
  const creds = decryptCredentials(String(connection.encrypted_credentials));
  try {
    const { parsed, raw } = await getTransactionStatus(creds.apiKey, merchantReference);
    const result = await applyOutcome(request, connection, parsed, raw);
    return { found: true, ...result };
  } catch (e) {
    if (e instanceof MoniepointError && e.status === 404) {
      // Push may not be visible yet, or terminal never received it.
      return { found: true, status: 'pending', reason: 'not_visible_yet' };
    }
    throw e;
  }
}
