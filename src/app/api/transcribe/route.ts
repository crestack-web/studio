import { NextRequest, NextResponse } from 'next/server';
import { getMistralClient, STT_MODEL } from '@/ai/mistral';
import { getRequestUser, hasBusinessAccess, rateLimit } from '@/lib/api-auth';
import { requireEntitlement } from '@/lib/subscription/entitlement-server';
import { TRANSCRIBE_CREDITS } from '@/lib/subscription/entitlement-core';
import { debitAskMoCredits, refundAskMoCredits } from '@/lib/ask-mo/metering';
import { getSupabaseAdmin } from '@/lib/supabase-server';

const MIME_EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp3': 'mp3',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
};

export async function POST(request: NextRequest) {
  let meteredBusinessId: string | null = null;
  let meteredRequestId: string | null = null;
  try {
    const caller = await getRequestUser(request);
    if (!caller) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }
    if (!rateLimit(request, 'transcribe', 60, 60 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }
    const body = await request.json();
    const { audioBase64, mimeType, language, businessId, requestId } = body;

    if (!audioBase64) {
      return NextResponse.json({ error: 'Missing audioBase64' }, { status: 400 });
    }
    // ~6MB of base64 ≈ a few minutes of voice note; anything bigger is abuse.
    if (typeof audioBase64 !== 'string' || audioBase64.length > 8_000_000) {
      return NextResponse.json({ error: 'Audio too large' }, { status: 413 });
    }

    // Entitlement + metering: STT is provider spend, same wallet.
    let walletBusinessId =
      typeof businessId === 'string' && businessId.trim() ? businessId.trim() : null;
    if (walletBusinessId && !(await hasBusinessAccess(caller.id, walletBusinessId))) {
      return NextResponse.json({ error: 'Not allowed for this business' }, { status: 403 });
    }
    if (!walletBusinessId) {
      const { data: profile } = await getSupabaseAdmin()
        .from('users')
        .select('business_id')
        .eq('id', caller.id)
        .maybeSingle();
      walletBusinessId = (profile as any)?.business_id || null;
    }
    const entCheck = await requireEntitlement({
      feature: 'transcribe',
      requiredPlan: 'starter',
      businessId: walletBusinessId,
      userId: caller.id,
    });
    if (!entCheck.ok) {
      return NextResponse.json(entCheck.body, { status: entCheck.status });
    }
    if (walletBusinessId) {
      meteredRequestId =
        typeof requestId === 'string' && requestId.trim()
          ? requestId.trim().slice(0, 128)
          : crypto.randomUUID();
      const meter = await debitAskMoCredits({
        businessId: walletBusinessId,
        entitlement: entCheck.entitlement,
        credits: TRANSCRIBE_CREDITS,
        requestId: meteredRequestId,
        feature: 'transcribe',
      });
      if (!meter.ok) {
        return NextResponse.json(meter.body, { status: meter.status });
      }
      if (!meter.unmetered) meteredBusinessId = walletBusinessId;
    }

    // Strip the data URI prefix if present (e.g. "data:audio/webm;base64,...")
    const base64Data = audioBase64.includes(',')
      ? audioBase64.split(',')[1]
      : audioBase64;

    const resolvedMimeType = mimeType || 'audio/webm';
    const resolvedLanguage = language || 'en';

    const mistral = getMistralClient();
    const audioBuffer = Buffer.from(base64Data, 'base64');
    const extension = MIME_EXTENSIONS[resolvedMimeType] || 'webm';
    const audioFile = new File([audioBuffer], `audio.${extension}`, { type: resolvedMimeType });

    const result = await mistral.audio.transcriptions.complete({
      model: STT_MODEL,
      file: audioFile,
      language: resolvedLanguage,
    });

    const transcription = result.text?.trim() || '';
    return NextResponse.json({ transcription });
  } catch (error) {
    if (meteredBusinessId && meteredRequestId) {
      await refundAskMoCredits({
        businessId: meteredBusinessId,
        requestId: meteredRequestId,
        feature: 'transcribe',
        reason: 'transcribe_failed',
      });
    }
    console.error('[/api/transcribe] Error:', error);
    return NextResponse.json(
      { error: 'Failed to transcribe audio' },
      { status: 500 }
    );
  }
}
