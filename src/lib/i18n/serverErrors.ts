// Map server/API error payloads to translatable client messages.
//
// API routes return either a human English sentence
// ({ error: 'Connect WhatsApp first' }) or a machine code
// ({ error: 'embedded_signup_not_configured' }). Sentences are passed
// through tx() so known ones translate via src/lib/i18n dictionaries
// (unknown sentences fall back to the English the server sent, which
// keeps debugging detail). Codes are mapped to a friendly English
// source string first, so users never see a raw snake_case code.
// This changes no API contract — it only affects client display.

type Tx = (
  source: string,
  params?: Record<string, string | number>,
) => string;

const CODE_TO_SOURCE: Record<string, string> = {
  embedded_signup_not_configured:
    'WhatsApp signup is not configured yet. Please contact support.',
  invalid_body: 'Something was wrong with that request. Please try again.',
  invalid_json: 'Something was wrong with that request. Please try again.',
  invalid_waba_id: 'That WhatsApp account could not be verified. Please try again.',
  number_belongs_to_another_business:
    'That WhatsApp number is already connected to another business.',
  unauthorized: 'Please sign in again.',
  not_authenticated: 'Please sign in again.',
  not_found: 'Not found',
  business_id_required: 'Business not found — please refresh',
  businessId_required: 'Business not found — please refresh',
};

export function translateServerError(
  tx: Tx,
  raw: unknown,
  fallbackSource: string,
): string {
  const message = typeof raw === 'string' ? raw.trim() : '';
  if (!message) return tx(fallbackSource);
  const mapped = CODE_TO_SOURCE[message];
  if (mapped) return tx(mapped);
  // Unknown machine code (snake_case / no spaces): show the friendly
  // fallback instead of leaking the code.
  if (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(message)) return tx(fallbackSource);
  return tx(message);
}
