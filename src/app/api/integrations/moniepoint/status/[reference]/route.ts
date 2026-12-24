import { NextRequest, NextResponse } from 'next/server';
import { authorizePos } from '@/lib/pos/api-helpers';
import { confirmFromProvider, loadRequestByReference } from '@/lib/pos/reconcile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/integrations/moniepoint/status/{reference}?businessId=...
 * Cashier poll fallback: confirms with Moniepoint and reconciles.
 * Webhook-first; client polls with backoff (rate limits apply).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ reference: string }> }
) {
  const { reference } = await params;
  const businessId = req.nextUrl.searchParams.get('businessId') || '';
  const auth = await authorizePos(req, businessId);
  if (!auth.ok) return auth.response;

  const loaded = await loadRequestByReference(reference);
  if (!loaded || String(loaded.request.business_id) !== businessId) {
    return NextResponse.json({ error: 'Payment request not found' }, { status: 404 });
  }

  // Expire stale pending requests (>30 min) so Daily Check stays clean.
  const ageMs = Date.now() - new Date(loaded.request.created_at).getTime();
  if (loaded.request.status === 'pending' && ageMs > 30 * 60 * 1000) {
    const { getSupabaseAdmin } = await import('@/lib/supabase-server');
    await getSupabaseAdmin()
      .from('pos_payment_requests')
      .update({
        status: 'expired',
        resolved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', loaded.request.id)
      .eq('status', 'pending');
    return NextResponse.json({ status: 'expired', merchantReference: reference });
  }

  try {
    const result = await confirmFromProvider(reference);
    return NextResponse.json({
      status: result.status,
      saleId: result.saleId || null,
      duplicate: !!result.duplicate,
      reason: result.reason || null,
      merchantReference: reference,
      amountKobo: Number(loaded.request.amount_kobo),
      terminalSerial: loaded.request.terminal_serial,
    });
  } catch (e) {
    return NextResponse.json(
      {
        error: e instanceof Error ? e.message : 'Status check failed',
        status: loaded.request.status,
        merchantReference: reference,
      },
      { status: 502 }
    );
  }
}
