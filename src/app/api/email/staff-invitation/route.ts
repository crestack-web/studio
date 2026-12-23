import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, rateLimit } from '@/lib/api-auth';
import { requireEntitlement } from '@/lib/subscription/entitlement-server';
import { sendStaffInvitationEmail } from '@/services/email/brevo-service';

export async function POST(request: NextRequest) {
  const caller = await getRequestUser(request);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!rateLimit(request, 'email-relay', 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  // Email sends cost money: entitled accounts only (trial counts).
  const entCheck = await requireEntitlement({
    feature: 'email_staff_invitation',
    requiredPlan: 'starter',
    userId: caller.id,
  });
  if (!entCheck.ok) {
    return NextResponse.json(entCheck.body, { status: entCheck.status });
  }
  try {
    const body = await request.json();
    const { email, staffName, businessName, tempPassword } = body;

    if (!email || !staffName || !businessName || !tempPassword) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    await sendStaffInvitationEmail(email, staffName, businessName, tempPassword);

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[staff-invitation] Failed:', message);
    return NextResponse.json(
      { error: 'Failed to send staff invitation', details: message },
      { status: 500 }
    );
  }
}
