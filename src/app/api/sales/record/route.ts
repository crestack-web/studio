import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isOwnerRole(role: unknown): boolean {
  const r = String(role || '').toLowerCase().trim();
  return r === 'owner' || r === 'admin' || r === 'business owner';
}

function isStaffRole(role: unknown): boolean {
  const r = String(role || '').toLowerCase().trim();
  return [
    'staff',
    'cashier',
    'manager',
    'store manager',
    'seller',
    'sales attendant',
    'attendant',
    'clerk',
    'supervisor',
    'assistant',
  ].includes(r);
}

/**
 * POST /api/sales/record
 * Shared owner + staff sale write (service role).
 * Used by online staff sales and offline queue sync for everyone.
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    }

    const user = userData.user;
    const meta = user.user_metadata || {};
    const body = await req.json().catch(() => ({}));

    const businessId = String(
      body.businessId || meta.businessId || meta.business_id || ''
    ).trim();
    const products = Array.isArray(body.products) ? body.products : [];
    const isReturn =
      body.isReturn === true ||
      body.saleType === 'return' ||
      String(body.type || '').toLowerCase() === 'return';

    if (!businessId) {
      return NextResponse.json({ error: 'businessId required' }, { status: 400 });
    }
    if (!products.length) {
      return NextResponse.json({ error: 'Cart is empty' }, { status: 400 });
    }

    // ── Authorization: owner of business OR staff of business ──────────
    let allowed = false;

    // NOTE: user_metadata is editable by the user themselves, so a
    // metadata businessId/role is never sufficient authorization on its
    // own — it must be corroborated by businesses/users/staff rows below.

    // Owner via businesses.owner_id
    if (!allowed) {
      const { data: business } = await supabase
        .from('businesses')
        .select('id, owner_id, ownerId, user_id')
        .eq('id', businessId)
        .maybeSingle();
      const ownerId =
        business?.owner_id || business?.ownerId || business?.user_id || null;
      if (ownerId && String(ownerId) === user.id) allowed = true;
    }

    // Users table
    if (!allowed) {
      const { data: userRow } = await supabase
        .from('users')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      if (userRow) {
        const ub = (userRow as any).business_id || (userRow as any).businessId;
        if (ub && String(ub) === businessId) allowed = true;
        if (isOwnerRole((userRow as any).role) && ub && String(ub) === businessId) {
          allowed = true;
        }
      }
    }

    // Staff table
    if (!allowed) {
      const { data: staffRow } = await supabase
        .from('staff')
        .select('id, status, business_id')
        .eq('user_id', user.id)
        .eq('business_id', businessId)
        .maybeSingle();
      if (staffRow && String(staffRow.status || 'active').toLowerCase() !== 'removed') {
        allowed = true;
      }
    }


    if (!allowed) {
      return NextResponse.json(
        { error: 'You are not allowed to record sales for this business' },
        { status: 403 }
      );
    }

    const total = Number(body.total) || 0;
    const paymentMethod = String(body.paymentMethod || 'cash');
    const paymentMethods = body.paymentMethods || {};
    const note = body.note ? String(body.note).slice(0, 2000) : '';
    const offlineId = body.offlineId ? String(body.offlineId) : null;
    const idempotencyKey = body.idempotencyKey
      ? String(body.idempotencyKey)
      : offlineId;

    // Prevent duplicate sales from double-tap / retry (same offlineId / idempotency key)
    if (idempotencyKey) {
      const { data: existing } = await supabase
        .from('sales')
        .select('id')
        .eq('business_id', businessId)
        .contains('metadata', { offlineId: idempotencyKey })
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        return NextResponse.json({ ok: true, saleId: existing.id, duplicate: true });
      }
    }

    const displayName =
      body.staffName ||
      meta.full_name ||
      meta.name ||
      user.email?.split('@')[0] ||
      'User';
    const role =
      body.staffRole ||
      meta.role ||
      (meta.staffId || meta.staff_id ? 'Staff' : 'Owner');
    const actorId = body.staffId || user.id;

    const normalizedProducts = products.map((p: any) => ({
      productId: String(p.productId || p.id || ''),
      name: String(p.name || 'Product'),
      price: Number(p.price) || 0,
      costPrice: Number(p.costPrice || p.cost || 0) || 0,
      quantity: Number(p.quantity || p.qty || 1) || 1,
    }));

    const profit = normalizedProducts.reduce(
      (acc: number, p: any) => acc + (p.price - p.costPrice) * p.quantity,
      0
    );
    const totalCost = normalizedProducts.reduce(
      (acc: number, p: any) => acc + p.costPrice * p.quantity,
      0
    );

    const saleId = crypto.randomUUID();
    const now = new Date().toISOString();
    // Offline-synced sales keep the time they were actually rung up
    // (only past times within 30 days are accepted).
    let soldAt = now;
    if (offlineId && body.soldAt) {
      const ts = new Date(String(body.soldAt)).getTime();
      const nowMs = Date.now();
      if (Number.isFinite(ts) && ts <= nowMs + 60_000 && nowMs - ts < 30 * 86_400_000) {
        soldAt = new Date(ts).toISOString();
      }
    }

    const paymentBreakdown = Array.isArray(body.paymentBreakdown)
      ? body.paymentBreakdown
      : Object.keys(paymentMethods).length
        ? Object.entries(paymentMethods).map(([method, amount]) => ({
            method,
            amount: Number(amount) || 0,
            received: true,
          }))
        : [{ method: paymentMethod, amount: total, received: true }];

    const signedTotal = isReturn ? -Math.abs(total) : total;
    const signedProfit = isReturn ? -Math.abs(profit) : profit;
    const signedCost = isReturn ? -Math.abs(totalCost) : totalCost;

    const metadata: Record<string, unknown> = {
      products: normalizedProducts,
      items: normalizedProducts,
      total: signedTotal,
      totalRevenue: signedTotal,
      totalCost: signedCost,
      profit: signedProfit,
      paymentMethods,
      paymentBreakdown,
      notes: note,
      soldBy: actorId,
      soldByName: displayName,
      recordedBy: {
        uid: user.id,
        email: user.email,
        displayName,
        role,
        staffId: body.staffId || meta.staffId || null,
      },
      source: offlineId ? 'offline_sync' : body.source || 'app',
      offlineId,
      isReturn: !!isReturn,
      saleType: isReturn ? 'return' : 'sale',
      refundMethod: isReturn ? paymentMethod : undefined,
    };

    const fullRow: Record<string, unknown> = {
      id: saleId,
      business_id: businessId,
      items: normalizedProducts,
      total_amount: signedTotal,
      total_revenue: signedTotal,
      profit: signedProfit,
      payment_method: paymentMethod,
      status: isReturn ? 'returned' : 'completed',
      created_at: soldAt,
      metadata,
    };

    let insertErr = (await supabase.from('sales').insert(fullRow)).error;
    if (insertErr) {
      console.warn('[sales/record] full insert failed, trying minimal', insertErr.message);
      const minimal = {
        id: saleId,
        business_id: businessId,
        items: normalizedProducts,
        total_amount: signedTotal,
        payment_method: paymentMethod,
        status: isReturn ? 'returned' : 'completed',
        created_at: soldAt,
        metadata,
      };
      insertErr = (await supabase.from('sales').insert(minimal)).error;
    }

    if (insertErr) {
      console.error('[sales/record] insert error', insertErr);
      return NextResponse.json(
        {
          error: insertErr.message || insertErr.details || 'Failed to save sale',
          code: insertErr.code,
          hint: insertErr.hint,
        },
        { status: 500 }
      );
    }

    // Warehouse-release mode deducts on release, not at sale time.
    const deferStock = String(body.inventoryDeductionMode || '') === 'warehouse';
    const stockErrors: string[] = [];
    for (const p of deferStock ? [] : normalizedProducts) {
      if (!p.productId) continue;
      try {
        const { data: prod, error: prodErr } = await supabase
          .from('products')
          .select('id, stock_level')
          .eq('id', p.productId)
          .eq('business_id', businessId)
          .maybeSingle();

        if (prodErr || !prod) {
          stockErrors.push(`${p.name}: ${prodErr?.message || 'not found'}`);
          continue;
        }

        const current = Number((prod as any).stock_level) || 0;
        // Returns restock; normal sales deduct
        const next = isReturn
          ? current + p.quantity
          : Math.max(0, current - p.quantity);
        const { error: upErr } = await supabase
          .from('products')
          .update({ stock_level: next, updated_at: now })
          .eq('id', p.productId)
          .eq('business_id', businessId);

        if (upErr) stockErrors.push(`${p.name}: ${upErr.message}`);
      } catch (e: any) {
        stockErrors.push(`${p.name}: ${e?.message || 'stock update failed'}`);
      }
    }

    console.log('[sales/record] ok', saleId, 'biz', businessId, 'user', user.id);

    return NextResponse.json({
      ok: true,
      saleId,
      isReturn: !!isReturn,
      stockErrors: stockErrors.length ? stockErrors : undefined,
    });
  } catch (err: any) {
    console.error('[sales/record]', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to record sale' },
      { status: 500 }
    );
  }
}
