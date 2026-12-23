import { createHmac, timingSafeEqual } from 'crypto';

/**
 * HMAC-signed admin session tokens issued after OTP verification.
 * Previously the token was unsigned base64 JSON, so anyone could forge
 * an admin session by encoding a whitelisted email.
 */
function secret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.PAYSTACK_SECRET_KEY ||
    ''
  );
}

export function signAdminToken(email: string, role: string): string | null {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(
    JSON.stringify({
      email: email.toLowerCase(),
      role,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = createHmac('sha256', key).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(
  token: string
): { email: string; role: string } | null {
  const key = secret();
  if (!key || !token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', key)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.email || !parsed?.exp || Date.now() > Number(parsed.exp)) {
      return null;
    }
    return { email: String(parsed.email).toLowerCase(), role: String(parsed.role || '') };
  } catch {
    return null;
  }
}
