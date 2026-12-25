'use client';

/**
 * Busmo One — Terminal Mode
 * Fast barcode checkout for staff on Android POS / desktop wedge scanners.
 * Reuses /api/sales/record, fetchProducts, offlineManager, ReceiptGenerator path.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchProducts, type Product as DsProduct } from '../services/dataService';
import { fetchDoc } from '@/lib/supabase-client-data';
import { offlineManager } from '@/lib/offline/offline-manager';
import { getSupabase } from '@/lib/supabase';
import { createDefaultScanner, type BarcodeScanner } from '@/lib/terminal/barcode-scanner';
import {
  createDefaultPrinter,
  type ReceiptData as PrintReceipt,
} from '@/lib/terminal/receipt-printer';
import { isDemoMode } from '@/lib/terminal/terminal-session';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import { ProductCard } from '../components/ProductCard';

type TerminalProduct = DsProduct & { barcode?: string; sku?: string };

type CartLine = {
  productId: string;
  name: string;
  price: number;
  costPrice: number;
  quantity: number;
  barcode?: string;
};

type PayMethod = 'cash' | 'transfer' | 'pos';

interface TerminalModePageProps {
  businessId: string;
  staffId: string;
  staffName?: string;
  staffRole?: string;
  businessName?: string;
  branchName?: string;
  currency?: string;
  onExit?: () => void;
  canCreateProducts?: boolean;
}

function money(n: number, cur: string, lang?: string) {
  return `${cur}${Number(n || 0).toLocaleString(lang, { maximumFractionDigits: 2 })}`;
}

export function TerminalModePage({
  businessId,
  staffId,
  staffName = 'Cashier',
  staffRole = 'Staff',
  businessName: businessNameProp,
  branchName,
  currency: currencyProp = '₦',
  onExit,
  canCreateProducts = false,
}: TerminalModePageProps) {
  const { t, lang } = usePublicLang();
  const [products, setProducts] = useState<TerminalProduct[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [payLines, setPayLines] = useState<{ method: PayMethod; amount: number }[]>([
    { method: 'cash', amount: 0 },
  ]);
  const [posConfirmed, setPosConfirmed] = useState(false);
  const [businessName, setBusinessName] = useState(businessNameProp || 'Business');
  const [currency, setCurrency] = useState(currencyProp);
  const [lastReceipt, setLastReceipt] = useState<PrintReceipt | null>(null);
  const [showBrowse, setShowBrowse] = useState(true);
  const scanInputRef = useRef<HTMLInputElement>(null);
  const scannerRef = useRef<BarcodeScanner | null>(null);
  const submittingRef = useRef(false);
  const clientSaleIdRef = useRef<string | null>(null);

  const total = useMemo(
    () => cart.reduce((s, l) => s + l.price * l.quantity, 0),
    [cart]
  );

  // Keep single-method amount in sync with cart total
  useEffect(() => {
    setPayLines((prev) => {
      if (prev.length !== 1) return prev;
      if (Math.abs((prev[0].amount || 0) - total) < 0.001) return prev;
      return [{ ...prev[0], amount: total }];
    });
  }, [total]);

  const payTotal = useMemo(
    () => payLines.reduce((s, p) => s + (Number(p.amount) || 0), 0),
    [payLines]
  );

  const methodLabel = (method: PayMethod): string =>
    method === 'pos'
      ? t('External POS')
      : method === 'transfer'
        ? t('Transfer')
        : t('Cash');

  const togglePayMethod = (id: PayMethod) => {
    setPayLines((prev) => {
      const exists = prev.some((p) => p.method === id);
      if (exists) {
        const next = prev.filter((p) => p.method !== id);
        if (!next.length) return [{ method: 'cash', amount: total }];
        if (next.length === 1) return [{ ...next[0], amount: total }];
        return next;
      }
      // Add method for split
      if (prev.length === 0) return [{ method: id, amount: total }];
      const paid = prev.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const remaining = Math.max(0, Math.round((total - paid) * 100) / 100);
      return [...prev, { method: id, amount: remaining }];
    });
    if (id === 'pos') setPosConfirmed(false);
  };

  const setPayAmount = (method: PayMethod, amount: number) => {
    setPayLines((prev) =>
      prev.map((p) => (p.method === method ? { ...p, amount: Math.max(0, amount) } : p))
    );
  };


  // Load catalogue
  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!businessId) return;
      setLoading(true);
      try {
        setOnline(offlineManager.isOnline());
        let list: TerminalProduct[] = [];
        if (!offlineManager.isOnline()) {
          list = (await offlineManager.getCachedProducts(businessId)) as TerminalProduct[];
        } else {
          list = (await fetchProducts(undefined, businessId)) as TerminalProduct[];
          void offlineManager.cacheProducts(businessId, list as any);
        }
        
        if (!cancelled && isDemoMode() && list.length === 0) {
          list = [
            { id: 'demo-1', name: 'Bottled Water 75cl', price: 200, costPrice: 80, stock: 48, barcode: '6151000000001', sku: 'WAT-75' },
            { id: 'demo-2', name: 'Indomie Chicken', price: 250, costPrice: 150, stock: 120, barcode: '6151000000002', sku: 'NDL-CH' },
            { id: 'demo-3', name: 'Peak Milk 160g', price: 450, costPrice: 320, stock: 36, barcode: '6151000000003', sku: 'MLK-PK' },
            { id: 'demo-4', name: 'Bread Loaf', price: 800, costPrice: 500, stock: 20, barcode: '6151000000004', sku: 'BRD-1' },
          ] as TerminalProduct[];
        }

        if (!cancelled) setProducts(list);

        const biz = await fetchDoc<Record<string, any>>('businesses', businessId);
        if (biz && !cancelled) {
          setBusinessName(biz.businessName || biz.name || businessNameProp || 'Business');
          if (biz.currency) setCurrency(String(biz.currency));
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || t('Failed to load products'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    const unsub = offlineManager.subscribe((s: 'online' | 'offline') => setOnline(s === 'online'));
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [businessId, businessNameProp]);

  const findByBarcode = useCallback(
    (code: string): TerminalProduct | undefined => {
      const c = code.trim().toLowerCase();
      return products.find((p) => {
        const b = String((p as any).barcode || '').trim().toLowerCase();
        const sku = String((p as any).sku || '').trim().toLowerCase();
        return (b && b === c) || (sku && sku === c);
      });
    },
    [products]
  );

  const availableStock = (p: TerminalProduct): number => {
    const n = Number((p as any).stock ?? 0);
    return Number.isFinite(n) ? n : 0;
  };

  const addProduct = useCallback((p: TerminalProduct, qty = 1) => {
    const stock = availableStock(p);
    if (stock <= 0) {
      setError(t('{name} is out of stock', { name: p.name }));
      setUnknownBarcode(null);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.productId === p.id);
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + qty;
        if (nextQty > stock) {
          setError(
            t('Only {stock} in stock for {name}', {
              stock: new Intl.NumberFormat(lang).format(stock),
              name: p.name,
            })
          );
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: nextQty };
        return next;
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          price: Number(p.price) || 0,
          costPrice: Number(p.costPrice) || 0,
          quantity: Math.min(qty, stock),
          barcode: (p as any).barcode,
        },
      ];
    });
    setFlash(p.name);
    setTimeout(() => setFlash(null), 900);
    setUnknownBarcode(null);
    setError(null);
  }, [t, lang]);

  const onBarcode = useCallback(
    (code: string) => {
      const product = findByBarcode(code);
      if (product) {
        addProduct(product, 1);
        return;
      }
      setUnknownBarcode(code);
      setError(null);
    },
    [findByBarcode, addProduct]
  );

  // Scanner lifecycle
  useEffect(() => {
    const scanner = createDefaultScanner();
    scannerRef.current = scanner;
    void scanner.start();
    const off = scanner.onScan(onBarcode);
    return () => {
      off();
      void scanner.stop();
    };
  }, [onBarcode]);

  // Keep focus on scan field for wedge scanners
  useEffect(() => {
    const t = setInterval(() => {
      const el = scanInputRef.current;
      if (!el) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') &&
        active.getAttribute('data-barcode-input') !== 'true' &&
        active !== el
      ) {
        return;
      }
      if (document.visibilityState === 'visible') el.focus({ preventScroll: true });
    }, 1200);
    return () => clearInterval(t);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 40);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          String((p as any).barcode || '').toLowerCase().includes(q) ||
          String((p as any).sku || '').toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [products, search]);

  const setQty = (productId: string, quantity: number) => {
    setCart((prev) =>
      prev
        .map((l) =>
          l.productId === productId ? { ...l, quantity: Math.max(0, quantity) } : l
        )
        .filter((l) => l.quantity > 0)
    );
  };

  const removeLine = (productId: string) => {
    setCart((prev) => prev.filter((l) => l.productId !== productId));
  };

  const completeSale = async () => {
    if (!businessId || cart.length === 0 || submittingRef.current) return;
    const methods = payLines.length ? payLines : [{ method: 'cash' as PayMethod, amount: total }];
    if (methods.some((m) => m.method === 'pos') && !posConfirmed) {
      setError(t('Confirm that payment was received on the external POS terminal.'));
      return;
    }
    const paidSum = methods.reduce((s, m) => s + (Number(m.amount) || 0), 0);
    if (Math.abs(paidSum - total) > 0.05) {
      setError(
        t('Split payments must add up to total. Paid {paid}, need {total}.', {
          paid: money(paidSum, currency, lang),
          total: money(total, currency, lang),
        })
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);

    const clientSaleId =
      clientSaleIdRef.current ||
      (typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `term-${Date.now()}`);
    clientSaleIdRef.current = clientSaleId;

    const saleProducts = cart.map((l) => ({
      productId: l.productId,
      name: l.name,
      price: l.price,
      costPrice: l.costPrice,
      quantity: l.quantity,
    }));

    const paymentLabel =
      methods.length > 1
        ? methods
            .map((m) => `${methodLabel(m.method)} ${money(m.amount, currency, lang)}`)
            .join(' + ')
        : methodLabel(methods[0].method);

    const paymentMethodsMap = methods.reduce(
      (acc, m) => {
        acc[m.method] = (acc[m.method] || 0) + (Number(m.amount) || 0);
        return acc;
      },
      {} as Record<string, number>
    );
    const paymentBreakdown = methods.map((m) => ({
      method: m.method,
      amount: Number(m.amount) || 0,
      received: true,
      manuallyConfirmed: m.method === 'pos',
    }));
    const saleNote = methods.some((m) => m.method === 'pos')
      ? 'External POS — manually confirmed by cashier'
      : methods.length > 1
        ? 'Split payment'
        : '';

    // Queue on this device and finish the sale locally; it syncs on its own later.
    const saveOffline = async () => {
      const totalCost = saleProducts.reduce((s, p) => s + (p.costPrice || 0) * p.quantity, 0);
      await offlineManager.queueSale({
        id: clientSaleId,
        businessId,
        userId: staffId || '',
        items: saleProducts.map((p) => ({
          productId: p.productId,
          name: p.name,
          quantity: p.quantity,
          price: p.price,
          costPrice: p.costPrice || 0,
        })),
        paymentType: methods.length > 1 ? 'split' : methods[0].method,
        paymentMethods: paymentMethodsMap,
        paymentBreakdown,
        totalRevenue: total,
        totalCost,
        totalProfit: total - totalCost,
        recordedBy: {
          uid: staffId || '',
          email: '',
          displayName: staffName || 'Staff',
          role: staffRole || 'Staff',
          staffId: staffId || null,
        },
        source: 'busmo_one_terminal',
        note: saleNote,
      });
        const receipt: PrintReceipt = {
          businessName,
          receiptNumber: clientSaleId.slice(0, 8).toUpperCase(),
          date: new Date().toLocaleString(lang),
          cashier: staffName,
          branchName,
          items: cart.map((l) => ({
            name: l.name,
            quantity: l.quantity,
            price: l.price,
            total: l.price * l.quantity,
          })),
          subtotal: total,
          total,
          paymentMethod:
            (payLines.length > 1 ? t('Split') : methodLabel(payLines[0]?.method || 'cash')) +
            ' · ' +
            t('offline queue'),
          currency,
        };
        setLastReceipt(receipt);
        setCart([]);
        setPayLines([{ method: 'cash', amount: 0 }]);
        setPosConfirmed(false);
        clientSaleIdRef.current = null;
        try {
          await createDefaultPrinter().printReceipt(receipt);
        } catch {
          /* mock may fail silently */
        }
    };

    try {
      if (!offlineManager.isOnline()) {
        await saveOffline();
        return;
      }

      if (isDemoMode()) {
        const receipt: PrintReceipt = {
          businessName: t('{business} (Demo)', { business: businessName }),
          receiptNumber: 'DEMO',
          date: new Date().toLocaleString(lang),
          cashier: staffName,
          branchName,
          items: cart.map((l) => ({
            name: l.name,
            quantity: l.quantity,
            price: l.price,
            total: l.price * l.quantity,
          })),
          subtotal: total,
          total,
          paymentMethod:
            (payLines.length > 1 ? t('Split') : methodLabel(payLines[0]?.method || 'cash')) +
            ' · ' +
            t('demo'),
          currency,
        };
        setLastReceipt(receipt);
        setCart([]);
        setPosConfirmed(false);
        clientSaleIdRef.current = null;
        return;
      }

      const supabase = getSupabase();
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error(t('Not signed in'));

      let res: Response;
      try {
        res = await fetch('/api/sales/record', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          businessId,
          products: saleProducts,
          total,
          paymentMethod: methods.length > 1 ? 'split' : methods[0].method,
          paymentMethods: paymentMethodsMap,
          paymentBreakdown,
          staffId,
          staffName,
          staffRole,
          offlineId: clientSaleId,
          source: 'busmo_one_terminal',
          note: saleNote,
        }),
      });
      } catch {
        // Network dropped mid-request (weak signal): don't lose the sale.
        // Same clientSaleId is the idempotency key, so a sale that did reach
        // the server is not recorded twice when the queue syncs.
        await saveOffline();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || t('Sale failed'));
      }

      const receipt: PrintReceipt = {
        businessName,
        receiptNumber: String(json.saleId || clientSaleId).slice(0, 8).toUpperCase(),
        date: new Date().toLocaleString(lang),
        cashier: staffName,
        branchName,
        items: cart.map((l) => ({
          name: l.name,
          quantity: l.quantity,
          price: l.price,
          total: l.price * l.quantity,
        })),
        subtotal: total,
        total,
        paymentMethod: paymentLabel,
        currency,
      };
      setLastReceipt(receipt);
      setCart([]);
      setPayLines([{ method: 'cash', amount: 0 }]);
      setPosConfirmed(false);
      clientSaleIdRef.current = null;
      try {
        await createDefaultPrinter().printReceipt(receipt);
      } catch {
        /* optional */
      }
    } catch (e: any) {
      setError(e?.message || t('Could not complete sale'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="terminal-sale-shell"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        maxHeight: '100%',
        minHeight: 0,
        overflow: 'hidden',
        background: 'var(--s-bg, #F7F6F3)',
        color: 'var(--s-text, #191919)',
        fontFamily: 'inherit',
      }}
    >
      <div
        className="terminal-sale-tools"
        style={{
          flexShrink: 0,
          background: 'var(--s-surface, #FFFFFF)',
          borderBottom: '1px solid var(--s-border, #E7E5E0)',
          zIndex: 5,
        }}
      >
      {/* Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '12px 16px',
          flexWrap: 'wrap',
        }}
      >
        <MoAvatar state="idle" size={44} loop />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 800, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{businessName}</div>
          <div style={{ fontSize: 12, opacity: 0.7 }}>
            {branchName ? `${branchName} · ` : ''}
            {staffName}
             · <span style={{ color: online ? 'var(--sc-green, #0A6B36)' : 'var(--sc-amber, #9A5B00)' }}>
              {online ? t('Online') : t('Offline')}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#fff',
              background: 'var(--sc-green-bg, #0A6B36)',
              padding: '6px 12px',
              borderRadius: 999,
            }}
          >
            Busmo One
          </span>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              style={{
                background: 'var(--s-border, #E7E5E0)',
                color: 'var(--s-text, #191919)',
                border: 'none',
                borderRadius: 8,
                padding: '6px 10px',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {t('Exit')}
            </button>
          )}
        </div>
      </header>

      {/* Scan input */}
      <div style={{ padding: '4px 16px 10px', background: 'var(--s-surface, #FFFFFF)' }}>
        <input
          ref={scanInputRef}
          data-barcode-input="true"
          autoFocus
          placeholder={t('Scan barcode or type + Enter')}
          aria-label={t('Scan barcode or type + Enter')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const v = (e.target as HTMLInputElement).value.trim();
              if (v) {
                onBarcode(v);
                (e.target as HTMLInputElement).value = '';
              }
            }
          }}
          style={{
            width: '100%',
            height: 48,
            border: '2px solid var(--s-brand, #0A6B36)',
            borderRadius: 999,
            background: 'var(--s-bg, #F7F6F3)',
            color: 'var(--s-text, #191919)',
            padding: '0 14px',
            fontSize: 16,
            outline: 'none',
          }}
        />
        {flash && (
          <div style={{ marginTop: 6, color: 'var(--s-brand, #0A6B36)', fontSize: 13, fontWeight: 600 }}>
            + {flash}
          </div>
        )}
      </div>

      {/* Unknown barcode */}
      {unknownBarcode && (
        <div
          style={{
            margin: '8px 12px',
            padding: 12,
            borderRadius: 12,
            background: 'color-mix(in srgb, var(--s-warn, #F4B544) 14%, var(--s-surface, #FFFFFF))',
            border: '1px solid var(--s-warn, #F4B544)',
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 6 }}>{t('Product not found')}</div>
          <div style={{ fontSize: 13, opacity: 0.9, marginBottom: 10 }}>
            {t('Barcode {code} is not in this business catalogue.', {
              code: unknownBarcode,
            })}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                setSearch(unknownBarcode);
                setShowBrowse(true);
                setUnknownBarcode(null);
              }}
              style={btnSecondary}
            >
              {t('Search products')}
            </button>
            {canCreateProducts ? (
              <button
                type="button"
                onClick={() =>
                  setError(
                    t('Add products from the owner dashboard (Inventory), then rescan.')
                  )
                }
                style={btnSecondary}
              >
                {t('Add product')}
              </button>
            ) : null}
            <button type="button" onClick={() => setUnknownBarcode(null)} style={btnGhost}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Search / browse toggle */}
      <div style={{ padding: '0 16px 12px', display: 'flex', gap: 10 }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Search name / SKU')}
          style={{
            flex: 1,
            minWidth: 0,
            height: 48,
            borderRadius: 10,
            border: '1px solid var(--s-border, #E7E5E0)',
            background: 'var(--s-surface, #FFFFFF)',
            color: 'var(--s-text, #191919)',
            padding: '0 12px',
            fontSize: 14,
          }}
        />
        <button
          type="button"
          onClick={() => setShowBrowse((v) => !v)}
          style={{ ...btnSecondary, height: 48, flexShrink: 0, whiteSpace: 'nowrap' }}
          aria-pressed={showBrowse}
        >
          {showBrowse ? t('Hide list') : t('Show list')}
        </button>
      </div>
      </div>

      <div
        className="terminal-sale-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          overscrollBehavior: 'contain',
        }}
      >

      {/* Owner catalogue — visible by default (no Browse required) */}
      {showBrowse && (
        <div style={{ padding: '12px 16px 16px' }}>
          {loading ? (
            <div style={{ opacity: 0.6 }}>{t('Loading products…')}</div>
          ) : (
            <div className="prod-g">
              {filtered.map((p) => (
                <ProductCard
                  key={p.id}
                  name={p.name}
                  priceLabel={money(p.price, currency, lang)}
                  stock={availableStock(p)}
                  imageUrl={p.imageUrl}
                  emoji={p.emoji}
                  category={p.category}
                  sku={p.sku}
                  selectedQty={cart.find((l) => l.productId === p.id)?.quantity || 0}
                  disabled={availableStock(p) <= 0}
                  onClick={() => addProduct(p, 1)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Cart */}
      <div style={{ padding: '8px 16px 16px' }}>
        {cart.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              opacity: 0.5,
              padding: 40,
              fontSize: 14,
            }}
          >
            {t(
              'Tap a product below or scan a barcode — checkout appears when the cart has items'
            )}
          </div>
        ) : (
          cart.map((l) => (
            <div
              key={l.productId}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 0',
                borderBottom: '1px solid var(--s-border, #E7E5E0)',
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{l.name}</div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>
                  {t('{price} each', { price: money(l.price, currency, lang) })}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  style={qtyBtn}
                  aria-label={t('Decrease quantity')}
                  onClick={() => setQty(l.productId, l.quantity - 1)}
                >
                  −
                </button>
                <span style={{ minWidth: 28, textAlign: 'center', fontWeight: 700 }}>
                  {new Intl.NumberFormat(lang).format(l.quantity)}
                </span>
                <button
                  type="button"
                  style={qtyBtn}
                  aria-label={t('Increase quantity')}
                  onClick={() => setQty(l.productId, l.quantity + 1)}
                >
                  +
                </button>
              </div>
              <div style={{ minWidth: 72, textAlign: 'right', fontWeight: 600, fontSize: 14 }}>
                {money(l.price * l.quantity, currency, lang)}
              </div>
              <button
                type="button"
                onClick={() => removeLine(l.productId)}
                style={removeBtn}
                aria-label={t('Remove')}
                title={t('Remove')}
              >
                ✕
              </button>
            </div>
          ))
        )}
      </div>

      {error && (
        <div style={{ margin: '0 16px 10px', color: 'var(--s-danger, #EF6464)', fontSize: 13 }}>{error}</div>
      )}

      </div>{/* end terminal-sale-scroll */}

      {/* Payment only when cart has items */}
      {cart.length > 0 && (
      <footer
        style={{
          flexShrink: 0,
          marginTop: 'auto',
          maxHeight: '62%',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--s-surface, #FFFFFF)',
          borderTop: '1px solid var(--s-border, #E7E5E0)',
          boxShadow: '0 -6px 18px rgba(0,0,0,0.12)',
        }}
      >
        <div
          style={{
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            padding: '14px 16px 4px',
          }}
        >
        <div style={{ marginBottom: 8, fontSize: 12, opacity: 0.75, lineHeight: 1.4 }}>
          {t('Tap methods to split · amounts must equal total')}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))',
            gap: 8,
            marginBottom: 12,
          }}
        >
          {(
            [
              ['cash', 'Cash'],
              ['transfer', 'Transfer'],
              ['pos', 'External POS'],
            ] as const
          ).map(([id, label]) => {
            const active = payLines.some((p) => p.method === id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => togglePayMethod(id)}
                aria-pressed={active}
                style={{
                  minHeight: 48,
                  padding: '6px 10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  borderRadius: 12,
                  border: active
                    ? '2px solid var(--s-brand, #0A6B36)'
                    : '1px solid var(--s-border, #E7E5E0)',
                  background: active
                    ? 'var(--s-brand-soft, #E3F4E9)'
                    : 'var(--s-elevated, #FFFFFF)',
                  color: 'var(--s-text, #191919)',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {active && <span aria-hidden style={{ fontSize: 14 }}>✓</span>}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t(label)}
                </span>
              </button>
            );
          })}
        </div>

        {payLines.length > 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
            {payLines.map((line) => (
              <div
                key={line.method}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 600, width: 96, flexShrink: 0 }}>
                  {methodLabel(line.method)}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={line.amount || ''}
                  onChange={(e) => setPayAmount(line.method, parseFloat(e.target.value) || 0)}
                  aria-label={methodLabel(line.method)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 44,
                    borderRadius: 10,
                    border: '1px solid var(--s-border, #E7E5E0)',
                    background: 'var(--s-bg, #F7F6F3)',
                    color: 'var(--s-text, #191919)',
                    padding: '0 10px',
                    fontSize: 15,
                    fontWeight: 600,
                  }}
                />
                <button
                  type="button"
                  onClick={() => togglePayMethod(line.method)}
                  style={removeBtn}
                  aria-label={t('Remove')}
                  title={t('Remove')}
                >
                  ✕
                </button>
              </div>
            ))}
            <div
              style={{
                fontSize: 12,
                color: Math.abs(payTotal - total) > 0.05 ? 'var(--s-warn, #9A5B00)' : 'var(--s-brand, #0A6B36)',
              }}
            >
              {t('Paid {amount}', { amount: money(payTotal, currency, lang) })}
              {Math.abs(payTotal - total) > 0.05
                ? ` · ${t('need {amount}', { amount: money(total, currency, lang) })}`
                : ` · ${t('balanced')}`}
            </div>
          </div>
        )}

        {payLines.some((p) => p.method === 'pos') && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 10,
              fontSize: 13,
            }}
          >
            <input
              type="checkbox"
              checked={posConfirmed}
              onChange={(e) => setPosConfirmed(e.target.checked)}
              style={{ width: 18, height: 18 }}
            />
            {t('Payment received on external POS (manual confirmation)')}
          </label>
        )}

        </div>{/* end payment scroll */}

        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '10px 16px 14px',
            borderTop: '1px solid var(--s-border, #E7E5E0)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, opacity: 0.6 }}>{t('Total')}</div>
            <div style={{ fontSize: 24, fontWeight: 800 }}>{money(total, currency, lang)}</div>
          </div>
          <button
            type="button"
            disabled={cart.length === 0 || submitting}
            onClick={() => void completeSale()}
            style={{
              height: 52,
              minWidth: 140,
              flexShrink: 0,
              borderRadius: 14,
              border: 'none',
              background: cart.length === 0 || submitting ? 'var(--s-border, #E7E5E0)' : 'var(--sc-green-bg, #0A6B36)',
              color: cart.length === 0 || submitting ? 'var(--s-text, #191919)' : '#fff',
              fontWeight: 700,
              fontSize: 16,
              cursor: cart.length === 0 || submitting ? 'not-allowed' : 'pointer',
              padding: '0 20px',
            }}
          >
            {submitting ? t('Saving…') : t('CHARGE')}
          </button>
        </div>

        {lastReceipt && (
          <div style={{ padding: '0 16px 12px', fontSize: 12, opacity: 0.75 }}>
            {t('Last sale {number} · {method}', {
              number: lastReceipt.receiptNumber,
              method: lastReceipt.paymentMethod,
            })}
            <button
              type="button"
              onClick={() => void createDefaultPrinter().printReceipt(lastReceipt)}
              style={{ ...btnGhost, marginLeft: 8 }}
            >
              {t('Reprint')}
            </button>
          </div>
        )}
      </footer>
      )}
    </div>
  );
}

const btnSecondary: React.CSSProperties = {
  background: 'var(--surf2, #F1EFE9)',
  color: 'var(--s-text, #191919)',
  border: '1px solid var(--s-border, #E7E5E0)',
  borderRadius: 999,
  minHeight: 48,
  padding: '8px 18px',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

const btnGhost: React.CSSProperties = {
  background: 'transparent',
  color: 'var(--s-text-2, #5F5E5A)',
  border: '1px solid var(--s-border, #E7E5E0)',
  borderRadius: 999,
  minHeight: 48,
  padding: '8px 18px',
  fontSize: 13,
  cursor: 'pointer',
};

const removeBtn: React.CSSProperties = {
  width: 44,
  height: 44,
  flexShrink: 0,
  borderRadius: 999,
  border: '1px solid rgba(239, 100, 100, 0.45)',
  background: 'rgba(239, 100, 100, 0.12)',
  color: 'var(--s-danger, #EF6464)',
  fontSize: 16,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const qtyBtn: React.CSSProperties = {
  width: 42,
  height: 42,
  borderRadius: 999,
  border: '1px solid var(--s-border, #E7E5E0)',
  background: 'var(--s-elevated, #FFFFFF)',
  color: 'var(--s-text, #191919)',
  fontSize: 18,
  fontWeight: 700,
  cursor: 'pointer',
};

export default TerminalModePage;
