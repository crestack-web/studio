import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, rateLimit } from '@/lib/api-auth';
import { requireEntitlement } from '@/lib/subscription/entitlement-server';
import { sendBusinessInsightsEmail } from '@/services/email/subscription-emails';

export async function POST(request: NextRequest) {
  const caller = await getRequestUser(request);
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!rateLimit(request, 'email-relay', 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  // Email sends cost money: entitled accounts only (trial counts).
  const entCheck = await requireEntitlement({
    feature: 'email_business_insights',
    requiredPlan: 'starter',
    userId: caller.id,
  });
  if (!entCheck.ok) {
    return NextResponse.json(entCheck.body, { status: entCheck.status });
  }
  try {
    const body = await request.json();
    const { email, name, businessName, insights, generatedAt } = body;

    if (!email || !name || !insights) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    console.log(`🎯 [Business Insights API] Sending insights to ${email}`);

    await sendBusinessInsightsEmail({
      email,
      name,
      businessName: businessName || 'Your Business',
      insights,
      generatedAt: generatedAt || new Date().toISOString(),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('❌ [Business Insights API] Error:', error);
    return NextResponse.json(
      { error: 'Failed to send business insights' },
      { status: 500 }
    );
  }
}
