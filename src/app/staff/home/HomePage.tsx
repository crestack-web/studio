'use client';

/**
 * Counter home — Busmo Smart Counter.
 * Same data hooks as before (today's sales, products, recent sales);
 * presentation only. MO insights are derived from that real data —
 * no invented target, score or notices.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { fetchTodaysSales, fetchRecentSales, fetchProducts } from './services/dataService';
import type { Permissions, PageId } from './types';
import { formatCurrency } from '@/lib/currency';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import { BusmoOneUpsell, CounterLoading } from './components/SmartCounter';
import {
  ShoppingCart,
  Package,
  History,
  Calendar,
  MessageSquare,
  Users,
  PackagePlus,
  Calculator,
  Undo2,
  Receipt,
  Lock,
} from 'lucide-react';

interface HomePageProps {
  greeting: string;
  salesTotal: number;
  transactions: number;
  itemsSold: number;
  permissions: Permissions;
  shiftElapsed: string;
  onNav: (p: PageId) => void;
  onToast: (msg: string) => void;
  staffId?: string;
  /** Required — scopes all data to the owner business that added this staff */
  businessId: string;
  currency?: string;
}

const avgSale = (total: number, txns: number, currency: string) =>
  txns > 0
    ? formatCurrency(Math.round(total / txns), currency)
    : formatCurrency(0, currency);

interface QuickAction {
  permKey: keyof Permissions | null;
  page: PageId;
  /** English source string, translated at render */
  label: string;
  sub: string;
  prime?: boolean;
  icon: React.ReactNode;
}

const PRIMARY_ACTIONS: QuickAction[] = [
  { permKey: 'sale', page: 'sale', label: 'Record Sale', sub: 'Start a sale', prime: true, icon: <ShoppingCart aria-hidden /> },
  { permKey: 'inv', page: 'inv', label: 'Check Stock', sub: 'What is on the shelf', icon: <Package aria-hidden /> },
  { permKey: 'customers', page: 'customers', label: 'Customers', sub: 'Credit and balances', icon: <Users aria-hidden /> },
  { permKey: 'expenses', page: 'expenses', label: 'Expense', sub: 'Petty cash spends', icon: <Receipt aria-hidden /> },
];

const MORE_ACTIONS: QuickAction[] = [
  { permKey: 'receive', page: 'receive', label: 'Receive Stock', sub: '', icon: <PackagePlus size={18} aria-hidden /> },
  { permKey: 'returns', page: 'returns', label: 'Returns', sub: '', icon: <Undo2 size={18} aria-hidden /> },
  { permKey: 'shift', page: 'shift', label: 'Shift Close', sub: '', icon: <Calculator size={18} aria-hidden /> },
  { permKey: 'hist', page: 'hist', label: 'Sale History', sub: '', icon: <History size={18} aria-hidden /> },
  { permKey: 'atd', page: 'atd', label: 'Clock In/Out', sub: '', icon: <Calendar size={18} aria-hidden /> },
  { permKey: 'msg', page: 'msg', label: 'Message Owner', sub: '', icon: <MessageSquare size={18} aria-hidden /> },
];

const PERM_LABELS: Array<{ key: keyof Permissions; label: string }> = [
  { key: 'sale', label: 'Record Sales' },
  { key: 'inv', label: 'View Inventory' },
  { key: 'hist', label: 'Sale History' },
  { key: 'atd', label: 'Attendance' },
  { key: 'msg', label: 'Messages' },
  { key: 'customers', label: 'Customers' },
  { key: 'credit', label: 'Credit' },
  { key: 'returns', label: 'Returns' },
  { key: 'receive', label: 'Receive stock' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'shift', label: 'Shift close' },
  { key: 'expiry', label: 'Expiry' },
  { key: 'production', label: 'Production' },
  { key: 'menu', label: 'Menu' },
  { key: 'transfers', label: 'Transfers' },
];

export const HomePage: React.FC<HomePageProps> = ({
  greeting,
  salesTotal: propSalesTotal,
  transactions: propTransactions,
  itemsSold: propItemsSold,
  permissions,
  shiftElapsed,
  onNav,
  onToast,
  staffId,
  businessId,
  currency: currencyProp,
}) => {
  const { t } = usePublicLang();
  const [salesTotal, setSalesTotal] = useState(propSalesTotal);
  const [transactions, setTransactions] = useState(propTransactions);
  const [itemsSold, setItemsSold] = useState(propItemsSold);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [businessCurrency, setBusinessCurrency] = useState(currencyProp || '₦');
  const [cashInCounter, setCashInCounter] = useState(0);
  const [bankPayments, setBankPayments] = useState(0);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (currencyProp) setBusinessCurrency(currencyProp);
  }, [currencyProp]);

  useEffect(() => {
    if (!businessId) {
      setLoading(false);
      onToast(t('No business linked to this staff account. Ask the owner to re-invite you.'));
      return;
    }

    let cancelled = false;

    async function loadData() {
      try {
        if (!businessId) return;

        // Supabase-only — same pipeline as owner (no Firestore cross-account reads)
        const todayData = await fetchTodaysSales(undefined, businessId, staffId);
        if (cancelled) return;
        setSalesTotal(todayData.sales);
        setTransactions(todayData.transactions);
        if (typeof todayData.itemsSold === 'number') {
          setItemsSold(todayData.itemsSold);
        }

        const products = await fetchProducts(undefined, businessId);
        if (cancelled) return;
        const lowStock = products.filter(
          (p) => p.stock <= (p.lowStockThreshold || 10)
        ).length;
        setLowStockCount(lowStock);

        const recent = await fetchRecentSales(undefined, businessId, 80);
        if (cancelled) return;

        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const startMs = startOfDay.getTime();

        let cashTotal = 0;
        let bankTotal = 0;
        let units = 0;

        for (const sale of recent) {
          const created = sale.createdAt ? new Date(sale.createdAt).getTime() : 0;
          if (created && created < startMs) continue;

          // Match auth uid or staff code stored on the sale
          const recordedUid = String((sale as any).soldBy || '');
          if (staffId && recordedUid && recordedUid !== 'unknown') {
            if (recordedUid !== String(staffId)) continue;
          } else if (staffId && !recordedUid) {
            continue;
          }

          const total = Number(sale.total) || 0;
          const method = String(sale.paymentMethod || 'cash').toLowerCase();
          if (method === 'cash' || method === 'credit') cashTotal += total;
          else if (method === 'transfer' || method === 'pos' || method === 'card')
            bankTotal += total;
          else if (method === 'split') {
            cashTotal += total / 2;
            bankTotal += total / 2;
          } else cashTotal += total;

          const prods = sale.products || [];
          for (const p of prods) {
            units += Number((p as any).quantity) || 0;
          }
        }

        setCashInCounter(cashTotal);
        setBankPayments(bankTotal);
        // Prefer itemsSold from today aggregate when available
        if (units > 0) setItemsSold(units);
      } catch (error) {
        console.error('Error loading dashboard data:', error);
        onToast(t('Could not load your counter. Check your connection and try again.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, [businessId, staffId, onToast, t]);


  const handleAction = useCallback(
    (action: QuickAction) => {
      if (action.permKey && !permissions[action.permKey]) {
        onToast(t('Access blocked by owner'));
        return;
      }
      onNav(action.page);
    },
    [permissions, onNav, onToast, t]
  );


  if (!isMounted || loading) {
    return (
      <div className="pg act full" id="pg-home">
        <CounterLoading />
      </div>
    );
  }

  const insights: Array<{ text: string; action?: QuickAction }> = [];
  if (transactions === 0) {
    insights.push({
      text: t('Record a sale to start today\'s counter'),
      action: PRIMARY_ACTIONS[0],
    });
  }
  if (lowStockCount > 0) {
    insights.push({
      text: t('{count} items are low on stock', { count: lowStockCount }),
      action: { permKey: 'inv', page: 'inv', label: 'Check stock', sub: '', icon: null },
    });
  } else if (transactions > 0) {
    insights.push({ text: t('Stock looks healthy right now') });
  }
  if (cashInCounter > 0) {
    insights.push({
      text: t('Count the cash before you close your shift'),
      action: { permKey: 'shift', page: 'shift', label: 'Open Daily Check', sub: '', icon: null },
    });
  }

  return (
    <div className="pg act full" id="pg-home">
      <div className="sc-home">
        <section className="sc-hero">
          <div style={{ minWidth: 0 }}>
            <h2>{greeting}</h2>
            <p>{t('Your counter, powered by MO')}</p>
            <span className="sc-shift-chip">
              <i aria-hidden />
              {t("You're on shift · {time}", { time: shiftElapsed })}
            </span>
          </div>
          <div className="sc-hero-mo">
            <MoAvatar state="idle" size={104} loop />
          </div>
        </section>

        <section className="sc-today" aria-label={t("Today's sales")}>
          <div className="sc-stat hero-stat">
            <div className="sc-stat-lbl">{t("Today's sales")}</div>
            <div className="sc-stat-val">{formatCurrency(salesTotal, businessCurrency)}</div>
            <div className="sc-stat-sub">
              {t('{count} transactions', { count: transactions })}
            </div>
          </div>
          <div className="sc-stat">
            <div className="sc-stat-lbl">{t('Cash expected in counter')}</div>
            <div className="sc-stat-val">{formatCurrency(cashInCounter, businessCurrency)}</div>
            <div className="sc-stat-sub">{t("You're accountable for this")}</div>
          </div>
          <div className="sc-stat">
            <div className="sc-stat-lbl">{t('Bank and POS payments')}</div>
            <div className="sc-stat-val">{formatCurrency(bankPayments, businessCurrency)}</div>
            <div className="sc-stat-sub">{t('Transferred to bank')}</div>
          </div>
          <div className="sc-stat">
            <div className="sc-stat-lbl">{t('Items sold')}</div>
            <div className="sc-stat-val">{itemsSold}</div>
            <div className="sc-stat-sub">
              {t('Average sale')} · {avgSale(salesTotal, transactions, businessCurrency)}
            </div>
          </div>
        </section>

        <section className="sc-actions" aria-label={t('Quick Actions')}>
          {PRIMARY_ACTIONS.map((action) => {
            const locked = !!(action.permKey && !permissions[action.permKey]);
            return (
              <button
                key={action.page}
                type="button"
                className={`sc-action${action.prime ? ' prime' : ''}${locked ? ' locked' : ''}`}
                aria-disabled={locked}
                onClick={() => handleAction(action)}
              >
                {action.icon}
                <span>
                  {t(action.label)}
                  {locked ? (
                    <span className="sc-lock">
                      {' '}
                      <Lock size={12} aria-hidden /> {t('Locked')}
                    </span>
                  ) : null}
                </span>
                <small>{t(action.sub)}</small>
              </button>
            );
          })}
        </section>

        <div className="sc-chips">
          {MORE_ACTIONS.map((action) => {
            const locked = !!(action.permKey && !permissions[action.permKey]);
            return (
              <button
                key={action.page}
                type="button"
                className="sc-chip"
                aria-disabled={locked}
                style={locked ? { opacity: 0.5 } : undefined}
                onClick={() => handleAction(action)}
              >
                {action.icon}
                {t(action.label)}
              </button>
            );
          })}
        </div>

        <div className="sc-grid-2">
          <section className="card" aria-label={t('MO insights')}>
            <div className="chd">
              <div className="cttl">{t('MO insights')}</div>
              <MoAvatar state="thinking" size={40} loop />
            </div>
            {insights.map((ins, i) => (
              <div className="sc-insight" key={i}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p>{ins.text}</p>
                </div>
                {ins.action ? (
                  <button
                    type="button"
                    className="sc-chip"
                    onClick={() => handleAction(ins.action!)}
                  >
                    {t(ins.action.label)}
                  </button>
                ) : null}
              </div>
            ))}
            <p style={{ marginTop: 14, fontSize: '0.82rem', color: 'var(--t2)', fontWeight: 600 }}>
              {t('The owner sees every sale, stock change and expense instantly.')}
            </p>
          </section>

          <section className="card" aria-label={t('Daily Check')}>
            <div className="chd">
              <div className="cttl">{t('Daily Check')}</div>
            </div>
            <p style={{ color: 'var(--t2)', fontSize: '0.92rem', lineHeight: 1.5 }}>
              {t('Count the cash drawer, compare to today’s cash sales, and submit for owner review.')}
            </p>
            <button
              type="button"
              className="btn bpr"
              style={{ marginTop: 14 }}
              aria-disabled={!permissions.shift}
              onClick={() =>
                handleAction({ permKey: 'shift', page: 'shift', label: 'Shift Close', sub: '', icon: null })
              }
            >
              {t('Open Daily Check')}
            </button>
            <div style={{ marginTop: 18 }}>
              <div className="cttl" style={{ marginBottom: 8 }}>{t('My access')}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {PERM_LABELS.filter(({ key }) => permissions[key]).map(({ key, label }) => (
                  <span key={key} className="pill" style={{ background: 'var(--surf2)', color: 'var(--t1)', padding: '5px 11px', fontSize: '0.74rem' }}>
                    {t(label)}
                  </span>
                ))}
              </div>
            </div>
          </section>
        </div>

        <BusmoOneUpsell
          onTryTerminal={
            permissions.sale || permissions.terminal
              ? () => onNav('terminal')
              : undefined
          }
        />
      </div>
    </div>
  );
};

export default HomePage;
