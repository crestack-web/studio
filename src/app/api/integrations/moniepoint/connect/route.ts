import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { authorizePos, webhookUrl } from '@/lib/pos/api-helpers';
import {
  decryptCredentials,
  encryptCredentials,
  posEncryptionConfigured,
} from '@/lib/pos/crypto';
import { introspect, MoniepointError } from '@/lib/pos/moniepoint-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET — connection status + terminals (never returns credentials).
 * POST — connect/reconnect: verify API key via introspect, store encrypted.
 * DELETE — disconnect: wipe credentials, keep history.
 */

export async function GET(req: NextRequest) {
  const businessId = req.nextUrl.searchParams.get('businessId') || '';
  const auth = await authorizePos(req, businessId);
  if (!auth.ok) return auth.response;

  const sb = getSupabaseAdmin();
  const { data: connection } = await sb
    .from('pos_connections')
    .select(
      'id, provider_business_id, provider_business_name, amount_unit, status, last_verified_at, last_webhook_at, created_at'
    )
    .eq('business_id', businessId)
    .eq('provider', 'moniepoint')
    .maybeSingle();

  let terminals: unknown[] = [];
  if (connection) {
    const { data } = await sb
      .from('pos_terminals')
      .select('id, terminal_serial, label, store_label, active, created_at')
      .eq('business_id', businessId)
      .order('created_at', { ascending: true });
    terminals = data || [];
  }

  return NextResponse.json({
    connected: !!connection && connection.status === 'connected',
    connection: connection || null,
    terminals,
    webhookUrl: webhookUrl(),
    encryptionConfigured: posEncryptionConfigured(),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const businessId = String(body.businessId || '');
  const auth = await authorizePos(req, businessId, { ownerOnly: true });
  if (!auth.ok) return auth.response;

  if (!posEncryptionConfigured()) {
    return NextResponse.json(
      {
        error:
          'Server is missing POS_CREDENTIALS_ENCRYPTION_KEY. Set it in Vercel before connecting Moniepoint.',
        code: 'encryption_not_configured',
      },
      { status: 503 }
    );
  }

  const apiKey = String(body.apiKey || '').trim();
  const clientId = body.clientId ? String(body.clientId).trim() : undefined;
  const webhookSecret = body.webhookSecret
    ? String(body.webhookSecret).trim()
    : undefined;
  const amountUnit = body.amountUnit === 'naira' ? 'naira' : 'kobo';
  if (!apiKey) {
    return NextResponse.json({ error: 'Moniepoint API key required' }, { status: 400 });
  }

  let businesses: { id: string; businessName: string | null }[] = [];
  try {
    ({ businesses } = await introspect(apiKey));
  } catch (e) {
    const status = e instanceof MoniepointError ? e.status : 502;
    return NextResponse.json(
      {
        error:
          e instanceof Error
            ? e.message
            : 'Could not verify Moniepoint API key',
        code: 'introspect_failed',
      },
      { status: status === 401 || status === 403 ? 400 : 502 }
    );
  }

  const chosen =
    businesses.find((b) => b.id === String(body.providerBusinessId || '')) ||
    businesses[0] ||
    null;

  // Preserve an existing webhook secret when reconnecting without one.
  const sb = getSupabaseAdmin();
  let preservedSecret: string | undefined;
  if (!webhookSecret) {
    const { data: existing } = await sb
      .from('pos_connections')
      .select('encrypted_credentials')
      .eq('business_id', businessId)
      .eq('provider', 'moniepoint')
      .maybeSingle();
    if (existing?.encrypted_credentials) {
      try {
        preservedSecret = decryptCredentials(
          String(existing.encrypted_credentials)
        ).webhookSecret;
      } catch {
        preservedSecret = undefined;
      }
    }
  }

  const now = new Date().toISOString();
  const { data: connection, error } = await sb
    .from('pos_connections')
    .upsert(
      {
        business_id: businessId,
        provider: 'moniepoint',
        provider_business_id: chosen?.id || null,
        provider_business_name: chosen?.businessName || null,
        encrypted_credentials: encryptCredentials({
          apiKey,
          clientId,
          webhookSecret: webhookSecret || preservedSecret,
        }),
        amount_unit: amountUnit,
        status: 'connected',
        last_verified_at: now,
        created_by: auth.userId,
        updated_at: now,
      },
      { onConflict: 'business_id,provider' }
    )
    .select(
      'id, provider_business_id, provider_business_name, amount_unit, status, last_verified_at'
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to save connection: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    connection,
    businesses,
    webhookUrl: webhookUrl(),
  });
}

export async function DELETE(req: NextRequest) {
  const businessId = req.nextUrl.searchParams.get('businessId') || '';
  const auth = await authorizePos(req, businessId, { ownerOnly: true });
  if (!auth.ok) return auth.response;

  const sb = getSupabaseAdmin();
  // Wipe credentials; keep connection row + payment history for audit.
  const { error } = await sb
    .from('pos_connections')
    .update({
      encrypted_credentials: 'disconnected',
      status: 'disconnected',
      updated_at: new Date().toISOString(),
    })
    .eq('business_id', businessId)
    .eq('provider', 'moniepoint');
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, disconnected: true });
}
