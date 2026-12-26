import React, { useState, useMemo, useEffect } from 'react';
import type { SaleRecord, SalesHistoryItem, PageId } from './types';
import { DAILY_TARGET } from './data';
import { LockedPage } from './components/shared';
import { useLiveClock } from './hooks';
import { fetchDoc, fetchDocs } from '@/lib/supabase-client-data';
import {
  loadStaffConversations,
  appendConversationMessage,
  type TeamChatMessage,
} from '@/lib/teamChat';
import { fetchProducts, fetchRecentSales, getStaffBusinessId, fetchAttendance } from './services/dataService';
import { getSupabase } from '@/lib/supabase';
import chatStyles from './TeamChat.module.css';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import { CounterLoading } from './components/SmartCounter';

/* ═══════════════════════════════════════
   INVENTORY PAGE
═══════════════════════════════════════ */
interface InventoryPageProps {
  hasAccess: boolean;
  businessId: string;
  currency?: string;
  staffId?: string;
  staffName?: string;
}


export const InventoryPage: React.FC<InventoryPageProps> = ({
  hasAccess,
  businessId,
  currency: currencyProp,
  staffId,
  staffName,
}) => {
  const { t, lang } = usePublicLang();
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [businessCurrency, setBusinessCurrency] = useState('₦');
  const [alerting, setAlerting] = useState(false);
  const [alertMsg, setAlertMsg] = useState<string | null>(null);
  const [alertOk, setAlertOk] = useState(false);

  const alertOwnerAboutStock = async () => {
    const lowProducts = products.filter((p) => p.stock <= (p.lowStockThreshold || 10));
    if (!lowProducts.length) {
      setAlertOk(false);
      setAlertMsg(t('No low-stock products to report.'));
      return;
    }
    if (!businessId) {
      setAlertOk(false);
      setAlertMsg(t('Business not found.'));
      return;
    }
    setAlerting(true);
    setAlertMsg(null);
    try {
      const { getSupabase } = await import('@/lib/supabase');
      const supabase = getSupabase();
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setAlertOk(false);
        setAlertMsg(t('Please sign in again to send an alert.'));
        return;
      }
      const res = await fetch('/api/staff/stock-alert', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          businessId,
          alertType: lowProducts.some((p) => p.stock === 0) ? 'lost_stock' : 'low_stock',
          products: lowProducts.map((p) => ({
            name: p.name,
            stock: p.stock,
            lowStockThreshold: p.lowStockThreshold || 10,
            status: p.stock === 0 ? 'out' : 'low',
          })),
          note: staffName ? `Alert raised from staff inventory by ${staffName}` : undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || json.details || t('Failed to alert owner'));
      }
      if (!json.emailed && !json.messageId) {
        throw new Error(t('Email was not confirmed by the server. Try again.'));
      }
      setAlertOk(true);
      setAlertMsg(
        json.emailed
          ? t('Owner alert sent to {email}.', { email: json.emailed })
          : t('Owner alert sent.')
      );
    } catch (e: any) {
      console.error(e);
      setAlertOk(false);
      setAlertMsg(e?.message || t('Could not send alert. Try again.'));
    } finally {
      setAlerting(false);
    }
  };

  useEffect(() => {
    if (currencyProp) setBusinessCurrency(currencyProp);
  }, [currencyProp]);

  useEffect(() => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function loadProducts() {
      try {
        const fetchedProducts = await fetchProducts(undefined, businessId);
        if (cancelled) return;
        setProducts(fetchedProducts);
        try {
          const { fetchDoc } = await import('@/lib/supabase-client-data');
          const businessData = await fetchDoc('businesses', businessId);
          if (cancelled) return;
          if (businessData) {
            const currency =
              (businessData as any).currency ||
              (businessData as any).businessCurrency ||
              (businessData as any).defaultCurrency ||
              currencyProp ||
              '₦';
            setBusinessCurrency(currency);
          }
        } catch {
          /* currency optional */
        }
      } catch (error) {
        console.error('Error loading products:', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadProducts();
    return () => { cancelled = true; };
  }, [businessId, currencyProp]);

  const filtered = useMemo(
    () => products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase())),
    [search, products],
  );
  const totalUnits = products.reduce((s, p) => s + p.stock, 0);
  const estValue = products.reduce((s, p) => s + p.price * p.stock, 0);
  const lowCount = products.filter((p) => p.stock <= (p.lowStockThreshold || 10)).length;

  if (!hasAccess) return <LockedPage pageName={t('Inventory')}/>;

  if (loading) {
    return (
      <div className="pg act full" id="pg-inventory">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '200px' }}>
          <CounterLoading />
        </div>
      </div>
    );
  }

  return (
    <div className="pg act full" id="pg-inventory">
      <div className="phd">
        <h2>{t('Inventory')}</h2>
        <p>{t('View stock levels. Contact your owner to make changes.')}</p>
      </div>

      <div className="mg" style={{ marginBottom: '14px' }}>
        <div className="mc"><div className="mlbl">{t('Total Products')}</div><div className="mv">{products.length}</div></div>
        <div className="mc"><div className="mlbl">{t('Low Stock')}</div><div className="mv neg">{lowCount}</div><span className="md dd">{t('Action needed')}</span></div>
        <div className="mc"><div className="mlbl">{t('Total Units')}</div><div className="mv">{totalUnits}</div></div>
        <div className="mc"><div className="mlbl">{t('Est. Value')}</div><div className="mv">{businessCurrency}{(estValue / 1000).toFixed(0)}K</div></div>
      </div>

      {/* Low stock alerts */}
      <div className="card" style={{ marginBottom: '14px' }}>
        <div className="chd">
          <div className="cttl">
            <div className="cic" style={{ background: 'var(--red-bg)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--red)" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
            </div>
            {t('Low Stock Alerts')}
          </div>
          <button
            type="button"
            className="btn bxs bamb"
            disabled={alerting || products.filter((p) => p.stock <= (p.lowStockThreshold || 10)).length === 0}
            onClick={alertOwnerAboutStock}
          >
            {alerting ? t('Sending…') : t('Alert Owner')}
          </button>
          {alertMsg && (
            <p style={{ fontSize: '0.8rem', marginTop: 8, color: alertOk ? '#15803d' : '#b91c1c' }}>
              {alertMsg}
            </p>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
          {lowCount > 0 ? (
            products
              .filter((p) => p.stock <= (p.lowStockThreshold || 10))
              .sort((a, b) => a.stock - b.stock)
              .slice(0, 5)
              .map((p) => {
                const isOut = p.stock === 0;
                const isCritical = p.stock <= 5;
                return (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '9px 11px',
                      background: isOut ? 'var(--red-bg)' : isCritical ? 'var(--red-bg)' : 'var(--amber-bg)',
                      border: `1px solid ${isOut ? 'var(--red)' : isCritical ? 'var(--red)' : 'var(--amber)'}`,
                      borderRadius: 'var(--rsm)',
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={isOut || isCritical ? 'var(--red)' : 'var(--amber)'} strokeWidth="2">
                      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                      <line x1="12" y1="9" x2="12" y2="13"/>
                      {isOut && <line x1="12" y1="17" x2="12.01" y2="17"/>}
                    </svg>
                    <span style={{ fontSize: '.77rem', fontWeight: 600, color: isOut || isCritical ? 'var(--red)' : 'var(--amber)', flex: 1 }}>
                      {p.emoji || '📦'} {p.name} — {isOut ? t('Out of stock') : t('Only {count} units remaining', { count: p.stock })}
                    </span>
                    <span className={`pill ${isOut || isCritical ? 'r' : 'a'}`}>{isOut ? t('OUT') : isCritical ? t('CRITICAL') : t('LOW')}</span>
                  </div>
                );
              })
          ) : (
            <div style={{ padding: '20px', textAlign: 'center', color: 'var(--t3)' }}>
              {t('✅ All stock levels healthy')}
            </div>
          )}
        </div>
      </div>

      <div className="srch">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input type="text" placeholder={t('Search products…')} value={search} onChange={(e) => setSearch(e.target.value)}/>
      </div>

      <div className="inv-g">
        {filtered.map((p) => {
          const pct = Math.min(100, Math.round((p.stock / 50) * 100));
          const isLow = p.stock <= (p.lowStockThreshold || 10);
          const barCls = p.stock <= 5 ? 'low-b' : p.stock <= 15 ? 'med' : '';
          return (
            <div key={p.id} className="inv-card">
              <div className="inv-em">{p.emoji || '📦'}</div>
              <div className="inv-nm">{p.name}</div>
              <div className="inv-pr">{businessCurrency}{p.price.toLocaleString(lang)}</div>
              <div className="inv-stock">
                <span className="inv-stk-lbl">{t('Stock')}</span>
                <span className={`inv-stk-val${isLow ? ' low' : ''}`}>{t('{count} units', { count: p.stock })}{isLow ? ' ⚠️' : ''}</span>
              </div>
              <div className="stock-bar-w">
                <div className={`stock-bar ${barCls}`} style={{ width: `${pct}%` }}/>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════
   HISTORY PAGE
═══════════════════════════════════════ */
interface HistoryPageProps {
  hasAccess: boolean;
  sessionSales: SaleRecord[];
  businessId: string;
  staffId?: string;
  currency?: string;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ hasAccess, sessionSales, businessId, staffId, currency: currencyProp }) => {
  const { t, lang } = usePublicLang();
  const [filter, setFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [allRecords, setAllRecords] = useState<SalesHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function loadSalesHistory() {
      try {
        const recentSales = await fetchRecentSales(undefined, businessId, 50);
        if (cancelled) return;
        let filtered = recentSales;
        if (staffId) {
          filtered = recentSales.filter((sale: any) => {
            const by = sale.soldBy || sale.recordedBy?.staffId || sale.recordedBy?.uid;
            return !by || by === staffId;
          });
        }
        const saleRecords: SalesHistoryItem[] = filtered.map((sale: any) => ({
          id: sale.id,
          time: sale.createdAt
            ? new Date(sale.createdAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })
            : '',
          items: (sale.products || []).map((p: any) => `${p.name} ×${p.quantity}`).join(', '),
          amount: sale.total,
          payment: (sale.paymentMethod || 'cash').charAt(0).toUpperCase() + (sale.paymentMethod || 'cash').slice(1),
          soldByName: sale.soldByName,
          isReturn: !!sale.isReturn,
        }));
        setAllRecords(saleRecords);
      } catch (error) {
        console.error('Error loading sales history:', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadSalesHistory();
    return () => { cancelled = true; };
  }, [businessId, staffId, lang]);

  if (!hasAccess) return <LockedPage pageName={t('Sale History')}/>;

  if (loading) {
    return (
      <div className="pg act full" id="pg-history">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '200px' }}>
          <CounterLoading />
        </div>
      </div>
    );
  }

  const payPill = (pay: string) =>
    pay === 'Cash' ? 'g' : pay === 'Transfer' ? 'b' : 'a';

  // Calculate summary statistics from real data
  const totalRevenue = allRecords.reduce((sum, r) => sum + r.amount, 0);
  const transactionCount = allRecords.length;
  const avgPerSale = transactionCount > 0 ? totalRevenue / transactionCount : 0;

  return (
    <div className="pg act full" id="pg-history">
      <div className="phd">
        <h2>{t('Sale History')}</h2>
        <p>{t('All sales recorded during your shifts.')}</p>
      </div>

      <div className="hist-filters">
        {(['all','today','week','month'] as const).map((f) => (
          <button
            key={f}
            className={`hf-chip${filter === f ? ' act' : ''}`}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? t('All Time') : f === 'today' ? t('Today') : f === 'week' ? t('This Week') : t('This Month')}
          </button>
        ))}
      </div>

      <div className="hist-sum">
        <div className="hs-tile">
          <div className="hs-val">{currencyProp || '₦'}{totalRevenue.toLocaleString(lang)}</div>
          <div className="hs-lbl">{t('Total Revenue')}</div>
        </div>
        <div className="hs-tile">
          <div className="hs-val">{transactionCount}</div>
          <div className="hs-lbl">{t('Transactions')}</div>
        </div>
        <div className="hs-tile">
          <div className="hs-val">{currencyProp || '₦'}{Math.round(avgPerSale).toLocaleString(lang)}</div>
          <div className="hs-lbl">{t('Avg. per Sale')}</div>
        </div>
      </div>

      <div className="card">
        <div className="chd">
          <div className="cttl">
            <div className="cic" style={{ background: 'var(--blue-bg)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="2">
                <line x1="18" y1="20" x2="18" y2="10"/>
                <line x1="12" y1="20" x2="12" y2="4"/>
                <line x1="6" y1="20" x2="6" y2="14"/>
              </svg>
            </div>
            {t('Transaction Log')}
          </div>
        </div>
        <div className="tbl-w">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t('Time')}</th>
                <th>{t('Items')}</th>
                <th>{t('Amount')}</th>
                <th>{t('Payment')}</th>
                <th>{t('Status')}</th>
              </tr>
            </thead>
            <tbody>
              {allRecords.map((r, i) => (
                <tr key={i}>
                  <td>{r.time}</td>
                  <td style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.items}
                  </td>
                  <td>
                    <strong style={{ color: r.isReturn ? '#B45309' : undefined }}>
                      {r.isReturn ? '−' : ''}{currencyProp || '₦'}{Math.abs(Number(r.amount) || 0).toLocaleString(lang)}
                    </strong>
                  </td>
                  <td><span className={`pill ${payPill(r.payment)}`}>{r.payment === 'Cash' ? t('Cash') : r.payment === 'Transfer' ? t('Transfer') : r.payment === 'Credit' ? t('Credit') : r.payment === 'Split' ? t('Split') : r.payment}</span></td>
                  <td>
                    {r.isReturn ? (
                      <span className="pill" style={{ background: '#FEF3C7', color: '#B45309' }}>{t('Return')}</span>
                    ) : (
                      <span className="pill g">{t('Confirmed')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════
   ATTENDANCE PAGE
═══════════════════════════════════════ */
interface AttendancePageProps {
  hasAccess: boolean;
  businessId: string;
  staffId: string;
  staffName?: string;
}

type LiveShift = {
  id: string;
  clockIn: string | null;
  clockOut: string | null;
};

function toLiveShift(r: any): LiveShift {
  return {
    id: String(r.id),
    clockIn: r.check_in || r.clockIn || r.checkIn || null,
    clockOut: r.check_out || r.clockOut || r.checkOut || null,
  };
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export const AttendancePage: React.FC<AttendancePageProps> = ({
  hasAccess,
  businessId,
  staffId,
  staffName,
}) => {
  const { t, lang } = usePublicLang();
  const clock = useLiveClock();
  const [shifts, setShifts] = useState<LiveShift[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  async function getSession() {
    const supabase = getSupabase();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error(t('Session expired. Please sign in again.'));
    return { token, userId: data.session?.user?.id || staffId };
  }

  /** Live records only: server API first, direct Supabase read if the API is unreachable. */
  async function loadShifts(): Promise<LiveShift[]> {
    const { token, userId } = await getSession();
    try {
      const res = await fetch(
        `/api/staff/attendance?businessId=${encodeURIComponent(businessId)}`,
        { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(json.records)) {
        throw new Error(json.error || t('Could not load attendance'));
      }
      return json.records.map(toLiveShift);
    } catch (apiErr) {
      console.warn('[attendance] API read failed, reading Supabase directly', apiErr);
      const rows = await fetchAttendance(undefined, businessId, userId, 60);
      return rows.map(toLiveShift);
    }
  }

  const refresh = async (opts: { silent?: boolean } = {}) => {
    if (!businessId) return;
    if (!opts.silent) setLoading(true);
    try {
      const list = await loadShifts();
      list.sort(
        (a, b) =>
          new Date(b.clockIn || 0).getTime() - new Date(a.clockIn || 0).getTime()
      );
      setShifts(list);
      setLoadError(null);
    } catch (err: any) {
      console.error('Error loading attendance data:', err);
      setLoadError(err?.message || t('Could not load attendance'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!businessId || !staffId) {
      setLoading(false);
      return;
    }
    refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, staffId]);

  // Tick for the live shift duration
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const openShift = useMemo(
    () => shifts.find((s) => s.clockIn && !s.clockOut) || null,
    [shifts]
  );
  const clockedIn = !!openShift;

  const runAction = async (action: 'clock_in' | 'clock_out') => {
    if (!businessId || !staffId || busy) return;
    if (action === 'clock_in' && clockedIn) return;
    if (action === 'clock_out' && !clockedIn) return;
    setBusy(true);
    setActionError(null);
    try {
      const { token } = await getSession();
      const res = await fetch('/api/staff/attendance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, businessId, staffId, staffName }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          json.error ||
            (action === 'clock_in' ? t('Clock in failed') : t('Clock out failed'))
        );
      }
      await refresh({ silent: true });
    } catch (error: any) {
      console.error(`Error on ${action}:`, error);
      setActionError(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? t('You are offline. Connect to the internet to clock in or out.')
          : error?.message ||
              (action === 'clock_in'
                ? t('Could not clock in. Please try again.')
                : t('Could not clock out. Please try again.'))
      );
    } finally {
      setBusy(false);
    }
  };

  const durationLabel = (fromIso: string | null, toMs: number) => {
    if (!fromIso) return '—';
    const diffMs = toMs - new Date(fromIso).getTime();
    if (Number.isNaN(diffMs) || diffMs < 0) return '—';
    const hours = Math.floor(diffMs / 3600000);
    const minutes = Math.floor((diffMs % 3600000) / 60000);
    return t('{hours}h {minutes}m', { hours, minutes });
  };

  const formatTime = (timestamp: any) => {
    if (!timestamp) return '—';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  };

  // Real calendar for the current month, built from live shifts
  const month = useMemo(() => {
    const today = new Date(now);
    const y = today.getFullYear();
    const m = today.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const monthShifts = shifts.filter((s) => {
      if (!s.clockIn) return false;
      const d = new Date(s.clockIn);
      return d.getFullYear() === y && d.getMonth() === m;
    });
    let workedMs = 0;
    for (const s of monthShifts) {
      const end = s.clockOut ? new Date(s.clockOut).getTime() : now;
      const diff = end - new Date(s.clockIn as string).getTime();
      if (diff > 0) workedMs += diff;
    }
    const days = Array.from({ length: daysInMonth }, (_, i) => {
      const date = new Date(y, m, i + 1);
      const dayShifts = monthShifts.filter((s) => sameDay(new Date(s.clockIn as string), date));
      const isToday = sameDay(date, today);
      let status: 'present' | 'today' | 'off' | 'future';
      if (dayShifts.some((s) => !s.clockOut)) status = 'today';
      else if (dayShifts.length) status = 'present';
      else if (date.getTime() > today.getTime() && !isToday) status = 'future';
      else status = 'off';
      return { day: i + 1, status, isToday };
    });
    return {
      days,
      daysWorked: days.filter((d) => d.status === 'present' || d.status === 'today').length,
      hoursWorked: durationLabel(new Date(now - workedMs).toISOString(), now),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shifts, now, lang]);

  const shiftLog = useMemo(
    () =>
      shifts
        .filter((s) => s.clockIn)
        .slice(0, 14)
        .map((s) => ({
          id: s.id,
          date: new Date(s.clockIn as string).toLocaleDateString(lang, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          }),
          hours: durationLabel(s.clockIn, s.clockOut ? new Date(s.clockOut).getTime() : now),
          clockIn: formatTime(s.clockIn),
          clockOut: s.clockOut ? formatTime(s.clockOut) : t('Now'),
          open: !s.clockOut,
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shifts, now, lang]
  );

  if (!hasAccess) return <LockedPage pageName={t('Attendance')} />;

  if (loading) {
    return (
      <div className="pg act full" id="pg-attendance">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '200px' }}>
          <CounterLoading />
        </div>
      </div>
    );
  }

  const dayTitle = (status: string) =>
    status === 'present'
      ? t('Worked')
      : status === 'today'
        ? t('On shift')
        : status === 'future'
          ? ''
          : t('No clock-in');

  return (
    <div className="pg act full" id="pg-attendance">
      <div className="shift-hero">
        <div className="shl">
          <h2>{t('Shift & Attendance')}</h2>
          <p>
            {clockedIn
              ? t('On shift since {time} · {duration}', {
                  time: formatTime(openShift?.clockIn),
                  duration: durationLabel(openShift?.clockIn || null, now),
                })
              : t('Track your daily clock-ins, clock-outs and shift hours.')}
          </p>
        </div>
        <div className="shr">
          <div className="big-time">{clock}</div>
          <div className="shr-lbl">{t('Current Time')}</div>
        </div>
      </div>

      {loadError && (
        <div className="atd-alert" role="alert">
          <span>{loadError}</span>
          <button type="button" onClick={() => refresh()}>{t('Retry')}</button>
        </div>
      )}
      {actionError && (
        <div className="atd-alert" role="alert">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)}>{t('Dismiss')}</button>
        </div>
      )}

      <div className="shift-actions">
        <button
          type="button"
          className={`shift-act-btn in${clockedIn ? ' active' : ''}`}
          onClick={() => runAction('clock_in')}
          disabled={busy || clockedIn}
          aria-busy={busy}
        >
          <div className="sa-ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="9 11 12 14 22 4"/>
              <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>
            </svg>
          </div>
          <div className="sa-txt">
            <h4>{t('Clock In')}</h4>
            <p>
              {clockedIn
                ? t('Clocked in at {time}', { time: formatTime(openShift?.clockIn) })
                : busy
                  ? t('Saving…')
                  : t('Tap to start your shift')}
            </p>
          </div>
        </button>
        <button
          type="button"
          className={`shift-act-btn out${!clockedIn ? ' active' : ''}`}
          onClick={() => runAction('clock_out')}
          disabled={busy || !clockedIn}
          aria-busy={busy}
        >
          <div className="sa-ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
          </div>
          <div className="sa-txt">
            <h4>{t('Clock Out')}</h4>
            <p>
              {!clockedIn
                ? t('Clocked out')
                : busy
                  ? t('Saving…')
                  : t('Tap to end your shift')}
            </p>
          </div>
        </button>
      </div>

      {/* Monthly attendance (live) */}
      <div className="card" style={{ marginBottom: '14px' }}>
        <div className="chd" style={{ marginBottom: '12px' }}>
          <div className="cttl">
            <div className="cic" style={{ background: 'var(--brand-lt)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand)" strokeWidth="2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
            </div>
            {t("This Month's Attendance")}
          </div>
          <span style={{ fontSize: '.7rem', color: 'var(--t3)' }}>
            {new Date(now).toLocaleDateString(lang, { month: 'long', year: 'numeric' })}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginBottom: '12px', fontSize: '.75rem', color: 'var(--t2)' }}>
          <span><strong style={{ color: 'var(--t1)' }}>{month.daysWorked}</strong> {t('days worked')}</span>
          <span><strong style={{ color: 'var(--t1)' }}>{month.hoursWorked}</strong> {t('this month')}</span>
        </div>
        <div className="atd-g">
          {month.days.map((d) => (
            <div
              key={d.day}
              className={`atd-day ${d.status}${d.isToday ? ' is-today' : ''}`}
              title={dayTitle(d.status)}
            >
              {d.day}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '12px', marginTop: '10px', flexWrap: 'wrap' }}>
          {[
            { cls: 'present', label: 'Worked' },
            { cls: 'today', label: 'On shift' },
            { cls: 'off', label: 'No clock-in' },
          ].map(({ cls, label }) => (
            <div key={cls} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '.68rem', color: 'var(--t2)' }}>
              <div className={`atd-day ${cls}`} style={{ width: '14px', height: '14px', fontSize: '0', borderRadius: '4px' }}/>
              {t(label)}
            </div>
          ))}
        </div>
      </div>

      {/* Shift log (live) */}
      <div className="card">
        <div className="chd">
          <div className="cttl">
            <div className="cic" style={{ background: 'var(--blue-bg)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
              </svg>
            </div>
            {t('Shift Log')}
          </div>
        </div>
        <div className="shift-log">
          {shiftLog.length > 0 ? (
            shiftLog.map((entry) => (
              <div key={entry.id} className="sl-row">
                <div className="sl-date">
                  <div className="sl-d">{entry.date}</div>
                  <div className="sl-h">{entry.hours}</div>
                </div>
                <div className="sl-times">
                  {entry.clockIn} → {entry.clockOut}
                </div>
                <span className={`pill ${entry.open ? 'a' : 'g'}`}>
                  {entry.open ? t('On shift') : t('Completed')}
                </span>
              </div>
            ))
          ) : (
            <div style={{ padding: '20px', textAlign: 'center', color: 'var(--t3)' }}>
              {t('No shifts yet. Clock in to start your first shift.')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════
   MESSAGES PAGE
═══════════════════════════════════════ */
interface MessagesPageProps {
  hasAccess: boolean;
  businessId: string;
  staffId: string;
}

type ConvId = 'owner' | 'team';

interface ChatMessage {
  type: 'sent' | 'recv';
  text: string;
  timestamp: number;
  fromOwner?: boolean;
  senderName?: string;
}

interface Conversations {
  owner: ChatMessage[];
  team: ChatMessage[];
}

interface Conversation {
  id: string;
  participants: string[];
  messages: ChatMessage[];
  type: 'owner' | 'team';
  updatedAt: Date;
}

export const MessagesPage: React.FC<MessagesPageProps> = ({ hasAccess, businessId: businessIdProp, staffId: staffIdProp }) => {
  const { t, lang } = usePublicLang();
  const [convId, setConvId] = useState<ConvId>('owner');
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [convos, setConvos] = useState<Conversations>({ owner: [], team: [] });
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [ownerName, setOwnerName] = useState<string>('');
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const bodyRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!businessIdProp || !staffIdProp) {
      setLoading(false);
      return;
    }
    setBusinessId(businessIdProp);
    setStaffId(staffIdProp);
    let cancelled = false;
    async function loadConversations() {
      try {
        const data = await loadStaffConversations(businessIdProp, staffIdProp);
        if (cancelled) return;
        const mapMsg = (m: TeamChatMessage): ChatMessage => ({
          type:
            typeof m.mine === 'boolean'
              ? m.mine
                ? 'sent'
                : 'recv'
              : m.senderType === 'staff' && m.senderId === staffIdProp
                ? 'sent'
                : 'recv',
          text: m.text,
          timestamp: m.timestamp,
          fromOwner: m.senderType === 'owner',
          senderName: m.senderName,
        });
        setConvos({
          owner: (data.owner || []).map(mapMsg),
          team: (data.team || []).map(mapMsg),
        });

        const business = await fetchDoc<Record<string, any>>('businesses', businessIdProp);
        if (!cancelled && business) {
          setOwnerName(
            business.ownerName || business.businessName || business.business_name || ''
          );
        }
        const staffList = await fetchDocs(`businesses/${businessIdProp}/staff`);
        if (!cancelled) setTeamMembers(staffList || []);
      } catch (error) {
        console.error('Error loading conversations:', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadConversations();
    const poll = setInterval(() => { if (!cancelled) loadConversations(); }, 3000);
    return () => {
      cancelled = true;
      clearInterval(poll); };
  }, [businessIdProp, staffIdProp]);

  const sendMsg = async () => {
    if (!draft.trim() || !businessId || !staffId) return;

    const text = draft.trim();
    const newMessage: ChatMessage = {
      type: 'sent',
      text,
      timestamp: Date.now(),
      senderName: 'You',
    };

    // Optimistic
    if (convId === 'owner') {
      setConvos((prev) => ({ ...prev, owner: [...prev.owner, newMessage] }));
    } else {
      setConvos((prev) => ({ ...prev, team: [...prev.team, newMessage] }));
    }
    setDraft('');

    try {
      const payload: TeamChatMessage = {
        id: `m-${Date.now()}`,
        senderId: staffId,
        senderName: '',
        senderType: 'staff',
        text,
        timestamp: newMessage.timestamp,
      };
      await appendConversationMessage(businessId, {
        conversationKey: convId === 'team' ? 'team' : staffId,
        message: payload,
        staffIdForDm: staffId,
      });
    } catch (error: any) {
      console.error('Error sending message:', error);
      // Roll back the optimistic bubble and give the text back.
      const key = convId === 'owner' ? 'owner' : 'team';
      setConvos((prev) => ({ ...prev, [key]: prev[key].filter((m) => m !== newMessage) }));
      setDraft(text);
      alert(error?.message || t('Failed to send message. Try again.'));
    }
  };

  React.useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [convos, convId]);

  if (!hasAccess) return <LockedPage pageName={t('Messages')}/>;

  if (loading) {
    return (
      <div className="pg act full" id="pg-messages">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '200px' }}>
          <CounterLoading />
        </div>
      </div>
    );
  }

  const msgs = convos[convId];
  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    
    if (diffMins < 1) return t('Just now');
    if (diffMins < 60) return t('{mins}m ago', { mins: diffMins });
    if (diffMins < 1440) return t('{hours}h ago', { hours: Math.floor(diffMins / 60) });
    return date.toLocaleDateString(lang);
  };

  const openConv = (id: ConvId) => {
    setConvId(id);
    setMobileThreadOpen(true);
  };

  const title = convId === 'owner' ? ownerName || t('Business Owner') : t('Team chat');
  const subtitle = convId === 'owner' ? t('Direct with business owner') : t('Everyone on your team');

  return (
    <div className="pg act full" id="pg-messages">
      <div className="phd" style={{ marginBottom: 12 }}>
        <h2>{t('Messages')}</h2>
        <p>{t('Clean chat with the owner and your team.')}</p>
      </div>

      <div className={`${chatStyles.wrap} ${mobileThreadOpen ? chatStyles.openThread : ''}`}>
        <aside className={chatStyles.list}>
          <div className={chatStyles.listHead}>
            <h2>{t('Conversations')}</h2>
            <p>{t('Owner · Team')}</p>
          </div>
          <button
            type="button"
            className={`${chatStyles.convo} ${convId === 'owner' ? chatStyles.convoActive : ''}`}
            onClick={() => openConv('owner')}
          >
            <div className={`${chatStyles.av} ${chatStyles.avOwner}`}>BO</div>
            <div className={chatStyles.meta}>
              <div className={chatStyles.name}>{ownerName || t('Business Owner')}</div>
              <div className={chatStyles.prev}>
                {convos.owner.length
                  ? convos.owner[convos.owner.length - 1].text
                  : t('Message the business owner')}
              </div>
            </div>
          </button>
          <button
            type="button"
            className={`${chatStyles.convo} ${convId === 'team' ? chatStyles.convoActive : ''}`}
            onClick={() => openConv('team')}
          >
            <div className={`${chatStyles.av} ${chatStyles.avTeam}`}>👥</div>
            <div className={chatStyles.meta}>
              <div className={chatStyles.name}>{t('Team chat')}</div>
              <div className={chatStyles.prev}>
                {convos.team.length
                  ? convos.team[convos.team.length - 1].text
                  : t('Group conversation')}
              </div>
            </div>
          </button>
        </aside>

        <section className={chatStyles.thread}>
          <div className={chatStyles.threadHead}>
            <button
              type="button"
              className={chatStyles.back}
              onClick={() => setMobileThreadOpen(false)}
              aria-label={t('Back')}
            >
              ←
            </button>
            <div className={`${chatStyles.av} ${convId === 'owner' ? chatStyles.avOwner : chatStyles.avTeam}`}>
              {convId === 'owner' ? 'BO' : '👥'}
            </div>
            <div>
              <h3>{title}</h3>
              <span>{subtitle}</span>
            </div>
          </div>

          <div className={chatStyles.body} ref={bodyRef}>
            {msgs.length === 0 ? (
              <div className={chatStyles.empty}>{t('No messages yet. Say hello to start the conversation.')}</div>
            ) : (
              msgs.map((m, i) => {
                const mine = m.type === 'sent';
                return (
                  <div
                    key={i}
                    className={`${chatStyles.row} ${mine ? chatStyles.rowMine : chatStyles.rowTheirs}`}
                  >
                    <div
                      className={`${chatStyles.bubble} ${mine ? chatStyles.bubbleMine : chatStyles.bubbleTheirs}`}
                    >
                      {!mine && (
                        <span className={chatStyles.who}>
                          {m.senderName || (m.fromOwner ? ownerName || t('Business Owner') : t('Team'))}
                        </span>
                      )}
                      {m.text}
                      <span className={chatStyles.time}>
                        {mine
                          ? t('You · {time}', { time: formatTime(m.timestamp || Date.now()) })
                          : formatTime(m.timestamp || Date.now())}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className={chatStyles.composer}>
            <input
              type="text"
              className={chatStyles.input}
              placeholder={convId === 'owner' ? t('Message owner…') : t('Message team…')}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMsg()}
            />
            <button
              type="button"
              className={chatStyles.send}
              onClick={sendMsg}
              disabled={!draft.trim()}
              aria-label={t('Send')}
            >
              ➤
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};


/* ═══════════════════════════════════════
   SETTINGS PAGE
═══════════════════════════════════════ */
interface SettingsPageProps {
  staff: { initials: string; name: string; role: string };
  theme: 'light' | 'dark' | 'system';
  onToggleTheme: () => void;
  onLogout?: () => void;
  onToast: (msg: string) => void;
  businessName?: string;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  staff, theme, onToggleTheme, onLogout, onToast, businessName,
}) => {
  const { t } = usePublicLang();

  return (
    <div className="pg act full" id="pg-settings">
      <div className="phd">
        <h2>{t('Settings')}</h2>
        <p>{t('Personalise your Smart Counter.')}</p>
      </div>

      <div className="settings-grid">
        {/* Preferences */}
        <div className="card">
          <div className="chd" style={{ marginBottom: '12px' }}>
            <div className="cttl">
              <div className="cic" style={{ background: 'var(--brand-lt)' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--brand)" strokeWidth="2">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>
                </svg>
              </div>
              {t('Preferences')}
            </div>
          </div>
          <div className="tog-row">
            <div>
              <div className="tr-lbl">{t('Dark Mode')}</div>
              <div className="tr-desc">{t('Switch to dark interface')}</div>
            </div>
            <label className="toggle">
              <input type="checkbox" checked={theme === 'dark'} onChange={onToggleTheme}/>
              <span className="tsl"/>
            </label>
          </div>
        </div>

        {/* Profile */}
        <div className="card">
          <div className="chd" style={{ marginBottom: '12px' }}>
            <div className="cttl">
              <div className="cic" style={{ background: 'var(--purple-bg)' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--purple)" strokeWidth="2">
                  <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
                  <circle cx="9" cy="7" r="4"/>
                </svg>
              </div>
              {t('My Profile')}
            </div>
          </div>
          <div style={{ textAlign: 'center', padding: '10px 0' }}>
            <div className="profile-av-lg">{staff.initials}</div>
            <div style={{ fontFamily: 'var(--fD)', fontSize: '.9rem', fontWeight: 700, color: 'var(--t1)' }}>
              {staff.name}
            </div>
            <div style={{ fontSize: '.72rem', color: 'var(--brand)', fontWeight: 600, marginBottom: '12px' }}>
              {staff.role}
            </div>
            <button
              className="btn bsm bfull bgh"
              onClick={() => { window.location.href = '/staff/set-password'; }}
            >
              {t('Change password')}
            </button>
            {onLogout && (
              <button className="btn bsm bfull bdn" style={{ marginTop: '7px' }} onClick={onLogout}>
                {t('Log Out')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
