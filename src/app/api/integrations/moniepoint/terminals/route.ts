import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { authorizePos } from '@/lib/pos/api-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST — add/update a terminal serial + label. DELETE — deactivate. */

async function getConnection(businessId: string) {
  const sb = getSupabaseAdmin();
  const { data } = await sb
    .from('pos_connections')
    .select('id, status')
    .eq('business_id', businessId)
    .eq('provider', 'moniepoint')
    .maybeSingle();
  return data;
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const businessId = String(body.businessId || '');
  const auth = await authorizePos(req, businessId, { ownerOnly: true });
  if (!auth.ok) return auth.response;

  const terminalSerial = String(body.terminalSerial || '').trim();
  if (!terminalSerial) {
    return NextResponse.json(
      { error: 'Terminal serial required (printed on the terminal / Moniepoint dashboard)' },
      { status: 400 }
    );
  }
  const connection = await getConnection(businessId);
  if (!connection || connection.status !== 'connected') {
    return NextResponse.json(
      { error: 'Connect Moniepoint first', code: 'not_connected' },
      { status: 400 }
    );
  }

  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from('pos_terminals')
    .upsert(
      {
        connection_id: connection.id,
        business_id: businessId,
        terminal_serial: terminalSerial,
        label: body.label ? String(body.label).slice(0, 80) : null,
        store_label: body.storeLabel ? String(body.storeLabel).slice(0, 80) : null,
        active: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'connection_id,terminal_serial' }
    )
    .select('id, terminal_serial, label, store_label, active')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, terminal: data });
}

export async function DELETE(req: NextRequest) {
  const businessId = req.nextUrl.searchParams.get('businessId') || '';
  const terminalId = req.nextUrl.searchParams.get('terminalId') || '';
  const auth = await authorizePos(req, businessId, { ownerOnly: true });
  if (!auth.ok) return auth.response;
  if (!terminalId) {
    return NextResponse.json({ error: 'terminalId required' }, { status: 400 });
  }
  const sb = getSupabaseAdmin();
  const { error } = await sb
    .from('pos_terminals')
    .update({ active: false, updated_at: new Date().toISOString() })
    .eq('id', terminalId)
    .eq('business_id', businessId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
