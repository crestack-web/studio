import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { authorizePos } from '@/lib/pos/api-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/integrations/moniepoint/summary?businessId=...&date=YYYY-MM-DD
 * Daily Check lines: approved Moniepoint totals (expected bank money,
 * NOT cash), pending and mismatch/unmatched requests needing attention.
 */
export async function GET(req: NextRequest) {
  const businessId = req.nextUrl.searchParams.get('businessId') || '';
  const date =
    req.nextUrl.searchParams.get('date') ||
    new Date().toISOString().slice(0, 10);
  const auth = await authorizePos(req, businessId);
  if (!auth.ok) return auth.response;

  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const sb = getSupabaseAdmin();

  const { data: rows, error } = await sb
    .from('pos_payment_requests')
    .select(
      'id, merchant_reference, amount_kobo, actual_amount_kobo, status, terminal_serial, actual_payment_method, created_at, resolved_at, response_message'
    )
    .eq('business_id', businessId)
    .gte('created_at', start.toISOString())
    .lt('created_at', end.toISOString())
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const list = rows || [];
  const approved = list.filter((r: any) => r.status === 'approved');
  const pending = list.filter((r: any) => r.status === 'pending');
  const attention = list.filter((r: any) =>
    ['mismatch', 'push_failed'].includes(r.status)
  );
  const sumKobo = (items: any[]) =>
    items.reduce(
      (acc, r) => acc + Number(r.actual_amount_kobo ?? r.amount_kobo ?? 0),
      0
    );

  return NextResponse.json({
    date,
    approvedCount: approved.length,
    approvedTotalKobo: sumKobo(approved),
    cardTotalKobo: sumKobo(
      approved.filter((r: any) => r.actual_payment_method === 'CARD_PURCHASE')
    ),
    transferTotalKobo: sumKobo(
      approved.filter((r: any) => r.actual_payment_method === 'POS_TRANSFER')
    ),
    pending: pending.map((r: any) => ({
      merchantReference: r.merchant_reference,
      amountKobo: Number(r.amount_kobo),
      terminalSerial: r.terminal_serial,
      createdAt: r.created_at,
      ageMinutes: Math.max(
        0,
        Math.round((Date.now() - new Date(r.created_at).getTime()) / 60000)
      ),
    })),
    attention: attention.map((r: any) => ({
      merchantReference: r.merchant_reference,
      amountKobo: Number(r.amount_kobo),
      status: r.status,
      terminalSerial: r.terminal_serial,
      message: r.response_message,
      createdAt: r.created_at,
    })),
  });
}
