import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { decryptCredentials } from '@/lib/pos/crypto';
import {
  parsePosPayload,
  verifyWebhookSignature,
  webhookDedupeKey,
} from '@/lib/pos/moniepoint-parse';
import { confirmFromProvider, loadRequestByReference } from '@/lib/pos/reconcile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/webhooks/moniepoint
 *
 * Merchant pastes this URL in Moniepoint dashboard:
 * Settings → POS Apps Developer → Webhooks → New Subscription
 * (Purchase, Transfers, Card Transfers, POS Transfers).
 *
 * Trust model: the webhook is a TRIGGER, not proof. We store the
 * raw event (deduped), best-effort verify the signature against
 * the merchant's stored webhook secret, then confirm the outcome
 * via Moniepoint's status API before any sale is marked paid.
 * Unknown references are stored and acknowledged (200) so
 * Moniepoint does not retry forever; duplicates are 200 no-ops.
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text().catch(() => '');
  let payload: unknown = null;
  try {
    payload = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    payload = { raw: rawBody.slice(0, 2000) };
  }
  const parsed = parsePosPayload(payload);
  const dedupeKey = webhookDedupeKey(parsed, rawBody);
  const sb = getSupabaseAdmin();

  // Dedupe first: retries of the same delivery are no-ops.
  const { data: inserted, error: insertErr } = await sb
    .from('pos_webhook_events')
    .insert({
      provider: 'moniepoint',
      dedupe_key: dedupeKey,
      merchant_reference: parsed.merchantReference,
      event_type: parsed.eventType,
      raw_payload: payload as any,
    })
    .select('id')
    .maybeSingle();

  if (insertErr) {
    if (String(insertErr.code) === '23505') {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    // Storage failure: still try to reconcile below, but log loudly.
    console.error('[moniepoint webhook] event store failed', insertErr.message);
  }
  const eventId = inserted?.id || null;

  const finish = async (result: string, signatureVerified: boolean | null) => {
    if (eventId) {
      await sb
        .from('pos_webhook_events')
        .update({
          processed_at: new Date().toISOString(),
          process_result: result,
          signature_verified: signatureVerified,
        })
        .eq('id', eventId);
    }
  };

  if (!parsed.merchantReference) {
    await finish('ignored_no_reference', null);
    return NextResponse.json({ ok: true, ignored: 'no_reference' });
  }

  const loaded = await loadRequestByReference(parsed.merchantReference);
  if (!loaded) {
    // Payment on the terminal that Busmo did not push (e.g. manual
    // POS sale). Stored for audit; nothing to reconcile.
    await finish('ignored_unknown_reference', null);
    return NextResponse.json({ ok: true, ignored: 'unknown_reference' });
  }

  // Best-effort signature check against the merchant's secret.
  let signatureVerified: boolean | null = null;
  try {
    const creds = decryptCredentials(
      String(loaded.connection.encrypted_credentials)
    );
    if (creds.webhookSecret) {
      const headers: Record<string, string | null> = {};
      req.headers.forEach((v, k) => {
        headers[k.toLowerCase()] = v;
      });
      signatureVerified = verifyWebhookSignature(rawBody, headers, creds.webhookSecret);
    }
  } catch {
    signatureVerified = null;
  }

  await sb
    .from('pos_connections')
    .update({ last_webhook_at: new Date().toISOString() })
    .eq('id', loaded.connection.id);

  // Confirm with Moniepoint (source of truth) and reconcile once.
  try {
    const result = await confirmFromProvider(parsed.merchantReference);
    await finish(
      `confirmed:${result.status}${result.duplicate ? ':duplicate' : ''}`,
      signatureVerified
    );
    return NextResponse.json({
      ok: true,
      status: result.status,
      duplicate: !!result.duplicate,
    });
  } catch (e) {
    // Do not 500: Moniepoint retries help nobody if our confirm
    // path is down; cashier poll + nightly check will reconcile.
    console.error('[moniepoint webhook] confirm failed', e);
    await finish('confirm_failed', signatureVerified);
    return NextResponse.json({ ok: true, status: 'pending', confirm: 'failed' });
  }
}
