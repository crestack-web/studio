import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/api-auth';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { sendTransactionalEmail } from '@/services/email/brevo-service';
import {
  createEmailConfirmToken,
  buildConfirmEmailUrl,
  buildConfirmationEmailHtml,
} from '@/lib/email-confirmation';

/**
 * POST /api/auth/resend-confirmation
 * Body: { email }
 * Looks up the account by email server-side (Admin) and, if it exists and
 * is still unconfirmed, sends a new confirmation link to the account's own
 * address. The response is identical whether or not the account exists or
 * is already confirmed, so this cannot be used to enumerate accounts.
 */
const GENERIC_MESSAGE =
  'If an account exists for this email and still needs confirmation, a confirmation link was sent.';

export async function POST(request: NextRequest) {
  try {
    if (!rateLimit(request, 'resend-confirmation', 5, 60 * 60 * 1000)) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '')
      .trim()
      .toLowerCase();

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { error: 'Valid email is required' },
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
      found = data.users.find((u) => u.email?.toLowerCase() === email);
      if (found || data.users.length < 1000) break;
    }

    if (found && !found.email_confirmed_at) {
      const accountEmail = String(found.email).trim().toLowerCase();
      const name =
        found.user_metadata?.full_name || found.user_metadata?.name || 'there';
      const token = createEmailConfirmToken(found.id, accountEmail);
      // Origin is allowlisted inside buildConfirmEmailUrl; an arbitrary
      // Origin header is never reflected into the emailed link.
      const confirmUrl = buildConfirmEmailUrl(
        token,
        request.headers.get('origin') || undefined
      );
      const htmlContent = buildConfirmationEmailHtml({ name, confirmUrl });
      await sendTransactionalEmail({
        to: [{ email: accountEmail, name }],
        subject: 'Confirm your Busmo email address',
        htmlContent,
      });
    }

    return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
  } catch (err: any) {
    console.error('[resend-confirmation]', err?.message || err);
    return NextResponse.json(
      { error: 'Failed to resend confirmation email' },
      { status: 500 }
    );
  }
}
