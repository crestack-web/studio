import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, rateLimit } from '@/lib/api-auth';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { sendTransactionalEmail } from '@/services/email/brevo-service';
import {
  createEmailConfirmToken,
  buildConfirmEmailUrl,
  buildConfirmationEmailHtml,
} from '@/lib/email-confirmation';

/**
 * POST /api/auth/send-confirmation
 *
 * Sends a confirmation email for an account. Identity is NEVER taken from
 * the request body (2027-01-01 audit, critical #1: the old route minted a
 * token for any body-supplied userId and emailed it to any body-supplied
 * address, which combined with token-purpose confusion was account
 * takeover).
 *
 * Two legitimate callers exist:
 *  1. A signed-in user re-requesting confirmation — identity comes from
 *     the session (cookie or Bearer token) via getRequestUser.
 *  2. The signup flow, where the account was just created unconfirmed and
 *     therefore has NO session yet. In that case only an email may be
 *     supplied; the account is looked up server-side and the token is
 *     emailed to the account's own address — never to an address paired
 *     with a caller-chosen userId. This is the same trust model as
 *     resend-confirmation / request-reset: possession of the inbox is
 *     the proof, and the response does not reveal whether the account
 *     exists or is already confirmed.
 */
const GENERIC_MESSAGE =
  'If an account exists for this email and still needs confirmation, a confirmation link was sent.';

export async function POST(request: NextRequest) {
  try {
    if (!rateLimit(request, 'send-confirmation', 5, 60 * 60 * 1000)) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    // NOTE: body.userId is deliberately ignored.
    const bodyEmail = String(body.email || '')
      .trim()
      .toLowerCase();

    let userId: string | null = null;
    let email: string | null = null;
    let name = 'there';

    const sessionUser = await getRequestUser(request);
    if (sessionUser) {
      userId = sessionUser.id;
      email = sessionUser.email?.trim().toLowerCase() || null;
      name = String(body.name || '').trim() || 'there';
      if (!email) {
        return NextResponse.json(
          { error: 'Your account has no email address to confirm.' },
          { status: 400 }
        );
      }
    } else {
      if (!bodyEmail || !bodyEmail.includes('@')) {
        return NextResponse.json(
          { error: 'A valid email is required' },
          { status: 400 }
        );
      }
      const admin = getSupabaseAdmin();
      let found: any = null;
      for (let page = 1; page <= 20; page++) {
        const { data, error } = await admin.auth.admin.listUsers({
          page,
          perPage: 1000,
        });
        if (error) throw error;
        found = data.users.find((u) => u.email?.toLowerCase() === bodyEmail);
        if (found || data.users.length < 1000) break;
      }
      if (!found || found.email_confirmed_at) {
        // Do not reveal whether the account exists / is confirmed.
        return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
      }
      userId = found.id;
      email = String(found.email).trim().toLowerCase();
      name =
        found.user_metadata?.full_name || found.user_metadata?.name || 'there';
    }

    if (!userId || !email) {
      return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
    }
    const token = createEmailConfirmToken(userId, email);
    // Origin is allowlisted inside buildConfirmEmailUrl; an arbitrary
    // Origin header is never reflected into the emailed link.
    const confirmUrl = buildConfirmEmailUrl(
      token,
      request.headers.get('origin') || undefined
    );
    const htmlContent = buildConfirmationEmailHtml({ name, confirmUrl });

    await sendTransactionalEmail({
      to: [{ email, name }],
      subject: 'Confirm your Busmo email address',
      htmlContent,
    });

    return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
  } catch (err: any) {
    console.error('[send-confirmation]', err?.message || err);
    return NextResponse.json(
      { error: 'Failed to send confirmation email' },
      { status: 500 }
    );
  }
}
