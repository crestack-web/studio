/**
 * Custom password-reset tokens (HMAC).
 * Sent via Resend, not Supabase Auth mail.
 *
 * Security (2027-01-01 audit, critical #1): tokens are purpose-bound.
 * The signing key is derived distinctly for this purpose and the payload
 * carries `purpose: 'password-reset'`, so an email-confirmation token can
 * never be replayed here to take over an account (or vice versa). Tokens
 * minted before this change have no purpose claim and were signed with the
 * raw secret; they no longer verify — users request a fresh link.
 *
 * Single-use: the payload carries `iat` + `jti`. The reset route rejects a
 * token issued before the account's last update (a successful reset bumps
 * `auth.users.updated_at`, so replaying the same link afterwards fails)
 * and also tracks consumed `jti`s in memory as a same-instance backstop.
 */

import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { BUSMO_LOGO } from '@/services/email/email-constants';

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export const PASSWORD_RESET_PURPOSE = 'password-reset' as const;

/**
 * Purpose-specific signing key, derived from the configured secret with a
 * purpose label distinct from the email-confirmation derivation. A dedicated
 * PASSWORD_RESET_SECRET may be set; even when the same base secret backs
 * both token types, the derived keys differ, so signatures never validate
 * cross-purpose.
 */
function getPurposeKey(): Buffer {
  const secret =
    process.env.PASSWORD_RESET_SECRET ||
    process.env.EMAIL_CONFIRM_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.RESEND_API_KEY ||
    '';
  if (!secret) {
    throw new Error(
      'PASSWORD_RESET_SECRET (or EMAIL_CONFIRM_SECRET / SUPABASE_SERVICE_ROLE_KEY) is required for password reset tokens.'
    );
  }
  return createHmac('sha256', secret)
    .update('busmo:password-reset:v2')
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

export function resolveResetOrigin(candidate?: string | null): string {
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

export interface PasswordResetPayload {
  purpose: typeof PASSWORD_RESET_PURPOSE;
  userId: string;
  email: string;
  iat: number;
  exp: number;
  jti: string;
}

export function createPasswordResetToken(userId: string, email: string): string {
  const iat = Date.now();
  const payload = b64url(
    JSON.stringify({
      purpose: PASSWORD_RESET_PURPOSE,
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

export function verifyPasswordResetToken(token: string): PasswordResetPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new Error('Invalid reset link.');
  }
  const [payloadB64, sigB64] = parts;
  const expected = createHmac('sha256', getPurposeKey()).update(payloadB64).digest();
  const actual = fromB64url(sigB64);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new Error('Invalid or tampered reset link.');
  }
  let data: PasswordResetPayload;
  try {
    data = JSON.parse(fromB64url(payloadB64).toString('utf8'));
  } catch {
    throw new Error('Invalid reset link.');
  }
  if (
    data?.purpose !== PASSWORD_RESET_PURPOSE ||
    !data?.userId ||
    !data?.email ||
    !data?.exp ||
    !data?.iat ||
    !data?.jti
  ) {
    throw new Error('Invalid reset link.');
  }
  if (data.iat > Date.now() + 5 * 60 * 1000) {
    throw new Error('Invalid reset link.');
  }
  if (Date.now() > data.exp) {
    throw new Error('This reset link has expired. Please request a new one.');
  }
  return data;
}

/**
 * Single-use / staleness check. A successful password reset (or any other
 * account update) bumps `auth.users.updated_at`; a token issued before
 * that moment must no longer be honoured, so a used reset link cannot be
 * replayed and links issued before a password change die with it.
 * `accountUpdatedAt` is the ISO timestamp from the Supabase Admin API.
 * A 1s tolerance absorbs app/DB clock skew; the reset route's consumed-jti
 * set covers same-instance replay inside that window.
 */
export function assertResetTokenFresh(
  payload: PasswordResetPayload,
  accountUpdatedAt: string | null | undefined
): void {
  if (!accountUpdatedAt) return;
  const updatedAtMs = Date.parse(accountUpdatedAt);
  if (Number.isNaN(updatedAtMs)) return;
  if (updatedAtMs > payload.iat + 1000) {
    throw new Error(
      'This reset link has already been used or superseded. Please request a new one.'
    );
  }
}

export function buildResetUrl(token: string, origin?: string): string {
  const base = resolveResetOrigin(origin);
  return `${base}/reset-password?token=${encodeURIComponent(token)}`;
}

export function buildResetPasswordEmailHtml(params: {
  name: string;
  resetUrl: string;
}): string {
  const { name, resetUrl } = params;
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f4f4f8;font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;">
  <div style="max-width:560px;margin:32px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
    <div style="background:linear-gradient(135deg,#6B3FE7 0%,#8B5CF6 100%);padding:36px 28px;text-align:center;color:#fff;">
      <img src="${BUSMO_LOGO}" alt="Busmo" width="80" height="80" style="border-radius:16px;background:white;padding:8px;box-shadow:0 4px 12px rgba(0,0,0,0.15);margin-bottom:16px;" />
      <h1 style="margin:0;font-size:26px;font-weight:700;">Reset your password</h1>
      <p style="margin:10px 0 0;opacity:0.95;font-size:15px;">You requested a password reset for your Busmo account</p>
    </div>
    <div style="padding:32px 28px;color:#333;line-height:1.6;">
      <p style="font-size:16px;">Hi ${escapeHtml(name || 'there')},</p>
      <p>Click the button below to set a new password. This link expires in <strong>1 hour</strong>.</p>
      <div style="text-align:center;margin:28px 0;">
        <a href="${resetUrl}" style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg,#6B3FE7 0%,#8B5CF6 100%);color:#fff;text-decoration:none;border-radius:10px;font-weight:600;font-size:15px;">
          Set new password
        </a>
      </div>
      <p style="font-size:13px;color:#6b7280;">If you didn't request a password reset, you can safely ignore this email.</p>
      <p style="font-size:12px;color:#9ca3af;word-break:break-all;margin-top:20px;">Or paste this URL into your browser:<br/>${resetUrl}</p>
    </div>
    <div style="padding:20px 28px;background:#f9fafb;text-align:center;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">
      © ${new Date().getFullYear()} Busmo · Built for African commerce
    </div>
  </div>
</body>
</html>`;
}
