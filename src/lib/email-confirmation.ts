/**
 * Custom email confirmation tokens (HMAC).
 * Used so confirmation emails are sent via Resend, not Supabase Auth mail.
 *
 * Security (2027-01-01 audit, critical #1): tokens are purpose-bound.
 * The signing key is derived distinctly for this purpose and the payload
 * carries `purpose: 'email-confirm'`, so a confirmation token can never be
 * replayed as a password-reset token (or vice versa). Tokens minted before
 * this change have no purpose claim and were signed with the raw secret;
 * they no longer verify — affected users simply request a fresh link.
 */

import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { BUSMO_LOGO } from '@/services/email/email-constants';

const TOKEN_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours

export const EMAIL_CONFIRM_PURPOSE = 'email-confirm' as const;

/**
 * Purpose-specific signing key, derived from the configured secret with a
 * purpose label. Even when the same base secret backs both token types,
 * the derived keys differ, so signatures never validate cross-purpose.
 */
function getPurposeKey(): Buffer {
  const secret =
    process.env.EMAIL_CONFIRM_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.RESEND_API_KEY ||
    '';
  if (!secret) {
    throw new Error(
      'EMAIL_CONFIRM_SECRET (or SUPABASE_SERVICE_ROLE_KEY) is required for email confirmation tokens.'
    );
  }
  return createHmac('sha256', secret)
    .update('busmo:email-confirm:v2')
    .digest();
}

/**
 * Origins that may appear in emailed links. The request `Origin` header is
 * attacker-controlled and must never be reflected into a link carrying a
 * token; anything not allowlisted falls back to the canonical site origin.
 * Server-configured app/site URL env vars are trusted configuration.
 * Localhost is allowed outside production for development only.
 */
const ALLOWED_LINK_ORIGINS = ['https://busmo.io', 'https://www.busmo.io'];

function configuredOrigins(): string[] {
  const origins: string[] = [];
  for (const value of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
  ]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' || isLocalHost(url.hostname)) {
        origins.push(url.origin);
      }
    } catch {
      /* ignore malformed configuration */
    }
  }
  return origins;
}

function isLocalHost(hostname: string): boolean {
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(
    hostname.toLowerCase()
  );
}

export function resolveConfirmOrigin(candidate?: string | null): string {
  const configured = configuredOrigins();
  const allowed = new Set([...ALLOWED_LINK_ORIGINS, ...configured]);
  if (candidate) {
    try {
      const url = new URL(candidate);
      if (allowed.has(url.origin)) return url.origin;
      if (
        process.env.NODE_ENV !== 'production' &&
        isLocalHost(url.hostname) &&
        (url.protocol === 'http:' || url.protocol === 'https:')
      ) {
        return url.origin;
      }
    } catch {
      /* fall through to the canonical origin */
    }
  }
  return configured[0] || 'https://www.busmo.io';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function b64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromB64url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, 'base64');
}

export interface ConfirmTokenPayload {
  purpose: typeof EMAIL_CONFIRM_PURPOSE;
  userId: string;
  email: string;
  iat: number;
  exp: number;
  jti: string;
}

/** Create a signed, time-limited, purpose-bound confirmation token. */
export function createEmailConfirmToken(userId: string, email: string): string {
  const iat = Date.now();
  const payload = b64url(
    JSON.stringify({
      purpose: EMAIL_CONFIRM_PURPOSE,
      userId,
      email: email.toLowerCase().trim(),
      iat,
      exp: iat + TOKEN_TTL_MS,
      jti: randomUUID(),
    })
  );
  const sig = createHmac('sha256', getPurposeKey()).update(payload).digest();
  return `${payload}.${b64url(sig)}`;
}

/** Verify token; throws if invalid or expired. */
export function verifyEmailConfirmToken(token: string): ConfirmTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new Error('Invalid confirmation link.');
  }
  const [payloadB64, sigB64] = parts;
  const expected = createHmac('sha256', getPurposeKey()).update(payloadB64).digest();
  const actual = fromB64url(sigB64);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new Error('Invalid or tampered confirmation link.');
  }
  let data: ConfirmTokenPayload;
  try {
    data = JSON.parse(fromB64url(payloadB64).toString('utf8'));
  } catch {
    throw new Error('Invalid confirmation link.');
  }
  if (
    data?.purpose !== EMAIL_CONFIRM_PURPOSE ||
    !data?.userId ||
    !data?.email ||
    !data?.exp ||
    !data?.iat ||
    !data?.jti
  ) {
    throw new Error('Invalid confirmation link.');
  }
  if (data.iat > Date.now() + 5 * 60 * 1000) {
    throw new Error('Invalid confirmation link.');
  }
  if (Date.now() > data.exp) {
    throw new Error('This confirmation link has expired. Please request a new one.');
  }
  return data;
}

export function buildConfirmEmailUrl(token: string, origin?: string): string {
  const base = resolveConfirmOrigin(origin);
  return `${base}/confirm-email?token=${encodeURIComponent(token)}`;
}

export function buildConfirmationEmailHtml(params: {
  name: string;
  confirmUrl: string;
}): string {
  const { name, confirmUrl } = params;
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f4f4f8;font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;">
  <div style="max-width:560px;margin:32px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
    <div style="background:linear-gradient(135deg,#6B3FE7 0%,#8B5CF6 100%);padding:36px 28px;text-align:center;color:#fff;">
      <img src="${BUSMO_LOGO}" alt="Busmo" width="80" height="80" style="border-radius:16px;background:white;padding:8px;box-shadow:0 4px 12px rgba(0,0,0,0.15);margin-bottom:16px;" />
      <h1 style="margin:0;font-size:26px;font-weight:700;">Confirm your email</h1>
      <p style="margin:10px 0 0;opacity:0.95;font-size:15px;">One quick step to activate your Busmo account</p>
    </div>
    <div style="padding:32px 28px;color:#333;line-height:1.6;">
      <p style="font-size:16px;">Hi ${escapeHtml(name || 'there')},</p>
      <p>Thanks for signing up for <strong>Busmo</strong>. Please confirm your email address so we know it's really you.</p>
      <div style="text-align:center;margin:28px 0;">
        <a href="${confirmUrl}" style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg,#6B3FE7 0%,#8B5CF6 100%);color:#fff;text-decoration:none;border-radius:10px;font-weight:600;font-size:15px;">
          Confirm email address
        </a>
      </div>
      <p style="font-size:13px;color:#6b7280;">This link expires in 48 hours. If you didn't create a Busmo account, you can ignore this email.</p>
      <p style="font-size:12px;color:#9ca3af;word-break:break-all;margin-top:20px;">Or paste this URL into your browser:<br/>${confirmUrl}</p>
    </div>
    <div style="padding:20px 28px;background:#f9fafb;text-align:center;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">
      © ${new Date().getFullYear()} Busmo · Built for African commerce
    </div>
  </div>
</body>
</html>`;
}
