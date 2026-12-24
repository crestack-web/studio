import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { authorizePos } from '@/lib/pos/api-helpers';
import { decryptCredentials } from '@/lib/pos/crypto';
import { pushTransaction, MoniepointError } from '@/lib/pos/moniepoint-client';
import {
  nairaToProviderAmount,
  newMerchantReference,
  type AmountUnit,
} from '@/lib/pos/moniepoint-parse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/integrations/moniepoint/push
 * Create a pending payment request (with sale draft) and push the
 * amount to the merchant's Moniepoint terminal. The sale is only
 * recorded when Moniepoint confirms approval (webhook/poll).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const businessId = String(body.businessId || '');
  const auth = await authorizePos(req, businessId);
  if (!auth.ok) return auth.response;

  const terminalId = String(body.terminalId || '');
  const total = Number(body.total);
  const products = Array.isArray(body.products) ? body.products : [];
  const paymentMethod = ['ANY', 'CARD_PURCHASE', 'POS_TRANSFER'].includes(
    String(body.paymentMethod)
  )
    ? String(body.paymentMethod)
    : 'ANY';

  if (!terminalId) {
    return NextResponse.json({ error: 'Select a Moniepoint terminal' }, { status: 400 });
  }
  if (!Number.isFinite(total) || total <= 0) {
    return NextResponse.json({ error: 'Sale total must be above zero' }, { status: 400 });
  }
  if (!products.length) {
    return NextResponse.json({ error: 'Cart is empty' }, { status: 400 });
  }

  const sb = getSupabaseAdmin();
  const { data: connection } = await sb
    .from('pos_connections')
    .select('*')
    .eq('business_id', businessId)
    .eq('provider', 'moniepoint')
    .maybeSingle();
  if (!connection || connection.status !== 'connected') {
    return NextResponse.json(
      { error: 'Moniepoint is not connected for this business', code: 'not_connected' },
      { status: 400 }
    );
  }
  const { data: terminal } = await sb
    .from('pos_terminals')
    .select('*')
    .eq('id', terminalId)
    .eq('business_id', businessId)
    .eq('active', true)
    .maybeSingle();
  if (!terminal) {
    return NextResponse.json({ error: 'Terminal not found' }, { status: 404 });
  }

  const amountKobo = Math.round(total * 100);
  const merchantReference = newMerchantReference();
  const saleDraft = {
    products: products.map((p: any) => ({
      productId: String(p.productId || p.id || ''),
      name: String(p.name || 'Product'),
      price: Number(p.price) || 0,
      costPrice: Number(p.costPrice || p.cost || 0) || 0,
      quantity: Number(p.quantity || p.qty || 1) || 1,
    })),
    total,
    note: body.note ? String(body.note).slice(0, 2000) : '',
    staffId: body.staffId || null,
    staffName: body.staffName || null,
    staffRole: body.staffRole || null,
    customerId: body.customerId || null,
    customerName: body.customerName || null,
    inventoryDeductionMode: body.inventoryDeductionMode || null,
  };

  const { data: request, error: insertErr } = await sb
    .from('pos_payment_requests')
    .insert({
      business_id: businessId,
      connection_id: connection.id,
      terminal_id: terminal.id,
      terminal_serial: terminal.terminal_serial,
      merchant_reference: merchantReference,
      amount_kobo: amountKobo,
      payment_method: paymentMethod,
      status: 'pending',
      sale_draft: saleDraft,
      created_by: auth.userId,
    })
    .select('id, merchant_reference, status, amount_kobo, terminal_serial, created_at')
    .single();
  if (insertErr) {
    return NextResponse.json(
      { error: `Failed to create payment request: ${insertErr.message}` },
      { status: 500 }
    );
  }

  try {
    const creds = decryptCredentials(String(connection.encrypted_credentials));
    const unit = (connection.amount_unit || 'kobo') as AmountUnit;
    const providerAmount = nairaToProviderAmount(total, unit);
    const { status, json } = await pushTransaction(creds.apiKey, {
      terminalSerial: String(terminal.terminal_serial),
      amount: providerAmount,
      merchantReference,
      paymentMethod: paymentMethod as 'ANY' | 'CARD_PURCHASE' | 'POS_TRANSFER',
    });
    await sb
      .from('pos_payment_requests')
      .update({
        provider_response: { pushStatus: status, pushBody: json } as any,
        updated_at: new Date().toISOString(),
      })
      .eq('id', request.id);
    return NextResponse.json({
      ok: true,
      merchantReference,
      status: 'pending',
      amountKobo,
      terminalSerial: terminal.terminal_serial,
      message: 'Sent to terminal — ask the customer to pay on the Moniepoint POS',
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Push to terminal failed';
    await sb
      .from('pos_payment_requests')
      .update({
        status: 'push_failed',
        response_message: message,
        provider_response:
          e instanceof MoniepointError ? (e.body as any) : null,
        resolved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', request.id);
    return NextResponse.json(
      { error: message, code: 'push_failed', merchantReference },
      { status: 502 }
    );
  }
}
