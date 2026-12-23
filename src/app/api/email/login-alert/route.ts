import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, rateLimit } from '@/lib/api-auth';
import { sendLoginAlertEmail } from '@/services/email/security-emails';

export async function POST(request: NextRequest) {
  const caller = await getRequestUser(request);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!rateLimit(request, 'email-relay', 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  try {
    const body = await request.json();
    const { email, name, device, browser, location, loginTime, ipAddress } = body;

    if (!email || !name) {
      return NextResponse.json(
        { error: 'Missing required fields: email, name' },
        { status: 400 }
      );
    }

    await sendLoginAlertEmail({
      email,
      name,
      device: device || 'Unknown device',
      browser: browser || 'Unknown browser',
      location,
      loginTime: loginTime || new Date().toISOString(),
      ipAddress,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[login-alert] Failed to send:', message);
    return NextResponse.json(
      { error: 'Failed to send login alert', details: message },
      { status: 500 }
    );
  }
}
