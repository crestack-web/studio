import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from './AppContext';
import { notifySale, notifyLowStock } from '@/lib/deviceNotifications';
import { useTranslation } from './LangContext';
import { useCurrency } from './CurrencyContext';
import { useBranch } from '@/context/BranchContext';
import { Card, CardHeader, CardIcon } from './Card';
import { Button } from './Button';
import { Product, CartItem, PaymentMethod, PaymentBreakdown, CreditCustomer } from './types';
import { isIngredientProduct } from '@/lib/saleableProducts';
import { fetchDocs, addDoc as sbAddDoc, updateDoc as sbUpdateDoc, fetchDoc } from '@/lib/supabase-client-data';
import { getSupabase } from '@/lib/supabase';
import { offlineManager } from '@/lib/offline/offline-manager';
import { getAuthCurrentUser } from '@/lib/supabase-auth';
import { BrevoService } from '@/services/email/brevo-service';
import { sendFirstSaleCelebrationEmail } from '@/services/email/business-activity-emails';
import { ReceiptGenerator } from './ReceiptGenerator';
import { subscribeToActionEvents } from '@/utils/dataRefresh';
import styles from './RecordSalePage.module.css';
import MoniepointSalePanel from './MoniepointSalePanel';

// ═══════════════════════════════════════════
//  RecordSalePage
// ═══════════════════════════════════════════

export function RecordSalePage() {
  const { navigateTo, showToast, user } = useApp();
  const contextBusinessId = user?.businessId;
  const { t, tx } = useTranslation();
  const { formatMoney, currencyCode } = useCurrency();
  const { branches, isProUser } = useBranch();

  const [isMounted, setIsMounted] = useState(false);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [payment, setPayment] = useState<PaymentMethod>('cash');
  const [paymentBreakdown, setPaymentBreakdown] = useState<PaymentBreakdown[]>([]);
  const [note, setNote] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [isProcessingSale, setIsProcessingSale] = useState(false);
  const [showMoniepointPanel, setShowMoniepointPanel] = useState(false);

  // Prevent hydration mismatch
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Add effect to listen for data refresh events triggered by MO
  useEffect(() => {
    const handleDataRefresh = (event: CustomEvent) => {
      console.log('🔄 [RecordSalePage] Received data refresh event:', event.detail);
      if (event.detail.actionType === 'sale_recorded' || event.detail.actionType === 'general_update') {
        // Refresh product list after a short delay to allow backend to process the changes
        setTimeout(() => {
          refreshProducts();
        }, 1000); // 1 second delay to allow backend to process
      }
    };

    // Subscribe to action events
    subscribeToActionEvents(handleDataRefresh);
    
    // Clean up subscription on unmount
    return () => {
      console.log('🧹 [RecordSalePage] Unsubscribing from data refresh events');
    };
  }, [businessId]); // Add businessId as dependency if it's available

  // Credit tracking fields
  const [selectedCreditCustomer, setSelectedCreditCustomer] = useState<string>('');
  const [creditCustomerName, setCreditCustomerName] = useState('');
  const [creditCustomerPhone, setCreditCustomerPhone] = useState('');
  const [creditDueDate, setCreditDueDate] = useState('');
  const [creditCustomers, setCreditCustomers] = useState<CreditCustomer[]>([]);
  const [showNewCreditCustomer, setShowNewCreditCustomer] = useState(false);

  // Custom item form
  const [showCustomItem, setShowCustomItem] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customPrice, setCustomPrice] = useState('');
  const [customCost, setCustomCost] = useState('');

  // Discount fields
  const [discountType, setDiscountType] = useState<'fixed' | 'percentage'>('fixed');
  const [discountValue, setDiscountValue] = useState<number>(0);

  // Customer linking
  const [selectedCustomer, setSelectedCustomer] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [showNewCustomer, setShowNewCustomer] = useState(false);

  // Warehouse source selection
  const [sourceLocation, setSourceLocation] = useState('main_store');
  const [stockLocations, setStockLocations] = useState<Array<{ id: string; name: string; type: string }>>([]);
  const [businessCategory, setBusinessCategory] = useState<string>('');
  const [showStockSource, setShowStockSource] = useState(false);
  const [inventoryDeductionMode, setInventoryDeductionMode] = useState<'immediate' | 'warehouse'>('immediate');

  // Receipt printing
  const [showReceipt, setShowReceipt] = useState(false);
  const [lastSaleData, setLastSaleData] = useState<any>(null);
  const [receiptTheme, setReceiptTheme] = useState<any>(null);
  const [businessLogo, setBusinessLogo] = useState<string>('');
  const [bankAccountId, setBankAccountId] = useState<string | null>(null);
  const [receiptType, setReceiptType] = useState<'supermarket' | 'invoice'>('supermarket');

  // Calculations (must be after all state declarations)
  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = discountType === 'percentage' 
    ? (discountValue > 0 ? (subtotal * discountValue) / 100 : 0)
    : discountValue;
  const finalTotal = subtotal - discount;
  const profit = cart.reduce((s, i) => s + (i.price - i.costPrice) * i.qty, 0) - discount;

  // Resolve business id for product loads
  async function resolveSaleBusinessId(): Promise<string> {
    // Match InventoryPage: prefer AppContext businessId, then auth uid (Busmo signup convention)
    const { data: sess } = await getSupabase().auth.getSession();
    const uid = sess.session?.user?.id || getAuthCurrentUser()?.uid || user?.id || '';
    if (!uid) return '';

    // Same formula Inventory uses successfully
    let bId = String((user as any)?.businessId || (user as any)?.business_id || uid || '');

    // If profile has a different business_id, prefer it (inventory also loads from users doc)
    try {
      const { data: userDoc } = await getSupabase()
        .from('users')
        .select('business_id, businessId')
        .eq('id', uid)
        .maybeSingle();
      const fromProfile =
        (userDoc as any)?.business_id || (userDoc as any)?.businessId || '';
      if (fromProfile) bId = String(fromProfile);
    } catch (_) {}

    // Fallbacks only if still empty
    if (!bId) {
      try {
        const { resolveOwnerScopeBusinessId } = await import('@/lib/resolve-business-scope');
        bId = (await resolveOwnerScopeBusinessId(uid, undefined)) || '';
      } catch (_) {}
    }
    if (!bId) {
      try {
        const { data: owned } = await getSupabase()
          .from('businesses')
          .select('id')
          .eq('owner_id', uid)
          .limit(1)
          .maybeSingle();
        bId = owned?.id || '';
      } catch (_) {}
    }
    return bId || uid;
  }

  function mapProductRow(data: any): Product | null {
    if (!data || !data.id) return null;
    const status = String(data.status || '').toLowerCase().trim();
    // Inventory shows products without status; only hide clearly non-saleable
    if (['inactive', 'archived', 'deleted', 'draft'].includes(status)) return null;
    // active: false only when explicitly boolean false (not null/undefined)
    if (data.active === false || data.active === 'false') return null;

    const pType = String(
      data.productType || data.product_type || data.type || data.metadata?.productType || ''
    ).toLowerCase();
    // Explicit dishes are always included
    const isDish = pType === 'dish' || pType.includes('dish') || pType === 'menu' || pType === 'menu_item';
    if (!isDish && (pType === 'ingredient' || pType.includes('ingredient'))) return null;
    if (!isDish && isIngredientProduct(data)) return null;

    const price = Number(
      data.price ?? data.sellingPrice ?? data.sell_price ?? data.sellPrice ?? 0
    );
    const cost = Number(data.costPrice ?? data.cost ?? data.cost_price ?? 0);
    const stock = Number(data.stock ?? data.stock_level ?? data.quantity ?? 0);

    return {
      id: String(data.id),
      name: String(data.name || 'Unnamed Product'),
      price,
      costPrice: cost,
      stock,
      stockByLocation: data.stockByLocation || data.stock_by_location || {
        main_store: stock,
        back_store: 0,
        warehouse: 0,
      },
      emoji: data.emoji || data.attributes?.emoji || (isDish ? '🍽️' : '📦'),
      lowStockThreshold: Number(data.lowStockThreshold ?? data.low_stock_threshold ?? 10),
      imageUrl: data.imageUrl || data.image_url || '',
      type: pType || (isDish ? 'dish' : 'product'),
    };
  }

  async function refreshProducts(bizId?: string) {
    const targetBusinessId = bizId || businessId || (await resolveSaleBusinessId());
    if (!targetBusinessId) {
      console.error('refreshProducts: Missing businessId');
      return;
    }

    try {
      console.log('refreshProducts: Starting for', targetBusinessId);
      setBusinessId(targetBusinessId);

      // Primary: authenticated API (bypasses client RLS false-negatives)
      let rows: any[] = [];
      try {
        const { data: sess } = await getSupabase().auth.getSession();
        const token = sess.session?.access_token;
        if (token) {
          const res = await fetch(
            `/api/products?businessId=${encodeURIComponent(targetBusinessId)}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const json = await res.json().catch(() => ({}));
          if (res.ok) {
            rows = Array.isArray(json.products)
              ? json.products
              : Array.isArray(json.data)
                ? json.data
                : [];
            console.log('refreshProducts: API returned', rows.length);
          } else {
            console.warn('refreshProducts: API error', res.status, json);
          }
        }
      } catch (apiErr) {
        console.warn('refreshProducts: API failed', apiErr);
      }

      // Secondary: direct client query
      if (rows.length === 0) {
        try {
          const clientRows = await fetchDocs(`businesses/${targetBusinessId}/products`);
          rows = Array.isArray(clientRows) ? clientRows : [];
          console.log('refreshProducts: client returned', rows.length);
        } catch (clientErr) {
          console.warn('refreshProducts: client query failed', clientErr);
        }
      }

      const fetchedProducts: Product[] = [];
      for (const data of rows) {
        const mapped = mapProductRow(data);
        if (mapped) fetchedProducts.push(mapped);
      }

      console.log('refreshProducts: saleable products', fetchedProducts.length);
      setProducts(fetchedProducts);
      void offlineManager.cacheProducts(targetBusinessId, fetchedProducts as any);
    } catch (error) {
      console.error('Error refreshing products:', error);
      showToast(tx('Failed to load products'));
    }
  }

  // Load products when session / business is ready
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);

        // Prefer live session over cached helper
        let session = (await getSupabase().auth.getSession()).data.session;
        if (!session) {
          // brief wait for hydration on mobile Safari
          await new Promise((r) => setTimeout(r, 400));
          session = (await getSupabase().auth.getSession()).data.session;
        }

        const uid = session?.user?.id || getAuthCurrentUser()?.uid || user?.id || '';
        if (!uid) {
          if (!cancelled) setLoading(false);
          return;
        }

        const bId = await resolveSaleBusinessId();
        if (!bId) {
          if (!cancelled) {
            showToast(tx('Could not find your business. Refresh or sign in again.'));
            setLoading(false);
          }
          return;
        }
        if (cancelled) return;
        setBusinessId(bId);

        // Business settings (category, receipt theme)
        try {
          const { data: businessDoc } = await getSupabase()
            .from('businesses')
            .select('*')
            .eq('id', bId)
            .maybeSingle();
          if (businessDoc) {
            setBusinessCategory(String(businessDoc.category || '').toLowerCase());
            setInventoryDeductionMode(
              businessDoc.inventoryDeductionMode ||
                businessDoc.inventory_deduction_mode ||
                'immediate'
            );
            const meta = (businessDoc as any).metadata || {};
            const theme =
              businessDoc.receiptTheme ||
              businessDoc.receipt_theme ||
              meta.receiptTheme ||
              meta.receipt_theme ||
              null;
            if (theme) setReceiptTheme(theme);
            if (businessDoc.logoUrl || businessDoc.logo_url) {
              setBusinessLogo(businessDoc.logoUrl || businessDoc.logo_url);
            }
            if (businessDoc.receiptType || businessDoc.receipt_type) {
              setReceiptType(businessDoc.receiptType || businessDoc.receipt_type);
            }
          }
        } catch (e) {
          console.error('Error loading business', e);
        }

        // Bank accounts (best effort)
        try {
          const bankAccounts = await fetchDocs(`businesses/${bId}/bankAccounts`);
          const active = (bankAccounts || []).filter(
            (a: any) => a.isActive !== false && a.active !== false
          );
          const posDefault =
            active.find((a: any) => a.isPosDefault || a.is_pos_default) ||
            active.find((a: any) => a.isDefault || a.isPrimary || a.is_default) ||
            active[0];
          setBankAccountId(posDefault?.id || null);
        } catch (_) {}

        await refreshProducts(bId);
        if (cancelled) return;

        // Stock locations
        try {
          const locations = await fetchDocs(`businesses/${bId}/stockLocations`, {
            filters: [{ field: 'is_active', op: '=', value: true }],
          });
          const loaded = (locations || []).map((loc: any) => ({
            id: loc.id,
            name: loc.name,
            type: loc.type,
          }));
          setStockLocations(loaded);
          setShowStockSource(loaded.some((loc) => loc.type === 'warehouse'));
        } catch (_) {}

        // Credit customers best-effort
        try {
          const creditCustomersData = await fetchDocs(`businesses/${bId}/credit_customers`, {
            orderBy: { field: 'created_at', ascending: false },
          });
          setCreditCustomers(
            (creditCustomersData || []).map((data: any) => ({
              id: String(data.id || ''),
              name: data.name || 'Customer',
              phone: data.phone || '',
              email: data.email || '',
              address: data.address || '',
              currentBalance: Number(data.balance || data.currentBalance || 0),
              totalCreditLimit: Number(data.creditLimit || 0) || undefined,
              isRegularCustomer: true,
              createdAt: data.created_at ? new Date(data.created_at) : new Date(),
            }))
          );
        } catch (_) {}
      } catch (error) {
        console.error('Error fetching products:', error);
        if (!cancelled) showToast(tx('Failed to load products'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    const { data: sub } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
        load();
      }
    });

    return () => {
      cancelled = true;
      sub?.subscription?.unsubscribe?.();
    };
  }, [showToast, user?.id, user?.businessId]);

  const filtered = useMemo(
    () => products.filter(p => p.name.toLowerCase().includes(search.toLowerCase())),
    [products, search]
  );

  function addToCart(product: Product) {
    if (isIngredientProduct(product as any)) {
      showToast(tx('Ingredients cannot be sold. Use dishes or menu items.'));
      return;
    }
    setCart(prev => {
      const existing = prev.find(i => i.id === product.id);
      if (existing) {
        return prev.map(i => i.id === product.id ? { ...i, qty: i.qty + 1 } : i);
      }
      return [...prev, { ...product, qty: 1 }];
    });
  }

  function updateQty(id: string, delta: number) {
    setCart(prev =>
      prev
        .map(i => i.id === id ? { ...i, qty: i.qty + delta } : i)
        .filter(i => i.qty > 0)
    );
  }

  function removeItem(id: string) {
    setCart(prev => prev.filter(i => i.id !== id));
  }

  function addCustom() {
    if (!customName || !customPrice) return showToast(t('product.name') + ' & ' + t('product.sellingPrice'));
    const item: CartItem = {
      id: String(Date.now()),
      name: customName,
      price: Number(customPrice),
      costPrice: Number(customCost) || 0,
      stock: 99,
      emoji: '📦',
      qty: Number(customQty) || 1,
    };
    setCart(prev => [...prev, item]);
    setCustomName(''); setCustomQty('1'); setCustomPrice(''); setCustomCost('');
    showToast(`${item.name} ${t('product.saved')}`);
  }

  function clearCart() {
    setCart([]);
    setNote('');
  }

  async function confirmSale() {
    if (!cart.length) return showToast(t('sale.selectProducts'));
    if (isProcessingSale) return; // Prevent duplicate submissions

    // Validate stock availability before processing sale
    if (!businessId) {
      return showToast(tx('System not ready. Please refresh the page.'));
    }

    const stockValidationErrors: string[] = [];
    
    // Check stock for each item in cart
    for (const item of cart) {
      const productData = await fetchDoc(`businesses/${businessId}/products`, item.id.toString());
      
      if (productData) {
        const currentStock = (productData as any).stock || (productData as any).stock_level || (productData as any).quantity || 0;
        
        if (currentStock < item.qty) {
          stockValidationErrors.push(
            tx('{name}: Requested {qty}, but only {stock} available', {
              name: item.name,
              qty: item.qty,
              stock: currentStock,
            })
          );
        }
      }
    }

    if (stockValidationErrors.length > 0) {
      showToast(`${tx('Insufficient stock:')}\n${stockValidationErrors.join('\n')}`);
      return;
    }
    
    // Validate payment amounts match final total (after discount)
    const totalPayment = paymentBreakdown.reduce((sum, pb) => sum + pb.amount, 0);
    if (totalPayment !== finalTotal) {
      return showToast(tx('Payment total ({payment}) must match sale total ({total})', {
        payment: formatMoney(totalPayment),
        total: formatMoney(finalTotal),
      }));
    }

    // Validate credit payment details
    const creditPayment = paymentBreakdown.find(pb => pb.method === 'credit');
    if (creditPayment && creditPayment.amount > 0) {
      if (!selectedCreditCustomer && !creditCustomerName) {
        return showToast(tx('Please select an existing customer or enter a new customer name for credit payment'));
      }
    }
    
    // Moniepoint POS: push to terminal; sale records server-side on approval.
    const moniepointPayment = paymentBreakdown.find(pb => pb.method === 'moniepoint_pos');
    if (moniepointPayment) {
      if (paymentBreakdown.length !== 1 || moniepointPayment.amount !== finalTotal) {
        return showToast(tx('Moniepoint POS must cover the full sale total (split payments coming later)'));
      }
      setShowMoniepointPanel(true);
      return;
    }

    setIsProcessingSale(true);
    
    try {
      // Prefer live Supabase session (getAuthCurrentUser often null on mobile after hydrate)
      const { data: sessWrap } = await getSupabase().auth.getSession();
      const sessionUser = sessWrap.session?.user;
      const cached = getAuthCurrentUser();
      const uid =
        sessionUser?.id ||
        cached?.uid ||
        (user as any)?.id ||
        '';
      if (!uid) {
        showToast(tx('Authentication required — refresh the page and try again'));
        setIsProcessingSale(false);
        return;
      }
      const authUser = {
        uid,
        email: sessionUser?.email || cached?.email || (user as any)?.email || null,
        displayName:
          (sessionUser?.user_metadata as any)?.full_name ||
          (sessionUser?.user_metadata as any)?.name ||
          cached?.displayName ||
          (user as any)?.name ||
          null,
      };

      // Use the businessId from state (already fetched in useEffect)
      let saleBusinessId = businessId || '';
      if (!saleBusinessId) {
        saleBusinessId = await resolveSaleBusinessId();
        if (saleBusinessId) setBusinessId(saleBusinessId);
      }
      if (!saleBusinessId) {
        showToast(tx('Business ID not found. Please ensure you are associated with a business.'));
        setIsProcessingSale(false);
        return;
      }

      // Get current user's role and staff information
      let userData: any = null;
      try {
        const { data } = await getSupabase().from('users').select('*').eq('id', uid).maybeSingle();
        userData = data;
      } catch (_) {}
      const userRole = userData?.role || 'Owner';
      const staffId = userData?.staffId || userData?.staff_id || null;
      const staffName =
        userData?.displayName ||
        userData?.display_name ||
        authUser.displayName ||
        'Owner';

    // Get source location name
    const selectedLocation = stockLocations.find(loc => loc.id === sourceLocation);
    const sourceLocationName = selectedLocation?.name || 'Main Store';

    // Calculate expected cash and bank collections
    const splitPayment = paymentBreakdown.find(pb => pb.method === 'split');
    const splitAmount = splitPayment?.amount || 0;
    const splitCashPortion = splitAmount * 0.5;
    const splitBankPortion = splitAmount * 0.5;

    const expectedCash = paymentBreakdown
      .filter(pb => pb.method === 'cash')
      .reduce((sum, pb) => sum + pb.amount, 0) + splitCashPortion;
    const expectedBank = paymentBreakdown
      .filter(pb => ['transfer', 'pos', 'card'].includes(pb.method))
      .reduce((sum, pb) => sum + pb.amount, 0) + splitBankPortion;

      // Create sale document with staff tracking and source location
      const saleData: any = {
          products: cart.map(item => ({
            productId: item.id,
            name: item.name,
            price: item.price,
            costPrice: item.costPrice,
            quantity: item.qty,
            emoji: item.emoji,
          })),
          totalRevenue: finalTotal,
          subtotal: subtotal,
          discount: discount,
          discountType: discountType,
          discountValue: discountValue,
          totalCost: cart.reduce((s, i) => s + i.costPrice * i.qty, 0),
          profit: profit,
          paymentBreakdown: paymentBreakdown,
          paymentMethod: paymentBreakdown.length === 1 ? paymentBreakdown[0].method : 'split',
          expectedCash,
          expectedBank,
          note: note,
          businessId: saleBusinessId,
          sourceLocation: sourceLocation,
          sourceLocationName: sourceLocationName,
          bankAccountId: bankAccountId,
          recordedBy: {
            uid: authUser.uid,
            email: authUser.email,
            displayName: staffName,
            role: userRole,
            staffId: staffId,
          },
          createdAt: new Date().toISOString(),
          recordedAt: new Date().toISOString(),
        };

      // Optional customer attachment (selected or newly entered)
      if (selectedCustomer && selectedCustomer.trim() && selectedCustomer !== 'undefined') {
        saleData.customerId = selectedCustomer;
        saleData.customerName =
          creditCustomers.find((c) => c.id === selectedCustomer)?.name || customerName || null;
        saleData.customerPhone =
          creditCustomers.find((c) => c.id === selectedCustomer)?.phone || customerPhone || null;
      } else if (customerName.trim()) {
        saleData.customerName = customerName.trim();
        saleData.customerPhone = customerPhone.trim() || null;
      }


      // Offline path — queue and return early
      if (!offlineManager.isOnline()) {
        const items = (saleData.products || []).map((p: any) => ({
          productId: String(p.productId),
          name: p.name,
          quantity: p.quantity,
          price: p.price,
          costPrice: p.costPrice || 0,
          emoji: p.emoji,
        }));
        const totalRevenue = saleData.totalRevenue || saleData.total || 0;
        const totalCost = items.reduce((s: number, i: any) => s + (i.costPrice || 0) * i.quantity, 0);
        await offlineManager.queueSale({
          businessId,
          userId: authUser.uid,
          items,
          paymentType: (saleData.paymentMethod || 'cash') as any,
          totalRevenue,
          totalCost,
          totalProfit: totalRevenue - totalCost,
          recordedBy: saleData.recordedBy || {
            uid: authUser.uid,
            email: authUser.email || '',
            displayName: authUser.displayName || staffName || 'Owner',
            role: userRole || 'Owner',
          },
        });
        showToast(tx('Sale saved offline. It will sync when you are back online.'));
        setIsProcessingSale(false);
        // clear cart if handlers exist
        try { setCart([]); } catch { /* ignore */ }
        return;
      }

      // Save sale — prefer shared API (service role), fall back to client Supabase
      let saleId = '';
      let saleRecordedViaApi = false;
      const idempotencyKey = crypto.randomUUID();
      try {
        const { getSupabase } = await import('@/lib/supabase');
        const supabase = getSupabase();
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (token) {
          const res = await fetch('/api/sales/record', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              businessId,
              products: (saleData.products || []).map((p: any) => ({
                productId: p.productId,
                name: p.name,
                price: p.price,
                costPrice: p.costPrice,
                quantity: p.quantity,
              })),
              total: saleData.totalRevenue || saleData.total || 0,
              paymentMethod: saleData.paymentMethod || 'cash',
              paymentBreakdown: saleData.paymentBreakdown,
              note: saleData.note || '',
              staffName: saleData.recordedBy?.displayName,
              staffRole: saleData.recordedBy?.role || 'Owner',
              staffId: saleData.recordedBy?.staffId || saleData.recordedBy?.uid,
              idempotencyKey,
              inventoryDeductionMode,
            }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(json.error || `Sale API ${res.status}`);
          saleId = json.saleId;
          saleRecordedViaApi = true;
        }
      } catch (apiErr) {
        console.warn('[RecordSale] API write failed, client fallback', apiErr);
        saleId = await sbAddDoc(`businesses/${saleBusinessId}/sales`, {
          ...saleData,
          id: crypto.randomUUID(),
        });
      }
      if (!saleId) {
        saleId = await sbAddDoc(`businesses/${saleBusinessId}/sales`, {
          ...saleData,
          id: crypto.randomUUID(),
        });
      }
      const saleRef = { id: saleId };

      // Create cash flow entry for the sale
      try {
        await sbAddDoc(`businesses/${saleBusinessId}/cashFlow`, {
          date: new Date().toISOString(),
          moneyIn: expectedCash,
          moneyOut: 0,
          category: 'Sale',
          description: `Sale #${saleRef.id.slice(-6)}`,
          saleId: saleRef.id,
          paymentMethod: paymentBreakdown.length === 1 ? paymentBreakdown[0].method : 'split',
          sourceLocation: sourceLocationName,
          createdAt: new Date().toISOString(),
        });
        console.log('✅ Cash flow entry created for sale');
      } catch (cashFlowError) {
        console.error('⚠️ Failed to create cash flow entry:', cashFlowError);
        // Don't fail the sale if cash flow entry fails
      }

      // Record audit trail for sale creation
      try {
        const { data: auditUserData } = await getSupabase().from('users').select('*').eq('id', authUser.uid).single();
        
        await sbAddDoc(`businesses/${saleBusinessId}/auditTrail`, {
          userId: authUser.uid,
          userName: staffName,
          userEmail: user.email || auditUserData?.email || '',
          action: 'create',
          entityType: 'sale',
          entityId: saleRef.id,
          entityName: `Sale #${saleRef.id.slice(-6)}`,
          previousValues: null,
          newValues: {
            products: cart.map(item => ({
              productId: item.id,
              name: item.name,
              quantity: item.qty,
              price: item.price,
              costPrice: item.costPrice,
            })),
            totalRevenue: subtotal,
            totalCost: cart.reduce((s, i) => s + i.costPrice * i.qty, 0),
            profit: profit,
            paymentMethod: payment,
            paymentBreakdown: paymentBreakdown,
            expectedCash,
            expectedBank,
            sourceLocation: sourceLocationName,
          },
          timestamp: new Date().toISOString(),
          ipAddress: null,
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        });
        console.log('✅ Audit trail recorded for sale');
      } catch (auditError) {
        console.error('⚠️ Failed to record audit trail:', auditError);
        // Don't fail the sale if audit fails
      }

      // Credit bank/POS/card and cash into wallet accounts so Cashflow total stays true
      try {
        const accountsRaw: any[] = await fetchDocs(`businesses/${saleBusinessId}/bankAccounts`);
        const accounts = (accountsRaw || []).filter(
          (a: any) => a.isActive !== false && a.active !== false
        );

        const resolveBankAccountId = () => {
          if (bankAccountId && accounts.some((a: any) => a.id === bankAccountId)) {
            return bankAccountId;
          }
          const pos =
            accounts.find((a: any) => a.isPosDefault || a.is_pos_default) ||
            accounts.find((a: any) => a.isDefault || a.isPrimary || a.is_default) ||
            accounts.find(
              (a: any) =>
                !/cash/i.test(String(a.accountName || a.name || '')) &&
                !/cash/i.test(String(a.bankName || ''))
            ) ||
            accounts[0];
          return pos?.id || null;
        };

        const isCashWallet = (a: any) => {
          const label = `${a.accountName || a.name || ''} ${a.bankName || ''} ${a.accountType || a.type || ''}`;
          return /cash|till|float|drawer|petty/i.test(label);
        };

        const findCashAccount = () => accounts.find((a: any) => isCashWallet(a));

        /** Never put cash sales on a bank/POS account — create Cash on hand if missing */
        const ensureCashAccount = async (): Promise<any | null> => {
          const existing = findCashAccount();
          if (existing?.id) return existing;
          try {
            const id = await sbAddDoc(`businesses/${saleBusinessId}/bankAccounts`, {
              accountName: 'Cash on hand',
              bankName: 'Cash',
              currentBalance: 0,
              isActive: true,
              isDefault: false,
              isPosDefault: false,
              accountType: 'cash',
              createdAt: new Date().toISOString(),
            });
            if (!id) return null;
            const doc = {
              id,
              accountName: 'Cash on hand',
              bankName: 'Cash',
              currentBalance: 0,
              isActive: true,
              accountType: 'cash',
            };
            accounts.push(doc);
            return doc;
          } catch (e) {
            console.error('Failed to create Cash on hand account', e);
            return null;
          }
        };

        // Bank / transfer / POS / card → POS default or selected bank (never a cash wallet)
        if (expectedBank > 0) {
          let targetId = resolveBankAccountId();
          // Prefer non-cash if resolved id is actually the cash till
          const resolved = accounts.find((a: any) => a.id === targetId);
          if (resolved && isCashWallet(resolved)) {
            const bankOnly = accounts.find((a: any) => !isCashWallet(a));
            targetId = bankOnly?.id || null;
          }
          const bankAccountDoc =
            (targetId && accounts.find((a: any) => a.id === targetId)) ||
            (targetId ? await fetchDoc(`businesses/${saleBusinessId}/bankAccounts`, targetId) : null);
          if (bankAccountDoc && targetId) {
            const currentBalance =
              Number(
                (bankAccountDoc as any).currentBalance ??
                  (bankAccountDoc as any).current_balance ??
                  0
              ) || 0;
            const newBal = currentBalance + expectedBank;
            await sbUpdateDoc(`businesses/${saleBusinessId}/bankAccounts`, targetId, {
              currentBalance: newBal,
            });
            await sbAddDoc(`businesses/${businessId}/bankTransactions`, {
              transactionNumber: `SALE-${Date.now()}`,
              bankAccountId: targetId,
              accountName:
                (bankAccountDoc as any).accountName || (bankAccountDoc as any).name || 'Bank',
              type: 'money_in',
              category: 'Sale',
              amount: expectedBank,
              balanceAfter: newBal,
              description: `Sale #${saleRef.id.slice(-6)} (bank/POS/transfer)`,
              saleId: saleRef.id,
              reference: saleRef.id,
              createdAt: new Date().toISOString(),
            });
          } else {
            console.warn('No bank/POS account to credit for sale', saleRef.id);
          }
        }

        // Cash → only Cash / till / float account (create if needed). Never bank/POS.
        if (expectedCash > 0) {
          const cashAccount = await ensureCashAccount();
          if (cashAccount?.id) {
            const fresh = await fetchDoc(
              `businesses/${businessId}/bankAccounts`,
              cashAccount.id
            );
            const currentBalance =
              Number(
                (fresh as any)?.currentBalance ??
                  (fresh as any)?.current_balance ??
                  cashAccount.currentBalance ??
                  0
              ) || 0;
            const newBal = currentBalance + expectedCash;
            await sbUpdateDoc(`businesses/${saleBusinessId}/bankAccounts`, cashAccount.id, {
              currentBalance: newBal,
            });
            await sbAddDoc(`businesses/${businessId}/bankTransactions`, {
              transactionNumber: `SALE-CASH-${Date.now()}`,
              bankAccountId: cashAccount.id,
              accountName: cashAccount.accountName || cashAccount.name || 'Cash on hand',
              type: 'money_in',
              category: 'Cash Sale',
              amount: expectedCash,
              balanceAfter: newBal,
              description: `Cash sale #${saleRef.id.slice(-6)}`,
              saleId: saleRef.id,
              reference: saleRef.id,
              createdAt: new Date().toISOString(),
            });
          } else {
            console.warn('No cash account to credit for sale', saleRef.id);
          }
        }
      } catch (error) {
        console.error('Error updating cash/bank balances for sale:', error);
      }

      // Create invoice for warehouse release mode
      if (inventoryDeductionMode === 'warehouse') {
        const invoiceNumber = `INV-${Date.now().toString().slice(-8)}`;
        const invoiceData = {
          invoiceNumber,
          saleId: saleRef.id,
          customerName: note ? note.split('\n')[0] : 'Walk-in Customer',
          customerPhone: '',
          items: cart.map(item => ({
            productId: item.id.toString(),
            name: item.name,
            quantity: item.qty,
            price: item.price,
            total: item.price * item.qty,
          })),
          totalAmount: subtotal,
          sourceLocation: sourceLocationName,
          sourceLocationId: sourceLocation,
          status: 'pending',
          createdAt: new Date(),
          pickupStatus: 'pending',
          pickupWarehouse: sourceLocationName,
          recordedBy: {
            uid: authUser.uid,
            email: authUser.email,
            displayName: staffName,
            role: userRole,
            staffId: staffId,
          },
        };

        await sbAddDoc(`businesses/${businessId}/invoices`, invoiceData);
      }

      // Stock is deducted exactly once: by /api/sales/record when it
      // recorded the sale, otherwise here on the client-fallback path.
      // (This previously deducted up to three times per sale.)
      if (inventoryDeductionMode === 'immediate') {
      // Update product stock sequentially (no true atomicity on client, best-effort)
      for (const item of cart) {
        try {
          const productData = await fetchDoc(`businesses/${saleBusinessId}/products`, item.id.toString());
          
          if (productData) {
            const currentStock = (productData as any).stock || (productData as any).stock_level || (productData as any).quantity || 0;
            
            if (!saleRecordedViaApi && currentStock < item.qty) {
              throw new Error(`Insufficient stock for ${item.name}. Only ${currentStock} available.`);
            }

            const newStock = saleRecordedViaApi
              ? currentStock
              : Math.max(0, currentStock - item.qty);
            
            // Update stockByLocation - use dynamic locations
            const stockByLocation = (productData as any).stockByLocation || {};
            
            // Only deduct from location if sourceLocation is specified and exists
            if (!saleRecordedViaApi && sourceLocation && stockByLocation[sourceLocation] !== undefined) {
              const currentLocationStock = stockByLocation[sourceLocation] || 0;
              
              // Double-check location stock availability
              if (currentLocationStock < item.qty) {
                throw new Error(`Insufficient stock at ${sourceLocationName} for ${item.name}. Only ${currentLocationStock} available.`);
              }
              
              const newLocationStock = Math.max(0, currentLocationStock - item.qty);
              stockByLocation[sourceLocation] = newLocationStock;
            }
            
            await sbUpdateDoc(`businesses/${saleBusinessId}/products`, item.id.toString(), {
              stock: newStock,
              stockByLocation: stockByLocation,
              lastSaleLocation: sourceLocation,
              lastSaleLocationName: sourceLocationName,
              lastSaleDate: new Date().toISOString(),
              unitsSold30d: ((productData as any).unitsSold30d || 0) + item.qty,
              totalSalesCount: ((productData as any).totalSalesCount || 0) + item.qty,
              lastSalePrice: item.price,
            });
          }
        } catch (err) {
          console.error(`Failed to update stock for ${item.name}:`, err);
          throw err; // Re-throw to abort sale
        }
      }

      // Check for low stock items and send alert
      try {
        // Check if low stock notifications are enabled
        const { data: ownerDoc } = await getSupabase().from('users').select('*').eq('id', authUser.uid).single();
        const emailPrefs = ownerDoc?.emailPreferences || ownerDoc?.email_preferences;
        const businessName = ownerDoc?.businessName || ownerDoc?.business_name || 'Your Business';
        const ownerEmail = user.email;
        const ownerName = ownerDoc?.fullName || ownerDoc?.full_name || ownerDoc?.displayName || ownerDoc?.display_name || 'Business Owner';
        
        if (emailPrefs?.lowStock !== false) {
          const lowStockItems: Array<{ name: string; stock: number; threshold: number }> = [];
          for (const item of cart) {
            const productData = await fetchDoc(`businesses/${saleBusinessId}/products`, item.id.toString());
            
            if (productData) {
              const stock = (productData as any).stock || (productData as any).stock_level || 0;
              const threshold = (productData as any).lowStockThreshold || 10;
              
              if (stock <= threshold) {
                lowStockItems.push({
                  name: (productData as any).name || item.name,
                  stock,
                  threshold,
                });
              }
            }
          }

          // Send low stock alert if any items are below threshold
          if (lowStockItems.length > 0) {
            try {
              await notifyLowStock({
                names: lowStockItems.map((i) => i.name),
                count: lowStockItems.length,
              });
            } catch { /* non-blocking */ }

            if (ownerEmail) {
              await BrevoService.sendLowStockAlertEmail(
                ownerEmail,
                businessName,
                lowStockItems
              );
              console.log('Low stock alert email sent');
            }
          }
        }

        // Check if this is the first sale and send celebration email
        if (emailPrefs?.firstSale !== false && ownerEmail) {
          const recentSales = await fetchDocs(`businesses/${businessId}/sales`, {
            orderBy: { field: 'created_at', ascending: false },
            limit: 2,
          });
          
          // If this is the first sale (recentSales size is 1, which is the sale we just created)
          if (recentSales.length === 1) {
          await sendFirstSaleCelebrationEmail({
            email: ownerEmail,
            name: ownerName,
            businessName,
            saleAmount: subtotal,
            productName: cart.length > 0 ? cart[0].name : 'First Sale',
            currency: currencyCode,
          });
            console.log('First sale celebration email sent');
          }
        }
      } catch (emailError) {
        console.error('Failed to send email notifications:', emailError);
        // Don't fail the sale if email fails
      }
      }

      // If credit payment is used, create credit transaction
      const creditPayment = paymentBreakdown.find(pb => pb.method === 'credit');
      if (creditPayment && creditPayment.amount > 0) {
        let customerId = selectedCreditCustomer;

        // If no customer selected, create a new one
        if (!customerId && creditCustomerName) {
          const newCustomerId = crypto.randomUUID();
          await sbAddDoc(`businesses/${businessId}/credit_customers`, {
            id: newCustomerId,
            name: creditCustomerName,
            phone: creditCustomerPhone,
            email: '',
            address: '',
            businessType: 'individual',
            notes: '',
            totalCreditLimit: null,
            currentBalance: creditPayment.amount,
            isRegularCustomer: false,
            createdAt: new Date().toISOString(),
          });
          customerId = newCustomerId;
        }

        if (customerId) {
          // Require due date for credit sales
          if (!creditDueDate) {
            showToast(tx('Please specify a due date for credit sales'));
            setIsProcessingSale(false);
            return;
          }

          // Parse date string as local time (not UTC) to avoid timezone issues
          const [year, month, day] = creditDueDate.split('-').map(Number);
          const dueDate = new Date(year, month - 1, day);

          // Create credit transaction
          await sbAddDoc(`businesses/${businessId}/credit_transactions`, {
            customerId,
            customerName: creditCustomerName || (selectedCreditCustomer ? creditCustomers.find(c => c.id === customerId)?.name : null) || 'Unknown',
            saleId: saleRef.id,
            amount: creditPayment.amount,
            originalAmount: creditPayment.amount,
            status: 'pending',
            dueDate,
            issuedDate: new Date(),
            paidAmount: 0,
            remainingAmount: creditPayment.amount,
            paymentHistory: [],
            notes: note,
            reminderSent: false,
            reminderCount: 0,
            products: cart.map(item => ({
              name: item.name,
              quantity: item.qty,
              price: item.price,
            })),
            branchId: null,
            recordedBy: authUser.uid,
            recordedByName: staffName,
          });

          // Update customer balance
          await sbUpdateDoc(`businesses/${businessId}/credit_customers`, customerId, {
            currentBalance: (creditCustomers.find(c => c.id === customerId)?.currentBalance || 0) + creditPayment.amount,
          });

          showToast(tx('Credit sale recorded successfully'));
        }
      }

      // Check for low stock items and send alert
      try {
        // Check if low stock notifications are enabled
        const { data: ownerDoc2 } = await getSupabase().from('users').select('*').eq('id', authUser.uid).single();
        const emailPrefs2 = ownerDoc2?.emailPreferences || ownerDoc2?.email_preferences;
        
        if (emailPrefs2?.lowStock !== false) {
          const lowStockItems: Array<{ name: string; stock: number; threshold: number }> = [];
          for (const item of cart) {
            const productData = await fetchDoc(`businesses/${businessId}/products`, item.id.toString());
            
            if (productData) {
              const stock = (productData as any).stock || (productData as any).stock_level || 0;
              const threshold = (productData as any).lowStockThreshold || 10;
              
              if (stock <= threshold) {
                lowStockItems.push({
                  name: (productData as any).name || item.name,
                  stock,
                  threshold,
                });
              }
            }
          }

          // Send low stock alert if any items are below threshold
          if (lowStockItems.length > 0) {
            const businessName2 = ownerDoc2?.businessName || ownerDoc2?.business_name || 'Your Business';
            const ownerEmail2 = user.email;
            
            if (ownerEmail2) {
              await BrevoService.sendLowStockAlertEmail(
                ownerEmail2,
                businessName2,
                lowStockItems
              );
              console.log('Low stock alert email sent');
            }
          }
        }
      } catch (emailError) {
        console.error('Failed to send low stock alert:', emailError);
        // Don't fail the sale if email fails
      }

      // If recorded by staff, update staff's revenue and transaction counts
      if (userRole === 'Staff' && staffId) {
        try {
          const staffData = await fetchDoc(`businesses/${businessId}/staff`, authUser.uid);
          
          if (staffData) {
            const currentRevenue = (staffData as any).revenue || 0;
            const currentTransactions = (staffData as any).transactions || 0;
            
            await sbUpdateDoc(`businesses/${businessId}/staff`, authUser.uid, {
              revenue: currentRevenue + subtotal,
              transactions: currentTransactions + 1,
              lastSaleAt: new Date().toISOString(),
            });
          }
        } catch (err) {
          console.error('Error updating staff stats:', err);
        }
      }

      showToast(`${t('sale.saleComplete')} - ${formatMoney(subtotal)}`);

      // Device notification
      try {
        await notifySale({
          amountLabel: formatMoney(subtotal),
          saleId: saleRef.id,
          byStaff: userRole === 'Staff',
          staffName: staffName || undefined,
        });
      } catch { /* non-blocking */ }
      
      // Fetch business data for receipt
      let businessName = 'Business';
      let businessAddress = '';
      let businessPhone = '';
      
      try {
        const { data: bizDoc } = await getSupabase().from('businesses').select('*').eq('id', businessId).single();
        if (bizDoc) {
          businessName = bizDoc.businessName || bizDoc.business_name || 'Business';
          businessAddress = bizDoc.address || '';
          businessPhone = bizDoc.phone || '';
        }
      } catch (error) {
        console.error('Error fetching business data:', error);
      }
      
      // Prepare receipt data for all categories
      const receiptData = {
        businessName,
        businessAddress,
        businessPhone,
        saleNumber: `SALE-${Date.now().toString().slice(-8)}`,
        date: new Date().toLocaleDateString(),
        items: cart.map(item => ({
          name: item.name,
          quantity: item.qty,
          price: item.price,
          total: item.price * item.qty,
        })),
        subtotal: subtotal,
        amountPaid: paymentBreakdown.reduce((sum, pb) => sum + pb.amount, 0),
        outstandingBalance: subtotal - paymentBreakdown.reduce((sum, pb) => sum + pb.amount, 0),
        paymentMethod: paymentBreakdown.length === 1 ? paymentBreakdown[0].method : 'split',
        sourceLocation: sourceLocationName,
        logoUrl: businessLogo,
        theme: receiptTheme,
      };

      setLastSaleData(receiptData);
      setShowReceipt(true);
      
      clearCart();
      setPaymentBreakdown([]);
      
      // Refresh products to show updated stock quantities
      await refreshProducts();
      
      // Clear credit fields
      setSelectedCreditCustomer('');
      setCreditCustomerName('');
      setCreditCustomerPhone('');
      setCreditDueDate('');
      
      // Don't navigate away - show receipt first
      // navigateTo('home');
    } catch (error) {
      console.error('Error saving sale:', error);
      showToast(tx('Failed to save sale. Please try again.'));
    } finally {
      setIsProcessingSale(false);
    }
  }

  if (!isMounted) {
    return null;
  }

  // Recalculate for render (cart may have changed)
  const renderSubtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const renderDiscount = discountType === 'percentage' 
    ? (discountValue > 0 ? (renderSubtotal * discountValue) / 100 : 0)
    : discountValue;
  const renderFinalTotal = renderSubtotal - renderDiscount;
  const renderProfit = cart.reduce((s, i) => s + (i.price - i.costPrice) * i.qty, 0) - renderDiscount;

  return (
    <div className={styles.wrapper}>
      <div className={`${styles.pageHeader} ${styles.pageHeaderV2}`}>
        <div>
          <div className={styles.eyebrow}>{tx('Checkout')}</div>
          <h2 className={styles.pageTitle}>{t('sale.title')}</h2>
          <p className={styles.pageDesc}>{t('sale.subtitle')}</p>
        </div>
        <Button variant="subtle" onClick={() => navigateTo('home')}>← {t('common.back')}</Button>
      </div>

      <div className={styles.layout}>
        {/* Section 1 — product picker (always above checkout on mobile; left on desktop) */}
        <section className={styles.left} aria-label={tx('Product picker')}>
          <Card style={{ marginBottom: 12 }}>
            <CardHeader
              action={<span className={styles.selCount}>{cart.length} {t('sale.quantity')}</span>}
            >
              <CardIcon bg="var(--green-bg)">
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth={2}>
                  <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/>
                </svg>
              </CardIcon>
              {t('sale.selectProducts')}
            </CardHeader>

            {/* Search */}
            <div className={styles.search}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                type="text"
                placeholder={t('common.search')}
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            <div className={styles.productGrid}>
              {loading ? (
                <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '40px 20px', color: 'var(--text-3)' }}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ width: 32, height: 32, margin: '0 auto 12px', animation: 'spin 1s linear infinite' }}>
                    <circle cx="12" cy="12" r="10" strokeOpacity="0.25"/>
                    <path d="M12 2a10 10 0 0110 10" strokeLinecap="round"/>
                  </svg>
                  {t('common.loading')}
                </div>
              ) : filtered.length === 0 ? (
                <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '40px 20px', color: 'var(--text-3)' }}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ width: 48, height: 48, margin: '0 auto 12px', opacity: 0.3 }}>
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                  {search ? (
                    <div>
                      <div style={{ fontWeight: 600, marginBottom: '4px' }}>{t('sale.noProductsFound')}</div>
                      <div style={{ fontSize: '0.8rem' }}>{t('sale.tryDifferentSearch')}</div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ fontWeight: 600, marginBottom: '4px' }}>{t('sale.noProducts')}</div>
                      <div style={{ fontSize: '0.8rem', marginBottom: '12px' }}>{t('sale.addProductsFirst')}</div>
                      <Button onClick={() => navigateTo('add-product')}>+ {tx('Add your first product')}</Button>
                    </div>
                  )}
                </div>
              ) : (
                filtered.map(p => {
                  const inCart = cart.find(i => i.id === p.id);
                  return (
                    <div
                      key={p.id}
                      className={[styles.productCard, inCart ? styles.productSelected : ''].join(' ')}
                      onClick={() => addToCart(p)}
                    >
                      {p.imageUrl ? (
                        <img src={p.imageUrl} alt={p.name} className={styles.productImage} />
                      ) : (
                        <div className={styles.productEmoji}>{p.emoji}</div>
                      )}
                      <div className={styles.productName}>{p.name}</div>
                      <div className={styles.productPrice}>{formatMoney(p.price)}</div>
                      <div className={styles.productStock}>
                        {(() => {
                          const locationStock = showStockSource && sourceLocation && p.stockByLocation
                            ? (p.stockByLocation[sourceLocation as keyof typeof p.stockByLocation] || 0)
                            : p.stock;
                          if (locationStock <= 5) {
                            return <span className={styles.lowStock}>Only {locationStock} {t('sale.quantity')}</span>;
                          }
                          return <span>{locationStock} {t('sale.quantity')} {t('product.inStock')}</span>;
                        })()}
                      </div>
                      {inCart && (
                        <div className={styles.productQtyBadge}>{inCart.qty}</div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          {/* Custom item toggle button */}
          <Button 
            variant="ghost" 
            fullWidth 
            onClick={() => setShowCustomItem(!showCustomItem)}
            style={{ marginBottom: showCustomItem ? 0 : 14 }}
          >
            {showCustomItem ? `− ${tx('Hide Custom Item')}` : `+ ${tx('Add Custom Item')}`}
          </Button>

          {/* Custom item */}
          {showCustomItem && (
            <Card>
              <CardHeader>
                <CardIcon bg="var(--amber-bg)">
                  <svg viewBox="0 0 24 24" fill="none" stroke="var(--amber)" strokeWidth={2}>
                    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                  </svg>
                </CardIcon>
                {t('sale.addCustomItem')}
              </CardHeader>
              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>{t('product.name')}</label>
                  <input className={styles.formInput} placeholder={t('product.name')} value={customName} onChange={e => setCustomName(e.target.value)} />
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>{t('sale.quantity')}</label>
                  <input className={styles.formInput} type="number" min={1} placeholder="1" value={customQty} onChange={e => setCustomQty(e.target.value)} />
                </div>
              </div>
              <div className={styles.formRow} style={{ marginTop: 9 }}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>{t('product.sellingPrice')} ({currencyCode})</label>
                  <div className={styles.inputPrefix}>
                    <span className={styles.prefix}>{currencyCode === 'NGN' ? '₦' : currencyCode + ' '}</span>
                    <input className={styles.formInput} type="number" placeholder="0" value={customPrice} onChange={e => setCustomPrice(e.target.value)} />
                  </div>
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>{t('product.costPrice')} ({currencyCode})</label>
                  <div className={styles.inputPrefix}>
                    <span className={styles.prefix}>{currencyCode === 'NGN' ? '₦' : currencyCode + ' '}</span>
                    <input className={styles.formInput} type="number" placeholder="0" value={customCost} onChange={e => setCustomCost(e.target.value)} />
                  </div>
                </div>
              </div>
              <Button variant="ghost" fullWidth style={{ marginTop: 11 }} onClick={addCustom}>
                + {t('sale.addToCart')}
              </Button>
            </Card>
          )}
        </section>

        {/* Section 2 — cart & checkout (below products on mobile; right column on desktop) */}
        <section className={styles.right} aria-label={tx('Checkout')}>
          <Card>
            <CardHeader action={<Button variant="danger" size="xs" onClick={clearCart}>{tx('Clear')}</Button>}>
              <CardIcon bg="var(--purple-lt)">
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--purple)" strokeWidth={2}>
                  <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
                  <path d="M1 1h4l2.68 13.39a2 2 0 001.99 1.61h9.72a2 2 0 001.99-1.61L23 6H6"/>
                </svg>
              </CardIcon>
              {t('sale.cart')}
            </CardHeader>

            {/* Cart items */}
            <div className={styles.cartItems}>
              {cart.length === 0 ? (
                <div className={styles.cartEmpty}>{t('sale.emptyCart')}</div>
              ) : (
                cart.map(item => (
                  <div key={item.id} className={styles.cartItem}>
                    <span className={styles.cartEmoji}>{item.emoji}</span>
                    <div className={styles.cartInfo}>
                      <div className={styles.cartName}>{item.name}</div>
                      <div className={styles.cartPrice}>{formatMoney(item.price * item.qty)}</div>
                      {showStockSource && sourceLocation && (
                        <div className={styles.cartSource}>
                          {tx('Source:')} {stockLocations.find(loc => loc.id === sourceLocation)?.name || tx('Main Store')}
                        </div>
                      )}
                    </div>
                    <div className={styles.cartQtyControl}>
                      <button onClick={() => updateQty(item.id, -1)}>−</button>
                      <span>{item.qty}</span>
                      <button onClick={() => updateQty(item.id, 1)}>+</button>
                    </div>
                    <button className={styles.cartRemove} onClick={() => removeItem(item.id)}>×</button>
                  </div>
                ))
              )}
            </div>

      {/* Totals */}
      {cart.length > 0 && (
        <div className={styles.totals}>
          <div className={styles.totalRow}>
            <span>{t('sale.subtotal')}</span><span>{formatMoney(renderSubtotal)}</span>
          </div>

          {/* Discount Section */}
          <div className={styles.discountSection}>
            <div className={styles.discountRow}>
              <span>{tx('Discount:')}</span>
              <select
                className={styles.discountSelect}
                value={discountType}
                onChange={(e) => {
                  setDiscountType(e.target.value as 'fixed' | 'percentage');
                  setDiscountValue(0);
                }}
              >
                <option value="fixed">{tx('Fixed Amount')}</option>
                <option value="percentage">{tx('Percentage (%)')}</option>
              </select>
            </div>
            <div className={styles.discountInputRow}>
              <input
                type="number"
                className={styles.discountInput}
                value={discountValue}
                onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                placeholder="0"
                min={0}
                max={discountType === 'percentage' ? 100 : renderSubtotal}
              />
              <span className={styles.discountLabel}>
                {discountType === 'percentage' ? '%' : currencyCode}
              </span>
            </div>
            {renderDiscount > 0 && (
              <div className={styles.discountAmount}>
                Discount Amount: -{formatMoney(renderDiscount)}
              </div>
            )}
          </div>

          <div className={[styles.totalRow, styles.totalMain].join(' ')}>
            <span>{t('sale.grandTotal')}</span><span>{formatMoney(renderFinalTotal)}</span>
          </div>
          <div className={[styles.totalRow, styles.totalProfit].join(' ')}>
            <span>{t('sale.profit')}</span><span>{formatMoney(renderProfit)}</span>
          </div>
        </div>
      )}

            {/* Source Location Selection - Only show for retail/wholesale or pro users with multiple branches */}
            {cart.length > 0 && showStockSource && (
              <div className={styles.sourceLocationSection}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>{tx('Stock Source')}</label>
                  <select
                    className={styles.formInput}
                    value={sourceLocation}
                    onChange={e => setSourceLocation(e.target.value)}
                  >
                    {stockLocations.map(location => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                  </select>
                  <div className={styles.formHint}>{tx('Select where stock is being deducted from')}</div>
                </div>
              </div>
            )}

      {/* Optional customer — any business can attach a sale to a customer */}
      {cart.length > 0 && (
        <div className={styles.customerSection}>
          <div className={styles.customerLabel}>{tx('Customer')} <span className={styles.optionalTag}>{tx('Optional')}</span></div>
          <p className={styles.customerHint}>{tx('Attach this sale to a customer for history and credit tracking. Leave blank for walk-in.')}</p>
          
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>{tx('Select Existing Customer')}</label>
            <select 
              className={styles.formInput}
              value={selectedCustomer}
              onChange={(e) => {
                setSelectedCustomer(e.target.value);
                if (e.target.value) {
                  setShowNewCustomer(false);
                }
              }}
            >
              <option value="">{tx('-- Select Customer (Optional) --')}</option>
              {creditCustomers.map(customer => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} {customer.currentBalance > 0 ? `(Balance: ${formatMoney(customer.currentBalance)})` : ''}
                </option>
              ))}
            </select>
          </div>

          {!selectedCustomer && showNewCustomer && (
            <>
              <div className={styles.creditDivider}>{tx('OR')}</div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>{tx('Customer Name')}</label>
                <input 
                  className={styles.formInput}
                  placeholder={tx('Enter customer name')}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>{tx('Phone Number')}</label>
                <input 
                  className={styles.formInput}
                  placeholder={tx('Enter phone number')}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
            </>
          )}
          
          {!selectedCustomer && (
            <button 
              type="button"
              className={styles.addNewCustomerBtn}
              onClick={() => setShowNewCustomer(!showNewCustomer)}
            >
              {showNewCustomer ? `− ${tx('Hide New Customer Form')}` : `+ ${tx('Add New Customer')}`}
            </button>
          )}
          
          {selectedCustomer && (
            <div className={styles.selectedCustomerInfo}>
              <span>{tx('Selected:')} {creditCustomers.find(c => c.id === selectedCustomer)?.name}</span>
              <button 
                type="button"
                className={styles.clearCustomerBtn}
                onClick={() => setSelectedCustomer('')}
              >{tx('Clear')}</button>
            </div>
          )}
        </div>
      )}

      {/* Payment method — include credit; multi-select = split */}
      <div className={styles.paymentSection}>
        <div className={styles.paymentLabel}>{t('sale.paymentMethod')}</div>
        <p className={styles.paymentHint}>{tx('Tap one or more methods. Amounts must add up to the total. Use')} <strong>{tx('Credit')}</strong> {tx('for pay-later sales.')}</p>

        {/* Credit Customer Selection - Show only when credit is selected */}
        {paymentBreakdown.some(pb => pb.method === 'credit') && (
                <div className={styles.creditSection}>
                  <div className={styles.creditLabel}>{tx('Credit Customer Details')}</div>
                  
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>{tx('Select Existing Customer')}</label>
                    <select 
                      className={styles.formInput}
                      value={selectedCreditCustomer}
                      onChange={e => {
                        setSelectedCreditCustomer(e.target.value);
                        const customer = creditCustomers.find(c => c.id === e.target.value);
                        if (customer) {
                          setCreditCustomerName(customer.name);
                          setCreditCustomerPhone(customer.phone || '');
                        }
                      }}
                    >
                      <option value="">{tx('-- Select Customer --')}</option>
                      {creditCustomers.map(customer => (
                        <option key={customer.id} value={customer.id}>
                          {customer.name} {customer.currentBalance > 0 ? `(Balance: ${formatMoney(customer.currentBalance)})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!selectedCreditCustomer && (
                    <>
                      <div className={styles.creditDivider}>{tx('OR')}</div>
                      <div className={styles.formGroup}>
                        <label className={styles.formLabel}>{tx('New Customer Name *')}</label>
                        <input 
                          className={styles.formInput}
                          placeholder={tx('Enter customer name')}
                          value={creditCustomerName}
                          onChange={e => setCreditCustomerName(e.target.value)}
                        />
                      </div>
                      <div className={styles.formGroup}>
                        <label className={styles.formLabel}>{tx('Phone Number')}</label>
                        <input 
                          className={styles.formInput}
                          placeholder={tx('Enter phone number')}
                          value={creditCustomerPhone}
                          onChange={e => setCreditCustomerPhone(e.target.value)}
                        />
                      </div>
                    </>
                  )}

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>{tx('Due Date')}</label>
                    <input 
                      className={styles.formInput}
                      type="date"
                      value={creditDueDate}
                      onChange={e => setCreditDueDate(e.target.value)}
                      min={new Date().toISOString().split('T')[0]}
                    />
                    <div className={styles.formHint}>{tx('Default: 7 days from today')}</div>
                  </div>
                </div>
              )}

              <div className={styles.paymentGrid}>
                {PAYMENT_METHODS.map(pm => {
                  const paymentBreakdownItem = paymentBreakdown.find(pb => pb.method === pm.id);
                  const amount = paymentBreakdownItem?.amount || 0;
                  const isActive = paymentBreakdownItem !== undefined;
                  return (
                    <div key={pm.id} className={styles.paymentMethodCard}>
                      <button
                        className={[styles.payMethod, isActive ? styles.payActive : ''].join(' ')}
                        onClick={() => {
                          if (!isActive) {
                            // Auto-fill with finalTotal if this will be the only payment method
                            const autoAmount = paymentBreakdown.length === 0 ? finalTotal : 0;
                            setPaymentBreakdown(prev => [...prev, { method: pm.id as PaymentMethod, amount: autoAmount }]);
                          } else {
                            setPaymentBreakdown(prev => prev.filter(pb => pb.method !== pm.id));
                          }
                        }}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} width={16} height={16}>
                          <path d={pm.icon}/>
                        </svg>
                        <div className={styles.payLabel}>{tx(pm.label)}</div>
                      </button>
                      {isActive && (
                        <input
                          type="number"
                          className={styles.paymentAmountInput}
                          value={amount || ''}
                          onChange={(e) => {
                            const value = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                            setPaymentBreakdown(prev => prev.map(pb => pb.method === pm.id ? { ...pb, amount: value } : pb));
                          }}
                          placeholder={tx('Amount')}
                          min="0"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <div className={styles.paymentTotal}>
                <span>{tx('Total:')} {formatMoney(paymentBreakdown.reduce((sum, pb) => sum + pb.amount, 0))}</span>
                {paymentBreakdown.reduce((sum, pb) => sum + pb.amount, 0) !== finalTotal && (
                  <span className={styles.paymentWarning}>
                    {paymentBreakdown.reduce((sum, pb) => sum + pb.amount, 0) < finalTotal ? 
                      tx('Missing {amount}', { amount: formatMoney(finalTotal - paymentBreakdown.reduce((sum, pb) => sum + pb.amount, 0)) }) : 
                      tx('Over by {amount}', { amount: formatMoney(paymentBreakdown.reduce((sum, pb) => sum + pb.amount, 0) - finalTotal) })
                    }
                  </span>
                )}
              </div>
            </div>

            {/* Note */}
            <div className={styles.formGroup} style={{ marginBottom: 9 }}>
              <label className={styles.formLabel}>{t('sale.note')} ({t('common.optional')})</label>
              <input className={styles.formInput} placeholder={t('sale.note')} value={note} onChange={e => setNote(e.target.value)} />
            </div>

            {showMoniepointPanel && businessId && (
              <MoniepointSalePanel
                businessId={businessId}
                total={finalTotal}
                products={cart.map(item => ({
                  productId: String(item.id),
                  name: item.name,
                  price: item.price,
                  costPrice: item.costPrice || 0,
                  quantity: item.qty,
                }))}
                note={note}
                staffName={(user as any)?.name || undefined}
                onApproved={() => {
                  setShowMoniepointPanel(false);
                  setCart([]);
                  setPaymentBreakdown([]);
                  setNote('');
                  showToast(tx('Moniepoint payment received — sale recorded'));
                  refreshProducts();
                }}
                onCancel={() => setShowMoniepointPanel(false)}
              />
            )}

            {/* Actions */}
            <div className={styles.saleActions}>
              <Button variant="subtle" style={{ flex: 1 }}>{t('sale.saveDraft')}</Button>
              <Button 
                variant="primary" 
                size="lg" 
                style={{ flex: 2 }} 
                onClick={confirmSale}
                disabled={isProcessingSale || cart.length === 0}
              >
                {isProcessingSale ? (
                  <>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ width: 16, height: 16, marginRight: 8, animation: 'spin 1s linear infinite' }}>
                      <circle cx="12" cy="12" r="10" strokeOpacity="0.25"/>
                      <path d="M12 2a10 10 0 0110 10" strokeLinecap="round"/>
                    </svg>
                    Processing...
                  </>
                ) : (
                  <>{t('sale.completeSale')} ✓</>
                )}
              </Button>
            </div>
          </Card>
        </section>
      </div>

      {/* Receipt Modal */}
      {showReceipt && lastSaleData && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
        }}>
          <div style={{
            background: 'white',
            borderRadius: '12px',
            maxWidth: '500px',
            maxHeight: '90vh',
            overflow: 'auto',
            padding: '24px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>{tx('Receipt')}</h3>
              <button
                onClick={() => {
                  setShowReceipt(false);
                  navigateTo('home');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '24px',
                  cursor: 'pointer',
                  color: '#666',
                }}
              >
                ×
              </button>
            </div>
            <ReceiptGenerator 
              receiptData={lastSaleData} 
              onClose={() => {
                setShowReceipt(false);
                navigateTo('home');
              }}
              isWholesale={businessCategory.includes('wholesale') || businessCategory.includes('distributor')}
              receiptType={receiptType || 'supermarket'}
            />
            <div style={{ display: 'flex', gap: '12px', marginTop: '16px' }}>
              <Button
                variant="primary"
                onClick={() => window.print()}
                style={{ flex: 1 }}
              >{tx('Print Receipt')}</Button>
              <Button
                variant="subtle"
                onClick={() => {
                  setShowReceipt(false);
                  navigateTo('home');
                }}
                style={{ flex: 1 }}
              >{tx('Done')}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const PAYMENT_METHODS = [
  { id: 'cash',     label: 'Cash',     icon: 'M2 6h20a2 2 0 012 2v12a2 2 0 01-2 2H2a2 2 0 01-2-2V8a2 2 0 012-2zM2 10h20' },
  { id: 'transfer', label: 'Transfer', icon: 'M5 2h14a2 2 0 012 2v20a2 2 0 01-2 2H5a2 2 0 01-2-2V4a2 2 0 012-2zM12 18h.01' },
  { id: 'moniepoint_pos', label: 'Moniepoint POS', icon: 'M1 4h22v16a2 2 0 01-2 2H3a2 2 0 01-2-2V4zM1 10h22' },
  { id: 'pos',      label: 'POS',      icon: 'M1 4h22v16a2 2 0 01-2 2H3a2 2 0 01-2-2V4zM1 10h22' },
  { id: 'credit',   label: 'Credit',   icon: 'M12 2a10 10 0 100 20 10 10 0 000-20zM8 12h8M12 8v8' },
];
