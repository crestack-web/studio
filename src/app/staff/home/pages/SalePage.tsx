'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { fetchProducts } from '../services/dataService';
import { fetchDoc } from '@/lib/supabase-client-data';
import { formatCurrency } from '@/lib/currency';
import { ReceiptGenerator } from '../../../owner/dashboard/ReceiptGenerator';
import { offlineManager } from '@/lib/offline/offline-manager';
import { getSupabase } from '@/lib/supabase';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import { CounterLoading, CounterEmpty } from '../components/SmartCounter';

interface SalePageProps {
  onComplete?: (saleData?: any) => void;
  /** Owner business this staff belongs to — required for correct scoping */
  businessId: string;
  staffId: string;
  staffName?: string;
  staffRole?: string;
  currency?: string;
}

interface CartItem {
  productId: string;
  quantity: number;
}

interface PaymentMethod {
  method: 'cash' | 'transfer' | 'credit' | 'pos';
  amount: number;
  received?: boolean;
}

interface ReceiptData {
  businessName: string;
  businessAddress?: string;
  businessPhone?: string;
  saleNumber: string;
  date: string;
  items: {
    name: string;
    quantity: number;
    price: number;
    total: number;
  }[];
  subtotal: number;
  amountPaid: number;
  outstandingBalance: number;
  paymentMethod: string;
  logoUrl?: string;
  theme?: any;
  currency?: string;
  soldBy?: string;
}

export function SalePage({
  onComplete,
  businessId,
  staffId,
  staffName = 'Staff',
  staffRole = 'Staff',
  currency: currencyProp = '₦',
}: SalePageProps) {
  const { t, lang } = usePublicLang();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([
    { method: 'cash', amount: 0, received: true },
  ]);
  const [searchQuery, setSearchQuery] = useState('');
  const [lastSale, setLastSale] = useState<ReceiptData | null>(null);
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [loading, setLoading] = useState(true);
  const [businessCurrency, setBusinessCurrency] = useState(currencyProp);
  const [receiptTheme, setReceiptTheme] = useState<any>(null);
  const [businessLogo, setBusinessLogo] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessCategory, setBusinessCategory] = useState('');
  const [receiptType, setReceiptType] = useState<'supermarket' | 'invoice'>('supermarket');
  const [submitting, setSubmitting] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);

  useEffect(() => {
    if (currencyProp) setBusinessCurrency(currencyProp);
  }, [currencyProp]);

  // When exactly one payment method is selected, auto-fill amount to cart total
  useEffect(() => {
    const total = cart.reduce((sum, item) => {
      const product = products.find((p: any) => p.id === item.productId);
      return sum + (product?.price || 0) * item.quantity;
    }, 0);
    setPaymentMethods((prev) => {
      if (prev.length !== 1) return prev;
      if (Math.abs((prev[0].amount || 0) - total) < 0.001) return prev;
      return [{ ...prev[0], amount: total }];
    });
  }, [cart, products]);

  useEffect(() => {
    if (!businessId) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadData() {
      try {
        if (!offlineManager.isOnline()) {
          const cached = await offlineManager.getCachedProducts(businessId);
          if (!cancelled && cached.length) setProducts(cached as any);
          return;
        }

        // Supabase catalog (same source as owner Record Sale)
        const fetchedProducts = await fetchProducts(undefined, businessId);
        if (cancelled) return;
        setProducts(fetchedProducts);
        if (businessId) void offlineManager.cacheProducts(businessId, fetchedProducts as any);

        const businessData = await fetchDoc<Record<string, any>>(
          'businesses',
          businessId
        );
        if (cancelled) return;

        if (businessData) {
          const currency =
            businessData.currency ||
            businessData.businessCurrency ||
            businessData.defaultCurrency ||
            currencyProp ||
            '₦';
          setBusinessCurrency(currency);
          const meta = (businessData as any).metadata || {};
          const theme =
            (businessData as any).receiptTheme ||
            (businessData as any).receipt_theme ||
            meta.receiptTheme ||
            meta.receipt_theme ||
            null;
          if (theme) setReceiptTheme(theme);
          if (businessData.logoUrl || businessData.logo_url) {
            setBusinessLogo(businessData.logoUrl || businessData.logo_url);
          }
          if (businessData.receiptType || businessData.receipt_type) {
            setReceiptType(businessData.receiptType || businessData.receipt_type);
          }
          setBusinessName(
            businessData.businessName ||
              businessData.business_name ||
              businessData.name ||
              ''
          );
          setBusinessAddress(businessData.address || '');
          setBusinessPhone(businessData.phone || '');
          setBusinessCategory(businessData.category || '');
        }
      } catch (error) {
        console.error('[SalePage] Error loading data:', error);
        try {
          const cached = await offlineManager.getCachedProducts(businessId);
          if (!cancelled && cached.length) setProducts(cached as any);
        } catch { /* ignore */ }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, [businessId, currencyProp]);

    const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return products;
    const q = searchQuery.toLowerCase().trim();
    return products.filter((p: any) => {
      const name = String(p.name || '').toLowerCase();
      const id = String(p.id || '').toLowerCase();
      const sku = String(p.sku || '').toLowerCase();
      const barcode = String(p.barcode || p.barCode || '').toLowerCase();
      return (
        name.includes(q) ||
        id.includes(q) ||
        sku.includes(q) ||
        barcode.includes(q) ||
        barcode === q ||
        sku === q
      );
    });
  }, [searchQuery, products]);

  const availableStock = (product: any): number => {
    const n = Number(product?.stock ?? product?.quantity_available ?? 0);
    if (!Number.isFinite(n)) return 0;
    return n;
  };

  const productIsOutOfStock = (product: any): boolean => availableStock(product) <= 0;

  const addToCart = (productId: string) => {
    const product = products.find((p: any) => p.id === productId);
    if (!product || productIsOutOfStock(product)) {
      setSaleError(t('This product is out of stock'));
      return;
    }
    const stock = availableStock(product);
    setCart((prev) => {
      const existing = prev.find((item) => item.productId === productId);
      if (existing) {
        if (existing.quantity >= stock) {
          setSaleError(
            t('Only {stock} in stock for {name}', {
              stock: new Intl.NumberFormat(lang).format(stock),
              name: product.name || t('this item'),
            })
          );
          return prev;
        }
        return prev.map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { productId, quantity: 1 }];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const updateQuantity = (productId: string, delta: number) => {
    const product = products.find((p: any) => p.id === productId);
    const stock = product ? availableStock(product) : 0;
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          let next = item.quantity + delta;
          if (delta > 0 && stock > 0) next = Math.min(next, stock);
          if (delta > 0 && stock <= 0) return item;
          return { ...item, quantity: Math.max(0, next) };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const getProduct = (productId: string) =>
    products.find((p: any) => p.id === productId);

  const getTotal = () =>
    cart.reduce((total, item) => {
      const product = getProduct(item.productId);
      return total + (product?.price || 0) * item.quantity;
    }, 0);

  const getItemCount = () => cart.reduce((sum, item) => sum + item.quantity, 0);

  const getTotalPaymentAmount = () =>
    paymentMethods.reduce((sum, pm) => sum + pm.amount, 0);

  const getCashAmount = () =>
    paymentMethods
      .filter((pm) => pm.method === 'cash')
      .reduce((sum, pm) => sum + pm.amount, 0);

  const getBankAmount = () =>
    paymentMethods
      .filter((pm) => pm.method === 'transfer' || pm.method === 'pos')
      .reduce((sum, pm) => sum + pm.amount, 0);

  const getCreditAmount = () =>
    paymentMethods
      .filter((pm) => pm.method === 'credit')
      .reduce((sum, pm) => sum + pm.amount, 0);

  const updatePaymentAmount = (index: number, amount: number) => {
    setPaymentMethods((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], amount };
      return updated;
    });
  };

  const addPaymentMethod = () => {
    setPaymentMethods((prev) => [
      ...prev,
      { method: 'cash', amount: 0, received: true },
    ]);
  };

  const removePaymentMethod = (index: number) => {
    setPaymentMethods((prev) => prev.filter((_, i) => i !== index));
  };

  const handleComplete = async () => {
    if (cart.length === 0 || !businessId || submitting) return;

    // Block checkout if any line exceeds available stock
    for (const item of cart) {
      const product = getProduct(item.productId);
      if (!product || productIsOutOfStock(product)) {
        setSaleError(
          t('{name} is out of stock', { name: product?.name || t('An item') })
        );
        return;
      }
      const stock = availableStock(product);
      if (item.quantity > stock) {
        setSaleError(
          t('Only {stock} in stock for {name}', {
            stock: new Intl.NumberFormat(lang).format(stock),
            name: product.name,
          })
        );
        return;
      }
    }

    const total = getTotal();
    const totalPayment = getTotalPaymentAmount();

    if (totalPayment + 0.01 < total) {
      setSaleError(
        t('Payment ({paid}) is less than total ({total}). Adjust amounts.', {
          paid: formatCurrency(totalPayment, businessCurrency),
          total: formatCurrency(total, businessCurrency),
        })
      );
      return;
    }
    setSaleError(null);

    setSubmitting(true);
    try {
      const saleProducts = cart.map((item) => {
        const product = getProduct(item.productId);
        return {
          productId: item.productId,
          name: product?.name || 'Unknown',
          price: product?.price || 0,
          costPrice: product?.costPrice || 0,
          quantity: item.quantity,
        };
      });

      // Offline path: queue sale in IndexedDB and finish locally
      if (!offlineManager.isOnline()) {
        const totalCost = saleProducts.reduce(
          (s, p) => s + (p.costPrice || 0) * p.quantity,
          0
        );
        const profit = saleProducts.reduce(
          (acc, p) => acc + (p.price - (p.costPrice || 0)) * p.quantity,
          0
        );
        const primaryMethod =
          paymentMethods.length === 1 ? paymentMethods[0].method : 'cash';
        await offlineManager.queueSale({
          businessId,
          userId: staffId,
          items: saleProducts.map((p) => ({
            productId: p.productId,
            name: p.name,
            quantity: p.quantity,
            price: p.price,
            costPrice: p.costPrice || 0,
          })),
          paymentType: (primaryMethod as any) || 'cash',
          totalRevenue: total,
          totalCost,
          totalProfit: profit,
          recordedBy: {
            uid: staffId,
            email: '',
            displayName: staffName || 'Staff',
            role: staffRole || 'Staff',
            staffId,
          },
        });
        // Optimistic local stock bump
        setProducts((prev: any[]) =>
          prev.map((prod) => {
            const sold = saleProducts.find((s) => s.productId === prod.id);
            if (!sold) return prod;
            return { ...prod, stock: Math.max(0, (prod.stock || 0) - sold.quantity) };
          })
        );
        setCart([]);
        setPaymentMethods([{ method: 'cash', amount: 0, received: true }]);
        alert(t('Sale saved offline. It will sync when you are back online.'));
        // Show receipt even for offline-queued sales
        const offlineReceipt: ReceiptData = {
          businessName: businessName || 'Business',
          businessAddress,
          businessPhone,
          saleNumber: `OFF-${Date.now().toString().slice(-6)}`,
          date: new Date().toLocaleString(lang, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
          items: saleProducts.map((p) => ({
            name: p.name,
            quantity: p.quantity,
            price: p.price,
            total: p.price * p.quantity,
          })),
          subtotal: total,
          amountPaid: totalPayment,
          outstandingBalance: Math.max(0, total - totalPayment),
          paymentMethod: primaryMethod,
          logoUrl: businessLogo,
          theme: receiptTheme,
          currency: businessCurrency,
          soldBy: staffName,
        };
        setLastSale(offlineReceipt);
        setShowPrintDialog(true);
        setCart([]);
        setSearchQuery('');
        setPaymentMethods([{ method: 'cash', amount: 0, received: true }]);
        onComplete?.({ offline: true, total });
        setSubmitting(false);
        return;
      }

      const primaryMethod =
        paymentMethods.length === 1 ? paymentMethods[0].method : 'split';
      const paymentMethodsMap = paymentMethods.reduce(
        (acc: Record<string, number>, pm) => {
          acc[pm.method] = (acc[pm.method] || 0) + (pm.amount || 0);
          return acc;
        },
        {}
      );

      // Server-side write (service role) — avoids RLS client insert failures
      const supabase = getSupabase();
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error(t('Session expired. Please sign in again.'));
      }

      const res = await fetch('/api/sales/record', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          businessId,
          products: saleProducts,
          total,
          paymentMethod: primaryMethod,
          paymentMethods: paymentMethodsMap,
          paymentBreakdown: paymentMethods.map((pm) => ({
            method: pm.method,
            amount: pm.amount,
            received: pm.received !== false,
          })),
          staffId,
          staffName,
          staffRole,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail =
          json.error ||
          json.message ||
          json.code ||
          t('Sale failed ({status})', { status: res.status });
        throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
      }

      const saleId = json.saleId || '';
      if (json.stockErrors?.length) {
        console.warn('[SalePage] stock update warnings', json.stockErrors);
      }

      // Optimistic local stock
      setProducts((prev: any[]) =>
        prev.map((prod) => {
          const sold = saleProducts.find((s) => s.productId === prod.id);
          if (!sold) return prod;
          return { ...prod, stock: Math.max(0, (prod.stock || 0) - sold.quantity) };
        })
      );

      const receiptId = saleId
        ? `REC-${String(saleId).slice(-6).toUpperCase()}`
        : `REC-${Date.now().toString().slice(-6)}`;
      const receiptData: ReceiptData = {
        businessName,
        businessAddress,
        businessPhone,
        saleNumber: receiptId,
        date: new Date().toLocaleString(lang, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
        items: cart.map((item) => {
          const product = getProduct(item.productId);
          return {
            name: product?.name || 'Unknown Product',
            quantity: item.quantity,
            price: product?.price || 0,
            total: (product?.price || 0) * item.quantity,
          };
        }),
        subtotal: total,
        amountPaid: totalPayment,
        outstandingBalance: Math.max(0, total - totalPayment),
        paymentMethod: primaryMethod,
        logoUrl: businessLogo,
        theme: receiptTheme,
        currency: businessCurrency,
        soldBy: staffName,
      };

      setLastSale(receiptData);
      setShowPrintDialog(true);
      setCart([]);
      setSearchQuery('');
      setPaymentMethods([{ method: 'cash', amount: 0, received: true }]);
      setSaleError(null);
      try {
        onComplete?.(receiptData);
      } catch (cbErr) {
        console.warn('[SalePage] onComplete callback error', cbErr);
      }
    } catch (error: any) {
      console.error('[SalePage] Error recording sale:', error);
      const msg = String(
        error?.message ||
          error?.details ||
          error?.hint ||
          error?.error_description ||
          (typeof error === 'string' ? error : t('Failed to record sale. Please try again.'))
      );
      setSaleError(msg);
      // Network failure while "online" — queue offline so staff is not blocked
      const isNetwork =
        msg.toLowerCase().includes('failed to fetch') ||
        msg.toLowerCase().includes('network') ||
        error?.name === 'TypeError';
      if (isNetwork && cart.length > 0) {
        try {
          const saleProducts = cart.map((item) => {
            const product = getProduct(item.productId);
            return {
              productId: item.productId,
              name: product?.name || 'Unknown',
              price: product?.price || 0,
              costPrice: product?.costPrice || 0,
              quantity: item.quantity,
            };
          });
          const total = getTotal();
          await offlineManager.queueSale({
            businessId,
            userId: staffId,
            items: saleProducts.map((p) => ({
              productId: p.productId,
              name: p.name,
              quantity: p.quantity,
              price: p.price,
              costPrice: p.costPrice || 0,
            })),
            paymentType: 'cash',
            totalRevenue: total,
            totalCost: saleProducts.reduce((s, p) => s + (p.costPrice || 0) * p.quantity, 0),
            totalProfit: saleProducts.reduce(
              (s, p) => s + (p.price - (p.costPrice || 0)) * p.quantity,
              0
            ),
            recordedBy: {
              uid: staffId,
              email: '',
              displayName: staffName || 'Staff',
              role: staffRole || 'Staff',
              staffId,
            },
          });
          setCart([]);
          alert(
            t('Network error — sale saved offline and will sync when connection is stable.')
          );
          setSubmitting(false);
          return;
        } catch {
          /* fall through */
        }
      }
      alert(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="pg act full" id="pg-sale">
        <CounterLoading />
      </div>
    );
  }

  if (!businessId) {
    return (
      <div className="pg act full" id="pg-sale">
        <CounterEmpty
          title={t('No business linked to this staff account. Ask the owner to re-invite you.')}
        />
      </div>
    );
  }

  return (
    <div className="pg act full sale-page-shell" id="pg-sale">
      <div className="phd sale-phd" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <MoAvatar state="idle" size={56} loop />
        <div style={{ minWidth: 0 }}>
          <h2>{t('Record Sale')}</h2>
          <p>{t('Tap products or scan a barcode. The owner sees this sale instantly.')}</p>
        </div>
      </div>

      <div className="rs-lay sale-rs-lay">
        <div className="sale-catalog">
          <div className="sale-catalog-tools">
            <div className="srch sale-srch">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                style={{ width: 18, height: 18 }}
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder={t('Search products by name, SKU, or barcode...')}
                aria-label={t('Search products by name, SKU, or barcode...')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  fontSize: '16px',
                  background: 'transparent',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label={t('Clear search')}
                  onClick={() => setSearchQuery('')}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--t3)',
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className="sale-catalog-scroll">
          <div className="prod-g">
            {filteredProducts.map((product) => {
              const cartItem = cart.find((c) => c.productId === product.id);
              const isSelected = !!cartItem;
              const stock = availableStock(product);
              const isLowStock = stock > 0 && stock <= 5;
              const isOutOfStock = stock <= 0;

              return (
                <div
                  key={product.id}
                  className={`pc${isSelected ? ' sel' : ''}${
                    isOutOfStock ? ' oos' : ''
                  }`}
                  onClick={() => {
                    if (isOutOfStock) {
                      setSaleError(t('This product is out of stock'));
                      return;
                    }
                    addToCart(product.id);
                  }}
                  style={{
                    cursor: isOutOfStock ? 'not-allowed' : 'pointer',
                    opacity: isOutOfStock ? 0.45 : 1,
                    pointerEvents: isOutOfStock ? 'auto' : undefined,
                  }}
                  aria-disabled={isOutOfStock}
                >
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="p-img"
                      style={{
                        width: '100%',
                        height: '80px',
                        borderRadius: 'var(--rsm)',
                        objectFit: 'cover',
                        marginBottom: '6px',
                      }}
                    />
                  ) : (
                    <div
                      className="p-em"
                      style={{ fontSize: '2rem', marginBottom: '8px' }}
                    >
                      {product.emoji || '📦'}
                    </div>
                  )}
                  <div
                    className="p-nm"
                    style={{ fontSize: '0.75rem', marginBottom: '4px' }}
                  >
                    {product.name}
                  </div>
                  <div
                    className="p-pr"
                    style={{ fontSize: '0.8rem', fontWeight: 700 }}
                  >
                    {formatCurrency(product.price, businessCurrency)}
                  </div>
                  {isLowStock && !isOutOfStock && (
                    <div
                      className="p-ls"
                      style={{ fontSize: '0.6rem', marginTop: '4px' }}
                    >
                      {t('⚠️ Only {stock} left', {
                        stock: new Intl.NumberFormat(lang).format(
                          Number(product.stock) || 0
                        ),
                      })}
                    </div>
                  )}
                  {isOutOfStock && (
                    <div
                      className="p-oos"
                      style={{
                        fontSize: '0.6rem',
                        color: 'var(--red)',
                        fontWeight: 700,
                        marginTop: '4px',
                      }}
                    >
                      {t('Out of Stock')}
                    </div>
                  )}
                  {isSelected && (
                    <div className="p-qt">{cartItem?.quantity}</div>
                  )}
                </div>
              );
            })}
          </div>

          {filteredProducts.length === 0 && (
            <div
              style={{
                textAlign: 'center',
                padding: '40px 20px',
                color: 'var(--t3)',
              }}
            >
              <p>
                {products.length === 0
                  ? t('No products in this business yet.')
                  : t('No products found matching "{query}"', {
                      query: searchQuery,
                    })}
              </p>
            </div>
          )}
          </div>
        </div>

        <div className="cit-w">
          <div className="card">
            <div className="chd">
              <div className="cttl">
                <div className="cic" style={{ background: 'var(--brand-lt)' }}>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth="2"
                  >
                    <circle cx="9" cy="21" r="1" />
                    <circle cx="20" cy="21" r="1" />
                    <path d="M1 1h4l2.68 13.39a2 2 0 001.99 1.61h9.72a2 2 0 001.99-1.61L23 6H6" />
                  </svg>
                </div>
                {t('Current Sale')}
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  className="btn bxs bamb"
                  onClick={() => setCart([])}
                >
                  {t('Clear')}
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="cart-empty">
                <MoAvatar state="idle" size={64} loop />
                <p style={{ color: 'var(--t1)', fontWeight: 700, marginTop: 8 }}>
                  {t('No items yet')}
                </p>
                <p style={{ color: 'var(--t2)', fontSize: '0.85rem' }}>
                  {t('Tap products or scan a barcode to start the sale.')}
                </p>
              </div>
            ) : (
              <div className="cart-items">
                {cart.map((item) => {
                  const product = getProduct(item.productId);
                  if (!product) return null;
                  return (
                    <div key={item.productId} className="ci-row">
                      <div className="ci-info">
                        <div className="ci-nm">{product.name}</div>
                        <div className="ci-pr">
                          {t('{price} each', {
                            price: formatCurrency(product.price, businessCurrency),
                          })}
                        </div>
                      </div>
                      <div className="ci-qt">
                        <button
                          type="button"
                          className="ci-btn"
                          aria-label={t('Decrease quantity')}
                          onClick={() => updateQuantity(item.productId, -1)}
                        >
                          −
                        </button>
                        <span className="ci-val">{item.quantity}</span>
                        <button
                          type="button"
                          className="ci-btn"
                          aria-label={t('Increase quantity')}
                          onClick={() => updateQuantity(item.productId, 1)}
                        >
                          +
                        </button>
                      </div>
                      <div className="ci-tot">
                        {formatCurrency(
                          product.price * item.quantity,
                          businessCurrency
                        )}
                      </div>
                      <button
                        type="button"
                        className="ci-rm"
                        aria-label={t('Remove')}
                        onClick={() => removeFromCart(item.productId)}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="cart-sum">
              <div className="cs-row">
                <span className="cs-lbl">
                  {t('Subtotal ({count} items)', {
                    count: new Intl.NumberFormat(lang).format(getItemCount()),
                  })}
                </span>
                <span className="cs-val">
                  {formatCurrency(getTotal(), businessCurrency)}
                </span>
              </div>
              <div className="cs-row cs-tot">
                <span className="cs-lbl">{t('Total')}</span>
                <span className="cs-val">
                  {formatCurrency(getTotal(), businessCurrency)}
                </span>
              </div>
            </div>

            <div className="pay-meth">
              <div className="pm-lbl">{t('Payment methods')}</div>
              <div className="pm-split">
                {/* Owner-style payment method chips */}
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: 4, color: 'var(--t2)' }}>
                  {t('Payment method')}
                </div>
                <p style={{ fontSize: '0.72rem', color: 'var(--t3)', margin: '0 0 8px' }}>
                  {t('Tap a method. Amount fills automatically when only one is selected.')}
                </p>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: 8,
                  }}
                >
                  {(
                    [
                      {
                        id: 'cash' as const,
                        label: 'Cash',
                        // banknote (match owner RecordSalePage)
                        path: 'M2 6h20a2 2 0 012 2v12a2 2 0 01-2 2H2a2 2 0 01-2-2V8a2 2 0 012-2zM2 10h20',
                      },
                      {
                        id: 'transfer' as const,
                        label: 'Transfer',
                        // device / transfer (match owner RecordSalePage)
                        path: 'M5 2h14a2 2 0 012 2v20a2 2 0 01-2 2H5a2 2 0 01-2-2V4a2 2 0 012-2zM12 18h.01',
                      },
                      {
                        id: 'pos' as const,
                        label: 'POS',
                        // card terminal (match owner RecordSalePage)
                        path: 'M1 4h22v16a2 2 0 01-2 2H3a2 2 0 01-2-2V4zM1 10h22',
                      },
                      {
                        id: 'credit' as const,
                        label: 'Credit',
                        // plus circle (match owner RecordSalePage)
                        path: 'M12 2a10 10 0 100 20 10 10 0 000-20zM8 12h8M12 8v8',
                      },
                    ]
                  ).map((pm) => {
                    const active = paymentMethods.some((x) => x.method === pm.id);
                    const amount =
                      paymentMethods.find((x) => x.method === pm.id)?.amount || 0;
                    return (
                      <div key={pm.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const total = getTotal();
                            setPaymentMethods((prev) => {
                              const exists = prev.some((x) => x.method === pm.id);
                              if (exists) {
                                const next = prev.filter((x) => x.method !== pm.id);
                                if (next.length === 1) {
                                  return [{ ...next[0], amount: total }];
                                }
                                return next.length ? next : [{ method: 'cash', amount: total, received: true }];
                              }
                              // Adding
                              if (prev.length === 0) {
                                return [{ method: pm.id, amount: total, received: pm.id !== 'credit' }];
                              }
                              // Second+ method: leave amount 0 for user to split
                              return [
                                ...prev.map((x) => ({ ...x, amount: x.amount || 0 })),
                                { method: pm.id, amount: 0, received: pm.id !== 'credit' },
                              ];
                            });
                          }}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 4,
                            padding: '10px 8px',
                            borderRadius: 10,
                            border: active
                              ? '1.5px solid var(--brand, #16a34a)'
                              : '1.5px solid var(--bdr, #e2e8f0)',
                            background: active
                              ? 'var(--brand-lt, #dcfce7)'
                              : 'var(--surf, #fff)',
                            cursor: 'pointer',
                            fontWeight: 600,
                            fontSize: '0.78rem',
                            color: 'var(--t1, #0f172a)',
                          }}
                        >
                          <svg
                            width="22"
                            height="22"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden
                            style={{ color: active ? 'var(--brand, #16a34a)' : 'var(--t2, #475569)' }}
                          >
                            <path d={pm.path} />
                          </svg>
                          {t(pm.label)}
                        </button>
                        {active && (
                          <input
                            type="number"
                            min={0}
                            value={amount || ''}
                            onChange={(e) => {
                              const value =
                                e.target.value === ''
                                  ? 0
                                  : Math.max(0, Number(e.target.value));
                              setPaymentMethods((prev) =>
                                prev.map((x) =>
                                  x.method === pm.id ? { ...x, amount: value } : x
                                )
                              );
                            }}
                            placeholder={t('Amount')}
                            style={{
                              width: '100%',
                              padding: '8px 10px',
                              borderRadius: 8,
                              border: '1.5px solid var(--bdr, #e2e8f0)',
                              fontSize: '0.85rem',
                              boxSizing: 'border-box',
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: 8,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                  }}
                >
                  <span>{t('Paid')}</span>
                  <span>
                    {formatCurrency(getTotalPaymentAmount(), businessCurrency)}
                    {Math.abs(getTotalPaymentAmount() - getTotal()) > 0.01 ? (
                      <span style={{ color: 'var(--amber, #d97706)', marginLeft: 6 }}>
                        {t('(need {amount})', {
                          amount: formatCurrency(getTotal(), businessCurrency),
                        })}
                      </span>
                    ) : null}
                  </span>
                </div>
              </div>

              </div>
              <div className="pm-summary">
                <div className="pm-row">
                  <span>{t('Total Sale:')}</span>
                  <span>{formatCurrency(getTotal(), businessCurrency)}</span>
                </div>
                <div className="pm-row">
                  <span>{t('Total Payment:')}</span>
                  <span>
                    {formatCurrency(getTotalPaymentAmount(), businessCurrency)}
                  </span>
                </div>
                <div className="pm-row">
                  <span>{t('Cash (Counter):')}</span>
                  <span>
                    {formatCurrency(getCashAmount(), businessCurrency)}
                  </span>
                </div>
                <div className="pm-row">
                  <span>{t('Bank / POS:')}</span>
                  <span>
                    {formatCurrency(getBankAmount(), businessCurrency)}
                  </span>
                </div>
                {getCreditAmount() > 0 && (
                  <div className="pm-row">
                    <span>{t('Credit:')}</span>
                    <span>
                      {formatCurrency(getCreditAmount(), businessCurrency)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {saleError && (
              <div
                style={{
                  padding: '10px 12px',
                  marginBottom: 8,
                  borderRadius: 8,
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#B91C1C',
                  fontSize: '0.8rem',
                }}
              >
                {saleError}
              </div>
            )}
            <button
              type="button"
              className="btn bpw"
              onClick={handleComplete}
              disabled={cart.length === 0 || submitting}
              style={{
                opacity: cart.length === 0 || submitting ? 0.5 : 1,
                cursor:
                  cart.length === 0 || submitting ? 'not-allowed' : 'pointer',
              }}
            >
              {submitting
                ? t('Recording…')
                : t('Complete sale · {total}', {
                    total: formatCurrency(getTotal(), businessCurrency),
                  })}
            </button>
          </div>
        </div>
      </div>

      {showPrintDialog && lastSale && (
        <ReceiptGenerator
          receiptData={{
            businessName: String(lastSale.businessName || businessName || 'Business'),
            businessAddress: lastSale.businessAddress || businessAddress,
            businessPhone: lastSale.businessPhone || businessPhone,
            saleNumber: String(lastSale.saleNumber || 'REC'),
            date: String(lastSale.date || new Date().toLocaleString(lang)),
            items: (Array.isArray(lastSale.items) ? lastSale.items : []).map((it) => ({
              name: String(it?.name || 'Item'),
              quantity: Number(it?.quantity) || 0,
              price: Number(it?.price) || 0,
              total: Number(it?.total) || 0,
            })),
            subtotal: Number(lastSale.subtotal) || 0,
            amountPaid: Number(lastSale.amountPaid) || 0,
            outstandingBalance: Number(lastSale.outstandingBalance) || 0,
            paymentMethod: String(lastSale.paymentMethod || 'cash'),
            logoUrl: lastSale.logoUrl || businessLogo,
            theme: lastSale.theme || receiptTheme || null,
            currency: String(lastSale.currency || businessCurrency || '₦'),
            soldBy: String(lastSale.soldBy || staffName || 'Staff'),
          }}
          onClose={() => {
            setShowPrintDialog(false);
            setLastSale(null);
          }}
          isWholesale={
            String(businessCategory || '')
              .toLowerCase()
              .includes('wholesale') ||
            String(businessCategory || '')
              .toLowerCase()
              .includes('distributor')
          }
          receiptType={receiptType || 'supermarket'}
        />
      )}
    </div>
  );
}

export default SalePage;
