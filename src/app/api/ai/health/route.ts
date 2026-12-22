import { NextRequest, NextResponse } from 'next/server';
import {
  getOpenAICompatibleConfig,
  isOpenAICompatibleConfigured,
  probeOpenAICompatible,
} from '@/ai/openai-compatible';

export const dynamic = 'force-dynamic';

/**
 * Diagnostics for the self-hosted MO model. Set AI_HEALTH_TOKEN to require
 * `x-ai-health-token` (required in production). Never returns credentials
 * or the upstream base URL.
 */
export async function GET(request: NextRequest) {
  const healthToken = process.env.AI_HEALTH_TOKEN?.trim();
  if (healthToken || process.env.NODE_ENV === 'production') {
    if (!healthToken || request.headers.get('x-ai-health-token') !== healthToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  const config = getOpenAICompatibleConfig();
  const localEnabled = isOpenAICompatibleConfigured();
  const mistralEnabled = Boolean(
    process.env.MISTRAL_API_KEY &&
    process.env.MISTRAL_API_KEY !== 'your-mistral-api-key'
  );

  const probe = localEnabled ? await probeOpenAICompatible() : null;

  return NextResponse.json({
    ok: Boolean(probe?.ok || mistralEnabled),
    selfHosted: {
      configured: localEnabled,
      authenticated: Boolean(config.apiKey),
      model: config.model,
      reasoningEffort: config.reasoningEffort,
      probe,
    },
    mistralFallback: mistralEnabled,
  });
}
