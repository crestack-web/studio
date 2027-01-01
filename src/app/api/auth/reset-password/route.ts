import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rateLimit } from '@/lib/api-auth';
import {
  verifyPasswordResetToken,
  assertResetTokenFresh,
} from '@/lib/password-reset-token';

/**
 * POST /api/auth/reset-password
 * Body: { token, password }
 * Verifies the purpose-bound reset token and updates the user's password.
 *
 * Single-use (2027-01-01 audit, critical #1): a token is honoured only if
 * it was issued after the account's last update — a successful reset bumps
 * `auth.users.updated_at`, so replaying the same link afterwards is
 * rejected. Consumed token ids (jti) are also tracked in memory as a
 * same-instance backstop covering the clock-skew tolerance window; the
 * updated_at check is the cross-instance mechanism. There is no
 * consumed-token table today; if one is added later, store jti there and
 * check it here instead of / in addition to the in-memory set.
 */
const consumedJtis = new Map<string, number>(); // jti -> exp (ms)

function pruneConsumedJtis(now: number) {
  if (consumedJtis.size < 1000) return;
  for (const [jti, exp] of consumedJtis) {
    if (exp < now) consumedJtis.delete(jti);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!rateLimit(request, 'reset-password', 20, 60 * 60 * 1000)) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const token = String(body.token || '').trim();
    const password = String(body.password || '');

    if (!token || !password) {
      return NextResponse.json(
        { error: 'Token and password are required' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters' },
        { status: 400 }
      );
    }

    // Verify the purpose-bound HMAC token. Email-confirmation tokens (and
    // pre-fix tokens with no purpose claim) fail here.
    const payload = verifyPasswordResetToken(token);

    pruneConsumedJtis(Date.now());
    if (consumedJtis.has(payload.jti)) {
      return NextResponse.json(
        {
          error:
            'This reset link has already been used. Please request a new one.',
        },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // The token must still match the account it was issued for, and must
    // have been issued after the account's last update (single-use).
    const { data: userData, error: lookupErr } =
      await supabase.auth.admin.getUserById(payload.userId);
    const account = userData?.user;
    if (lookupErr || !account) {
      return NextResponse.json(
        { error: 'Invalid reset link.' },
        { status: 400 }
      );
    }
    if (
      !account.email ||
      account.email.trim().toLowerCase() !== payload.email
    ) {
      return NextResponse.json(
        { error: 'Invalid reset link.' },
        { status: 400 }
      );
    }
    assertResetTokenFresh(payload, account.updated_at);

    // Burn the token before the update so a concurrent replay on this
    // instance cannot also succeed; if the update fails the user simply
    // requests a fresh link.
    consumedJtis.set(payload.jti, payload.exp);

    const { error: updateErr } = await supabase.auth.admin.updateUserById(
      payload.userId,
      { password }
    );

    if (updateErr) {
      console.error('[reset-password] update error:', updateErr.message);
      return NextResponse.json(
        { error: 'Failed to update password. Please request a new reset link.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Password updated successfully',
    });
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (
      msg.includes('expired') ||
      msg.includes('Invalid') ||
      msg.includes('already been used')
    ) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    console.error('[reset-password]', msg);
    return NextResponse.json(
      { error: 'Failed to reset password' },
      { status: 500 }
    );
  }
}
