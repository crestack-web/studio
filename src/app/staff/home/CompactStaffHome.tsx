'use client';

/**
 * Terminal counter home (Busmo One / demo mode) — Smart Counter.
 * Same sales loading as before; big touch targets for 1024×600 and
 * 1280×800 landscape, MO presence, honest owner-visibility copy.
 */

import React, { useEffect, useState } from 'react';
import type { PageId, Permissions } from './types';
import { fetchDocs } from '@/lib/supabase-client-data';
import { formatCurrency } from '@/lib/currency';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import {
  ShoppingCart,
  Package,
  History,
  Calculator,
  Settings,
  Users,
  Receipt,
  Calendar,
} from 'lucide-react';

interface CompactStaffHomeProps {
  staffName: string;
  businessName: string;
  businessId: string;
  staffId: string;
  currency: string;
  shiftElapsed: string;
  permissions: Permissions;
  onNav: (p: PageId) => void;
}

export function CompactStaffHome({
  staffName,
  businessName,
  businessId,
  staffId,
  currency,
  shiftElapsed,
  permissions,
  onNav,
}: CompactStaffHomeProps) {
  const { t, lang } = usePublicLang();
  const [salesTotal, setSalesTotal] = useState(0);
  const [transactions, setTransactions] = useState(0);
  const [itemsSold, setItemsSold] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!businessId) return;
      try {
        const sales = await fetchDocs<Record<string, any>>(`businesses/${businessId}/sales`);
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        let total = 0;
        let tx = 0;
        let items = 0;
        for (const s of sales) {
          const created = s.createdAt || s.created_at;
          const d = created ? new Date(created) : null;
          if (!d || d < start) continue;
          const soldBy = s.soldBy || s.metadata?.staffId || s.metadata?.actorId;
          if (staffId && soldBy && String(soldBy) !== String(staffId)) {
            // Prefer own sales when attribution exists; still count if missing
          }
          tx += 1;
          total += Number(s.total || s.total_amount || s.total_revenue || 0);
          const lineItems = s.products || s.items || [];
          if (Array.isArray(lineItems)) {
            items += lineItems.reduce(
              (n: number, it: any) => n + (Number(it.quantity || it.qty) || 0),
              0
            );
          }
        }
        if (!cancelled) {
          setSalesTotal(total);
          setTransactions(tx);
          setItemsSold(items);
        }
      } catch {
        /* keep zeros */
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [businessId, staffId]);

  const avg =
    transactions > 0 ? salesTotal / transactions : 0;
  const first = staffName.split(' ')[0] || staffName;

  const shortcuts: Array<{ page: PageId; label: string; show: boolean; icon: React.ReactNode }> = [
    { page: 'sale', label: t('Record Sale'), show: !!permissions.sale, icon: <ShoppingCart size={22} aria-hidden /> },
    { page: 'inv', label: t('Inventory'), show: !!permissions.inv, icon: <Package size={22} aria-hidden /> },
    { page: 'customers', label: t('Customers'), show: !!permissions.customers, icon: <Users size={22} aria-hidden /> },
    { page: 'expenses', label: t('Expenses'), show: !!permissions.expenses, icon: <Receipt size={22} aria-hidden /> },
    { page: 'hist', label: t('History'), show: !!permissions.hist, icon: <History size={22} aria-hidden /> },
    { page: 'shift', label: t('Shift close'), show: !!permissions.shift, icon: <Calculator size={22} aria-hidden /> },
    { page: 'atd', label: t('Attendance'), show: !!permissions.atd, icon: <Calendar size={22} aria-hidden /> },
    { page: 'settings', label: t('Settings'), show: true, icon: <Settings size={22} aria-hidden /> },
  ];

  return (
    <div className="staff-home-compact">
      <div className="sh-header">
        <div style={{ minWidth: 0 }}>
          <div className="sh-name">{t('Hi, {name}', { name: first })}</div>
          <div className="sh-meta">
            {businessName} · {t("You're on shift · {time}", { time: shiftElapsed })}
          </div>
        </div>
        <MoAvatar state="idle" size={64} loop />
      </div>

      <div className="sh-summary" aria-label={t("Today's sales")}>
        <div className="sh-metric">
          <strong>{formatCurrency(salesTotal, currency)}</strong>
          <span>{t("Today's sales")}</span>
        </div>
        <div className="sh-metric">
          <strong>{new Intl.NumberFormat(lang).format(transactions)}</strong>
          <span>{t('Sales')}</span>
        </div>
        <div className="sh-metric">
          <strong>{new Intl.NumberFormat(lang).format(itemsSold)}</strong>
          <span>{t('Items sold')}</span>
        </div>
      </div>

      {permissions.sale && (
        <button type="button" className="sh-cta" onClick={() => onNav('sale')}>
          {t('New sale')}
        </button>
      )}

      <p className="sh-section-title">{t('Performance')}</p>
      <div className="sh-perf">
        <div className="sh-perf-item">
          <strong>{formatCurrency(avg, currency)}</strong>
          <span>{t('Average sale')}</span>
        </div>
        <div className="sh-perf-item">
          <strong>{shiftElapsed}</strong>
          <span>{t('Shift duration')}</span>
        </div>
      </div>

      <p className="sh-section-title">{t('Shortcuts')}</p>
      <div className="sh-actions">
        {shortcuts
          .filter((s) => s.show)
          .map((s) => (
            <button
              key={s.page}
              type="button"
              className="sh-action"
              onClick={() => onNav(s.page)}
            >
              {s.icon}
              {s.label}
            </button>
          ))}
      </div>

      <p style={{ marginTop: 16, fontSize: '0.82rem', color: 'var(--t2)', fontWeight: 600 }}>
        {t('The owner sees every sale, stock change and expense instantly.')}
      </p>
    </div>
  );
}
