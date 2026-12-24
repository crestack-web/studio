import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser, hasBusinessAccess, isBusinessOwner } from '@/lib/api-auth';
import { requireEntitlement } from '@/lib/subscription/entitlement-server';

export type PosAuth =
  | { ok: true; userId: string; businessId: string }
  | { ok: false; response: NextResponse };

/**
 * Auth + business access + Growth ('standard') entitlement gate
 * for Moniepoint POS routes. Owner-only for connection management.
 */
export async function authorizePos(
  req: NextRequest,
  businessId: string,
  opts: { ownerOnly?: boolean } = {}
): Promise<PosAuth> {
  const user = await getRequestUser(req);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }
  if (!businessId) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'businessId required' }, { status: 400 }),
    };
  }
  const allowed = opts.ownerOnly
    ? await isBusinessOwner(user.id, businessId)
    : await hasBusinessAccess(user.id, businessId);
  if (!allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'You do not have access to this business' },
        { status: 403 }
      ),
    };
  }
  const entitlement = await requireEntitlement({
    feature: 'moniepoint_pos',
    requiredPlan: 'standard', // Growth
    businessId,
  });
  if (!entitlement.ok) {
    return {
      ok: false,
      response: NextResponse.json(entitlement.body, { status: entitlement.status }),
    };
  }
  return { ok: true, userId: user.id, businessId };
}

export function webhookUrl(): string {
  const base = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'https://busmo.io'
  ).replace(/\/$/, '');
  return `${base}/api/webhooks/moniepoint`;
}
