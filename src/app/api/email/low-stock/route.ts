import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, rateLimit } from '@/lib/api-auth';
import { requireEntitlement } from '@/lib/subscription/entitlement-server';
import { sendLowStockAlertEmail } from '@/services/email/brevo-service';

export async function POST(request: NextRequest) {
  const caller = await getRequestUser(request);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!rateLimit(request, 'email-relay', 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  // Email sends cost money: entitled accounts only (trial counts).
  const entCheck = await requireEntitlement({
    feature: 'email_low_stock',
    requiredPlan: 'starter',
    userId: caller.id,
  });
  if (!entCheck.ok) {
    return NextResponse.json(entCheck.body, { status: entCheck.status });
  }
  try {
    const body = await request.json();
    const { email, businessName, lowStockItems } = body;

    if (!email || !businessName || !Array.isArray(lowStockItems)) {
      return NextResponse.json(
        { error: 'Missing required fields: email, businessName, lowStockItems' },
        { status: 400 }
      );
    }

    await sendLowStockAlertEmail(email, businessName, lowStockItems);

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[low-stock] Failed:', message);
    return NextResponse.json(
      { error: 'Failed to send low stock alert', details: message },
      { status: 500 }
    );
  }
}
