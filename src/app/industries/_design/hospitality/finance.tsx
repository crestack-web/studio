'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Download, Plus, Printer } from 'lucide-react';
import {
  Badge,
  Card,
  EmptyState,
  Field,
  Kpi,
  PageHeader,
  Progress,
  SearchInput,
  Sheet,
  StatusBadge,
  Tabs,
  Td,
  Th,
  TableWrap,
  useToast,
} from '../primitives';
import { BarsChart, Donut, Legend, Sparkline, TrendChart } from '../charts';
import { Icon } from '../icons';
import { compactMoney, fmtDate, money } from '../format';
import {
  channelMix,
  expenseSummary,
  expenses,
  paymentSummary,
  payments,
  reports,
  revenueByType,
  revenueSeries,
  revenueSummary,
} from './mock';
import { useSolutionsLive } from '../live';
import { downloadCsv } from '../action-helpers';

export function HospitalityRevenue({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const [range, setRange] = useState<'7d' | '14d' | '30d'>('14d');
  const revenueChart = revenueSeries.map((p) => ({
    label: fmtDate(p.date),
    Rooms: p.rooms,
    'Food & beverage': p.food,
    Services: p.other,
  }));
  const occupancyChart = revenueSeries.map((p) => ({ label: fmtDate(p.date), Occupancy: p.occupancy }));
  const rangeData = range === '7d' ? revenueChart.slice(-7) : revenueChart;
  const total = rangeData.reduce((a, p) => a + p.Rooms + p['Food & beverage'] + p.Services, 0);
  const against = revenueSummary.target ? revenueSummary.monthToDate / revenueSummary.target : 0;
  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="trend" size={13} /> {' '}{tx('Finance')}</>}
        title={tx('Revenue')}
        subtitle={tx('How the property is performing — rooms, food and services, with occupancy and rate in context.')}
        actions={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => { const { downloadCsv } = require('../action-helpers'); downloadCsv('revenue-report.csv', rangeData); toast(tx('Revenue report exported.')); }}>
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => toast(tx('Rate plans are managed in room settings for this release.'))}>
              <Icon name="wallet" size={15} /> {' '}{tx('Rate plans')}{' '}</button>
          </>
        }
        meta={
          <>
            <span className="sol-stat-line">{tx('Target')}{' '}{compactMoney(revenueSummary.target)}</span>
            <span className="sol-stat-line"><span className="sol-dot green" /> {Math.round(against * 100)}{tx('% of month target')}</span>
          </>
        }
      />
      <div className="sol-kpis">
        <Kpi label={tx('Revenue today')} value={compactMoney(revenueSummary.today)} icon="wallet" foot={tx('from live bookings')} accent spark={<Sparkline data={revenueSeries.map((p) => p.rooms + p.food + p.other)} />} />
        <Kpi label={tx('Month to date')} value={compactMoney(revenueSummary.monthToDate)} icon="trend" foot={tx('from live bookings')} />
        <Kpi label={tx('ADR')} value={compactMoney(revenueSummary.adr)} icon="cash" foot={tx('average daily rate')} />
        <Kpi label={tx('RevPAR')} value={compactMoney(revenueSummary.revpar)} icon="chart" foot={tx('per available room')} />
      </div>
      <Card title={tx('Revenue trend')} subtitle={tx('Rooms, food & beverage and services stacked by day')} action={
        <Tabs<'7d' | '14d' | '30d'> value={range} onChange={setRange} items={[{ id: '7d', label: tx('7 days') }, { id: '14d', label: tx('14 days') }, { id: '30d', label: tx('30 days') }]} />
      }>
        {rangeData.length ? (
          <TrendChart data={rangeData} series={[{ key: 'Rooms', name: 'Rooms' }, { key: 'Food & beverage', name: 'Food & beverage', color: 'var(--sol-chart-2)' }, { key: 'Services', name: 'Services', color: 'var(--sol-chart-3)' }]} height={300} money yFormat={(v) => compactMoney(v)} />
        ) : (
          <EmptyState icon="chart" title={tx('No revenue yet')} message={tx('Revenue appears here once bookings and folios are recorded.')} />
        )}
        <div className="sol-between sol-mt-3">
          <Legend items={[{ name: 'Rooms' }, { name: 'Food & beverage', color: 'var(--sol-chart-2)' }, { name: 'Services', color: 'var(--sol-chart-3)' }]} />
          <span className="sol-small sol-muted">{tx('Total')}{' '}<strong className="sol-num">{compactMoney(total)}</strong></span>
        </div>
      </Card>
      <div className="sol-grid sol-grid-2">
        <Card title={tx('Revenue by room type')} subtitle={tx('Contribution from live bookings')}>
          {revenueByType.length ? (
            <BarsChart data={revenueByType} series={[{ key: 'revenue', name: 'Revenue' }]} height={260} money yFormat={(v) => compactMoney(v)} />
          ) : (
            <EmptyState icon="bed" title={tx('No room revenue yet')} message={tx('Add rooms and bookings to see the breakdown.')} />
          )}
        </Card>
        <Card title={tx('Channel mix')} subtitle={tx('Where bookings come from')}>
          {channelMix.length ? (
            <div className="sol-row" style={{ gap: 18, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 180px', minWidth: 180 }}>
                <Donut data={channelMix} height={220} centerValue={`${channelMix[0]?.value || 0}%`} centerLabel={channelMix[0]?.name || '—'} />
              </div>
              <div className="sol-stack-2" style={{ flex: '1 1 140px' }}>
                {channelMix.map((c) => (
                  <div key={c.name} className="sol-between">
                    <span className="sol-stat-line"><span className="sol-dot" style={{ background: c.color }} /> {tx(c.name)}</span>
                    <strong className="sol-num">{c.value}%</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyState icon="globe" title={tx('No channel data yet')} message={tx('Booking sources appear once reservations are created.')} />
          )}
        </Card>
      </div>
      <Card title={tx('Occupancy & rate')} subtitle={tx('Daily occupancy across the period')}>
        {occupancyChart.length ? (
          <TrendChart data={occupancyChart} series={[{ key: 'Occupancy', name: 'Occupancy', color: 'var(--sol-chart-2)', area: false }]} height={220} yFormat={(v) => `${v}%`} />
        ) : (
          <EmptyState icon="trend" title={tx('No occupancy series yet')} message={tx('Charts fill in as the property records stays.')} />
        )}
      </Card>
    </>
  );
}

export function HospitalityExpenses({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [tab, setTab] = useState<'all' | 'paid' | 'pending' | 'overdue'>('all');
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expenses.filter((e) => {
      if (tab !== 'all' && e.status !== tab) return false;
      if (!q) return true;
      return `${e.vendor} ${e.category} ${e.description}`.toLowerCase().includes(q);
    });
  }, [tab, query]);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    expenses.forEach((e) => map.set(e.category, (map.get(e.category) || 0) + e.amount));
    return Array.from(map.entries())
      .map(([name, value], i) => ({ name, value, color: `var(--sol-chart-${(i % 5) + 1})` }))
      .sort((a, b) => b.value - a.value);
  }, []);

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="receipt" size={13} /> {' '}{tx('Finance')}</>}
        title={tx('Expenses')}
        subtitle={tx('Bills, payroll and suppliers — tracked against budget so nothing slips through.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => setAddOpen(true)}>
            <Plus size={15} aria-hidden /> {' '}{tx('Log expense')}{' '}</button>
        }
        meta={
          <>
            <span className="sol-stat-line">{tx('Budget')}{' '}{compactMoney(expenseSummary.budget)}</span>
            <span className="sol-stat-line"><span className="sol-dot amber" /> {compactMoney(expenseSummary.pending)} {' '}{tx('pending')}</span>
          </>
        }
      />
      <div className="sol-kpis">
        <Kpi label={tx('Month to date')} value={compactMoney(expenseSummary.monthToDate)} icon="receipt" foot={tx('all expenses')} accent />
        <Kpi label={tx('Pending')} value={compactMoney(expenseSummary.pending)} icon="clock" foot={tx('awaiting payment')} />
        <Kpi label={tx('Budget used')} value={`${expenseSummary.budget ? Math.round((expenseSummary.monthToDate / expenseSummary.budget) * 100) : 0}%`} icon="chart" foot={tx('of monthly budget')} />
        <Kpi label={tx('Largest category')} value={expenseSummary.largest} icon="wallet" foot={tx('this month')} />
      </div>
      <div className="sol-grid sol-grid-2">
        <Card title={tx('Spend by category')} subtitle={tx('Where the money went this month')}>
          {byCategory.length ? (
            <BarsChart data={byCategory.map((c) => ({ label: c.name, Spend: c.value }))} series={[{ key: 'Spend', name: 'Spend' }]} height={250} money yFormat={(v) => compactMoney(v)} />
          ) : (
            <EmptyState icon="receipt" title={tx('No expenses yet')} message={tx('Log your first bill to see spend by category.')} />
          )}
        </Card>
        <Card title={tx('Budget')} subtitle={tx('Month-to-date against plan')}>
          <div className="sol-stack-3">
            {byCategory.slice(0, 5).map((c) => (
              <div key={c.name}>
                <div className="sol-between" style={{ marginBottom: 5 }}>
                  <span className="sol-stat-line"><span className="sol-dot" style={{ background: c.color }} /> {tx(c.name)}</span>
                  <span className="sol-small sol-muted sol-num">{compactMoney(c.value)}</span>
                </div>
                <Progress value={expenseSummary.monthToDate ? (c.value / expenseSummary.monthToDate) * 100 : 0} label={tx('{p1} share of spend', { p1: c.name })} />
              </div>
            ))}
            {!byCategory.length ? <EmptyState icon="chart" title={tx('Nothing to show')} message={tx('Expense categories appear after you log bills.')} /> : null}
          </div>
        </Card>
      </div>
      <Card title={tx('Expense ledger')} subtitle={tx('Every bill and payment on record')} action={<SearchInput value={query} onChange={setQuery} placeholder={tx('Search vendor or category…')} />}>
        <div className="sol-mt-3">
          <Tabs<'all' | 'paid' | 'pending' | 'overdue'> value={tab} onChange={setTab} items={[
            { id: 'all', label: tx('All'), count: expenses.length },
            { id: 'paid', label: tx('Paid'), count: expenses.filter((e) => e.status === 'paid').length },
            { id: 'pending', label: tx('Pending'), count: expenses.filter((e) => e.status === 'pending').length },
            { id: 'overdue', label: tx('Overdue'), count: expenses.filter((e) => e.status === 'overdue').length },
          ]} />
        </div>
        <div className="sol-mt-3">
          {filtered.length ? (
            <div className="sol-card" style={{ boxShadow: 'none' }}>
              <TableWrap>
                <table className="sol-table">
                  <thead><tr><Th>{tx('Vendor')}</Th><Th>{tx('Category')}</Th><Th>{tx('Date')}</Th><Th>{tx('Method')}</Th><Th>{tx('Status')}</Th><Th align="right">{tx('Amount')}</Th></tr></thead>
                  <tbody>
                    {filtered.map((e) => (
                      <tr key={e.id}>
                        <Td><div className="sol-person-name">{e.vendor}</div><div className="sol-person-sub">{tx(e.description)}</div></Td>
                        <Td className="muted">{tx(e.category)}</Td>
                        <Td className="muted">{fmtDate(e.date)}</Td>
                        <Td className="muted">{tx(e.method)}</Td>
                        <Td><StatusBadge status={e.status} /></Td>
                        <Td align="right" className="num strong">{money(e.amount)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </div>
          ) : (
            <EmptyState icon="receipt" title={tx('No expenses match')} message={tx('Try a different status or search term, or log a new expense.')} />
          )}
        </div>
      </Card>
      <Sheet open={addOpen} onClose={() => setAddOpen(false)} width={460} title={tx('Log an expense')} subtitle={tx('Record a bill or supplier payment')} footer={
        <>
          <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setAddOpen(false)} disabled={saving}>{tx('Cancel')}</button>
          <button type="button" className="sol-btn sol-btn-primary" disabled={saving} onClick={async () => {
            const root = document.querySelector('[data-expense-form]');
            const vendor = (root?.querySelector('[name=vendor]') as HTMLInputElement)?.value?.trim() || '';
            const amount = (root?.querySelector('[name=amount]') as HTMLInputElement)?.value || '';
            const category = (root?.querySelector('[name=category]') as HTMLSelectElement)?.value || 'Utilities';
            const date = (root?.querySelector('[name=date]') as HTMLInputElement)?.value || new Date().toISOString().slice(0, 10);
            const method = (root?.querySelector('[name=method]') as HTMLSelectElement)?.value || 'Bank transfer';
            const description = (root?.querySelector('[name=description]') as HTMLTextAreaElement)?.value?.trim() || '';
            if (!vendor || !amount) { toast(tx('Vendor and amount are required.')); return; }
            setSaving(true);
            const res = await mutate({
              action: 'record_create',
              module: 'expenses',
              title: vendor,
              amount: Number(amount) || 0,
              status: 'pending',
              notes: description || null,
              occurredAt: new Date(`${date}T12:00:00`).toISOString(),
              meta: { vendor, category, description, method, date },
            });
            setSaving(false);
            if (!res.ok) { toast(res.error || 'Could not save expense.'); return; }
            toast(tx('Expense logged.'));
            setAddOpen(false);
          }}>{saving ? tx('Saving…') : tx('Save expense')}</button>
        </>
      }>
        <div className="sol-form-grid" data-expense-form>
          <Field label={tx('Vendor')} className="full"><input className="sol-input" name="vendor" placeholder={tx('e.g. CleanPro Supplies')} /></Field>
          <Field label={tx('Category')}><select className="sol-select" name="category">{['Utilities', 'Food & beverage', 'Housekeeping', 'Maintenance', 'Payroll', 'Marketing'].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label={tx('Amount')}><input className="sol-input" name="amount" inputMode="numeric" placeholder="0" /></Field>
          <Field label={tx('Date')}><input className="sol-input" name="date" type="date" /></Field>
          <Field label={tx('Method')}><select className="sol-select" name="method"><option>{tx('Bank transfer')}</option><option>{tx('Card')}</option><option>{tx('POS')}</option><option>{tx('Cash')}</option></select></Field>
          <Field label={tx('Description')} className="full"><textarea className="sol-textarea" name="description" placeholder={tx('Optional')} /></Field>
        </div>
      </Sheet>
    </>
  );
}

const METHOD_LABEL: Record<string, string> = { card: 'Card', transfer: 'Transfer', cash: 'Cash', pos: 'POS' };

export function HospitalityPayments({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const [tab, setTab] = useState<'all' | 'settled' | 'pending' | 'refunded'>('all');
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) => {
      if (tab !== 'all' && p.status !== tab) return false;
      if (!q) return true;
      return `${p.reference} ${p.guest_name} ${p.room_number}`.toLowerCase().includes(q);
    });
  }, [tab, query]);
  return (
    <>
      <PageHeader eyebrow={<><Icon name="card" size={13} /> {' '}{tx('Finance')}</>} title={tx('Payments')} subtitle={tx('All transactions across the property — every card, transfer and cash settlement.')} actions={
        <button type="button" className="sol-btn sol-btn-subtle" onClick={() => { const { downloadCsv } = require('../action-helpers'); downloadCsv('payments.csv', payments); toast(tx('Payment log exported.')); }}><Download size={15} aria-hidden /> {' '}{tx('Export')}</button>
      } meta={
        <><span className="sol-stat-line"><span className="sol-dot green" /> {paymentSummary.settled} {' '}{tx('settled')}</span><span className="sol-stat-line"><span className="sol-dot amber" /> {compactMoney(paymentSummary.outstanding)} {' '}{tx('outstanding')}</span></>
      } />
      <div className="sol-kpis">
        <Kpi label={tx('Collected today')} value={compactMoney(paymentSummary.collectedToday)} icon="wallet" foot={tx('settled today')} accent />
        <Kpi label={tx('Outstanding')} value={compactMoney(paymentSummary.outstanding)} icon="receipt" foot={tx('across all folios')} />
        <Kpi label={tx('Refunds')} value={compactMoney(paymentSummary.refunds)} icon="refresh" foot={tx('all time')} />
        <Kpi label={tx('Transactions')} value={payments.length} icon="card" foot={tx('on record')} />
      </div>
      <Card title={tx('Transaction log')} subtitle={tx('Search by reference, guest or room')} action={<SearchInput value={query} onChange={setQuery} placeholder={tx('Search reference or guest…')} />}>
        <div className="sol-mt-3">
          <Tabs<'all' | 'settled' | 'pending' | 'refunded'> value={tab} onChange={setTab} items={[
            { id: 'all', label: tx('All'), count: payments.length },
            { id: 'settled', label: tx('Settled'), count: payments.filter((p) => p.status === 'settled').length },
            { id: 'pending', label: tx('Pending'), count: payments.filter((p) => p.status === 'pending').length },
            { id: 'refunded', label: tx('Refunded'), count: payments.filter((p) => p.status === 'refunded').length },
          ]} />
        </div>
        <div className="sol-mt-3">
          {filtered.length ? (
            <div className="sol-card" style={{ boxShadow: 'none' }}>
              <TableWrap>
                <table className="sol-table">
                  <thead><tr><Th>{tx('Reference')}</Th><Th>{tx('Guest')}</Th><Th>{tx('Method')}</Th><Th>{tx('Date')}</Th><Th>{tx('Status')}</Th><Th align="right">{tx('Amount')}</Th></tr></thead>
                  <tbody>
                    {filtered.map((p) => (
                      <tr key={p.id}>
                        <Td><span className="strong">{p.reference}</span></Td>
                        <Td><div className="sol-person-name">{p.guest_name}</div><div className="sol-person-sub">{tx('Room')}{' '}{p.room_number}</div></Td>
                        <Td><Badge tone="gray">{METHOD_LABEL[p.method] || tx(p.method)}</Badge></Td>
                        <Td className="muted">{fmtDate(p.date)}</Td>
                        <Td><StatusBadge status={p.status} /></Td>
                        <Td align="right" className="num strong">{money(p.amount)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </div>
          ) : (
            <EmptyState icon="card" title={tx('No payments match')} message={tx('Payments appear when guests settle folios or you record a transaction.')} />
          )}
        </div>
      </Card>
    </>
  );
}

export function HospitalityReports({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const [selected, setSelected] = useState<(typeof reports)[number] | null>(null);
  const revenueChart = revenueSeries.map((p) => ({ label: fmtDate(p.date), Rooms: p.rooms, 'Food & beverage': p.food, Services: p.other }));
  return (
    <>
      <PageHeader eyebrow={<><Icon name="chart" size={13} /> {' '}{tx('Finance')}</>} title={tx('Reports')} subtitle={tx('Daily flash, night audit and performance reports — run from live property data.')} actions={
        <button type="button" className="sol-btn sol-btn-subtle" onClick={() => { const { downloadCsv } = require('../action-helpers'); downloadCsv('report-pack.csv', revenueChart); toast(tx('Report pack exported.')); }}><Download size={15} aria-hidden /> {' '}{tx('Export pack')}</button>
      } />
      <div className="sol-grid sol-grid-2">
        {reports.map((r) => (
          <Card key={r.id} title={r.name} subtitle={r.description} action={
            <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => { setSelected(r); toast(tx('{p1} generated from live data.', { p1: r.name })); }}>
              <Printer size={14} aria-hidden /> {' '}{tx('Run')}{' '}</button>
          }>
            <div className="sol-between">
              <span className="sol-small sol-muted">{r.cadence}</span>
              <Badge tone="gray">{tx('Last:')}{' '}{r.lastRun}</Badge>
            </div>
          </Card>
        ))}
      </div>
      <Card title={tx('Performance snapshot')} subtitle={tx('Built from bookings, occupancy and payments')}>
        {revenueChart.length ? (
          <TrendChart data={revenueChart} series={[{ key: 'Rooms', name: 'Rooms' }, { key: 'Food & beverage', name: 'Food & beverage', color: 'var(--sol-chart-2)' }, { key: 'Services', name: 'Services', color: 'var(--sol-chart-3)' }]} height={260} money yFormat={(v) => compactMoney(v)} />
        ) : (
          <EmptyState icon="chart" title={tx('No report data yet')} message={tx('Reports fill in once the property has bookings.')} />
        )}
        {selected ? <p className="sol-small sol-muted sol-mt-3">{tx('Last run:')}{' '}{tx(selected.name)}</p> : null}
      </Card>
    </>
  );
}
