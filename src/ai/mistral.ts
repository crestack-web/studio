import { Mistral } from '@mistralai/mistralai';

/**
 * Mistral is Busmo's AI provider. Cost tiering:
 *  - DEFAULT_MODEL (mistral-small-latest): everyday chat/generation —
 *    Ask MO text, support agent, industries MO, MO Sales/WhatsApp,
 *    NL-to-definition, admin drafts, crew dispatch/voice.
 *  - FLAGSHIP_MODEL (mistral-large-latest): only where code already tiers
 *    up — Ask MO image/vision requests and crew code/site generation
 *    fallbacks.
 * Both are env-overridable (MISTRAL_MODEL / MISTRAL_FLAGSHIP_MODEL) so
 * models can be swapped in Vercel without a deploy of new code.
 */
export const DEFAULT_MODEL =
  process.env.MISTRAL_MODEL?.trim() || 'mistral-small-latest';
export const FLAGSHIP_MODEL =
  process.env.MISTRAL_FLAGSHIP_MODEL?.trim() || 'mistral-large-latest';
/** Escalation chain if the default model errors: medium, then flagship. */
export const FALLBACK_MODELS = Array.from(
  new Set(['mistral-medium-latest', FLAGSHIP_MODEL])
).filter((model) => model !== DEFAULT_MODEL);
export const STT_MODEL = 'voxtral-mini-latest';

export function getMistralClient(): Mistral {
  return new Mistral({ apiKey: process.env.MISTRAL_API_KEY || '' });
}
