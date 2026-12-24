'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Card,
  Chips,
  Field,
  Kpi,
  PageHeader,
  SearchInput,
  Sheet,
  StatusBadge,
  Switch,
  TableWrap,
  Td,
  Th,
  useToast,
} from '../primitives';
import { Donut, Legend } from '../charts';
import { Icon } from '../icons';
import { compactMoney, fmtDate, money, todayISO } from '../format';
import { expenses, expensesSummary, projects, team } from './mock';
import type { ProExpense, ProExpenseStatus } from '../types';
import { downloadCsv } from '../action-helpers';
import { useSolutionsLive } from '../live';

type Filter = 'all' | ProExpenseStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'recorded', label: 'Recorded' },
];

const CATEGORIES = [
  'Software',
  'Production',
  'Travel',
  'Client entertainment',
  'Assets',
  'Premises',
  'Media',
  'Logistics',
  'Other',
];

const CATEGORY_COLORS = [
  'var(--sol-chart-1)',
  'var(--sol-chart-2)',
  'var(--sol-chart-3)',
  'var(--sol-chart-4)',
  'var(--sol-chart-5)',
  '#94a3b8',
];

export function ProfessionalExpenses() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ProExpense | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    vendor: '',
    category: CATEGORIES[0],
    description: '',
    amount: '50000',
    date: todayISO(),
    member: team[0]?.full_name || '',
    project: '',
    billable: true,
  });

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expenses
      .filter((e) => (filter === 'all' ? true : e.status === filter))
      .filter((e) =>
        q
          ? e.vendor.toLowerCase().includes(q) ||
            e.description.toLowerCase().includes(q) ||
            e.category.toLowerCase().includes(q) ||
            (e.project_name || '').toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [filter, query]);

  const byCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of expenses) map[e.category] = (map[e.category] || 0) + e.amount;
    return Object.entries(map)
      .map(([name, value], i) => ({
        name,
        value,
        color: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
      }))
      .sort((a, b) => b.value - a.value);
  }, []);

  const create = async () => {
    if (!form.vendor.trim() || !form.description.trim()) {
      toast(tx('Add a vendor and description to continue.'));
      return;
    }
    const res = await mutate({
      action: 'record_create',
      module: 'expenses',
      title: form.vendor.trim(),
      amount: Number(form.amount) || 0,
      status: 'recorded',
      notes: form.description.trim(),
      meta: {
        vendor: form.vendor.trim(),
        category: form.category,
        description: form.description.trim(),
        date: form.date,
        member: form.member,
        project_name: form.project || undefined,
        billable: form.billable,
      },
    });
    if (!res.ok) {
      toast(res.error || 'Could not record the expense.');
      return;
    }
    toast(tx('{p1} recorded for {p2}.', { p1: form.description.trim(), p2: money(Number(form.amount) || 0) }));
    setCreateOpen(false);
    setForm({ ...form, vendor: '', description: '', amount: '50000' });
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="wallet" size={13} /> {' '}{tx('Finance')}{' '}</>
        }
        title={tx('Expenses')}
        subtitle={tx('Studio costs, production spend and client-billable purchases in one ledger.')}
        meta={
          <>
            <Badge tone="accent" dot>
              {compactMoney(expensesSummary.total)} {' '}{tx('recorded')}{' '}</Badge>
            <span className="sol-small sol-muted">
              {compactMoney(expensesSummary.pending)} {' '}{tx('awaiting approval')}{' '}</span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="sol-btn sol-btn-subtle"
              onClick={() => { downloadCsv('expenses.csv', list); toast(tx('Expense ledger exported as CSV.')); }}
            >
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => setCreateOpen(true)}
            >
              <Plus size={15} aria-hidden /> {' '}{tx('Add expense')}{' '}</button>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi
          label={tx('Total spend')}
          value={compactMoney(expensesSummary.total)}
          icon="wallet"
          foot={tx('{p1} expenses recorded', { p1: expenses.length })}
          accent
        />
        <Kpi
          label={tx('Pending approval')}
          value={compactMoney(expensesSummary.pending)}
          icon="clock"
          foot={tx('{p1} awaiting sign-off', { p1: expenses.filter((e) => e.status === 'pending').length })}
        />
        <Kpi
          label={tx('Client billable')}
          value={compactMoney(expensesSummary.billable)}
          icon="receipt"
          foot={tx('{p1} recharged to clients', { p1: expenses.filter((e) => e.billable).length })}
        />
        <Kpi
          label={tx('Categories')}
          value={byCategory.length}
          icon="layers"
          foot={tx('Largest: {p1}', { p1: byCategory[0]?.name || '—' })}
        />
      </div>

      <div className="sol-split sol-mt-3">
        <Card flush>
          <div className="sol-card-body" style={{ paddingTop: 16 }}>
            <div className="sol-toolbar">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder={tx('Search vendors, descriptions or categories…')}
                ariaLabel="Search expenses"
              />
              <div className="sol-toolbar-spacer" />
              <Chips
                items={FILTERS.map((f) => ({
                  ...f,
                  count:
                    f.id === 'all'
                      ? expenses.length
                      : expenses.filter((e) => e.status === f.id).length,
                }))}
                value={filter}
                onChange={setFilter}
              />
            </div>
          </div>

          <TableWrap>
            <table className="sol-table">
              <thead>
                <tr>
                  <Th>{tx('Expense')}</Th>
                  <Th>{tx('Category')}</Th>
                  <Th>{tx('Project')}</Th>
                  <Th>{tx('Date')}</Th>
                  <Th align="right">{tx('Amount')}</Th>
                  <Th>{tx('Status')}</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id} data-clickable="true" onClick={() => setSelected(e)}>
                    <Td>
                      <div className="sol-list-title">{e.vendor}</div>
                      <div className="sol-list-sub">{tx(e.description)}</div>
                    </Td>
                    <Td className="muted">{tx(e.category)}</Td>
                    <Td className="muted">{e.project_name || tx('Studio overhead')}</Td>
                    <Td className="muted">{fmtDate(e.date)}</Td>
                    <Td align="right" className="num strong">
                      {money(e.amount)}
                    </Td>
                    <Td>
                      <StatusBadge status={e.status} />
                    </Td>
                  </tr>
                ))}
                {!list.length ? (
                  <tr>
                    <Td colSpan={6}>
                      <div className="sol-empty">
                        <span className="sol-empty-icon">
                          <Icon name="wallet" size={20} />
                        </span>
                        <h4>{tx('No expenses in this view')}</h4>
                        <p>{tx('Try a different status or search.')}</p>
                      </div>
                    </Td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </TableWrap>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Spend by category')} subtitle={tx('Share of recorded expenses')}>
            <Donut
              data={byCategory}
              height={210}
              centerValue={`${Math.round(((byCategory[0]?.value ?? 0) / Math.max(1, expensesSummary.total)) * 100)}%`}
              centerLabel={byCategory[0]?.name}
            />
            <div className="sol-mt-3">
              <Legend
                items={byCategory.slice(0, 6).map((c) => ({
                  name: c.name,
                  color: c.color,
                  value: compactMoney(c.value),
                }))}
              />
            </div>
          </Card>

          <Card title={tx('Approvals')} subtitle={tx('Pending expenses need a decision')}>
            <div className="sol-stack-2">
              {expenses
                .filter((e) => e.status === 'pending')
                .map((e) => (
                  <div key={e.id} className="sol-between">
                    <div>
                      <div className="sol-list-title">{e.vendor}</div>
                      <div className="sol-small sol-muted">
                        {tx(e.category)} · {money(e.amount)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="sol-btn sol-btn-subtle sol-btn-sm"
                      onClick={async () => {
                        const res = await mutate({ action: 'record_update', id: e.id, status: 'approved' });
                        toast(res.ok ? `${e.vendor} expense approved.` : res.error || 'Could not approve the expense.');
                      }}
                    >
                      {tx('Approve')}{' '}</button>
                  </div>
                ))}
              {!expenses.filter((e) => e.status === 'pending').length ? (
                <div className="sol-small sol-muted">{tx('Everything is approved.')}</div>
              ) : null}
            </div>
          </Card>
        </div>
      </div>

      <Sheet
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.vendor || 'Expense'}
        subtitle={selected ? `${selected.category} · ${fmtDate(selected.date, { year: true })}` : undefined}
        width={450}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            {selected?.status === 'pending' ? (
              <button
                type="button"
                className="sol-btn sol-btn-primary"
                onClick={async () => {
                  const res = await mutate({ action: 'record_update', id: selected.id, status: 'approved' });
                  if (!res.ok) {
                    toast(res.error || 'Could not approve the expense.');
                    return;
                  }
                  toast(tx('{p1} expense approved.', { p1: selected.vendor }));
                  setSelected(null);
                }}
              >
                <Icon name="checkCircle" size={15} /> {' '}{tx('Approve expense')}{' '}</button>
            ) : (
              <button
                type="button"
                className="sol-btn sol-btn-primary"
                onClick={() => {
                  toast(tx('{p1} receipt opened.', { p1: selected?.vendor ?? '' }));
                  setSelected(null);
                }}
              >
                <Icon name="receipt" size={15} /> {' '}{tx('View receipt')}{' '}</button>
            )}
          </>
        }
      >
        {selected ? (
          <div className="sol-stack-3">
            <div className="sol-row sol-between">
              <StatusBadge status={selected.status} />
              <span className="sol-h1" style={{ fontSize: 22 }}>
                {money(selected.amount)}
              </span>
            </div>

            <p className="sol-small sol-muted" style={{ lineHeight: 1.6 }}>
              {tx(selected.description)}
            </p>

            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('Category')}</span>
                <strong>{tx(selected.category)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Recorded by')}</span>
                <strong>{selected.member}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Project')}</span>
                <strong>{selected.project_name || tx('Studio overhead')}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Client billable')}</span>
                <strong>{selected.billable ? tx('Yes') : tx('No')}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Date')}</span>
                <strong>{fmtDate(selected.date, { weekday: true, year: true })}</strong>
              </div>
            </div>

            <div className="sol-row sol-gap-2 sol-wrap">
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={async () => {
                  const res = await mutate({ action: 'record_update', id: selected.id, meta: { billable: true } });
                  toast(res.ok ? `${selected.vendor} expense marked for recharging.` : res.error || 'Could not update the expense.');
                }}
              >
                <Icon name="receipt" size={14} /> {' '}{tx('Recharge to client')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-ghost sol-btn-sm"
                onClick={async () => {
                  if (!window.confirm(tx('Reject and remove the {p1} expense?', { p1: selected.vendor }))) return;
                  const res = await mutate({ action: 'record_delete', id: selected.id });
                  if (!res.ok) {
                    toast(res.error || 'Could not reject the expense.');
                    return;
                  }
                  toast(tx('{p1} expense rejected.', { p1: selected.vendor }));
                  setSelected(null);
                }}
              >
                {tx('Reject')}{' '}</button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tx('Add an expense')}
        subtitle={tx('Record a studio or project cost.')}
        width={500}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setCreateOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={create}>
              <Icon name="plus" size={15} /> {' '}{tx('Save expense')}{' '}</button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Vendor')} className="full">
            <input
              className="sol-input"
              value={form.vendor}
              onChange={(e) => setForm({ ...form, vendor: e.target.value })}
              placeholder={tx('e.g. Verdant print lab')}
            />
          </Field>
          <Field label={tx('Description')} className="full">
            <input
              className="sol-input"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder={tx('What was purchased?')}
            />
          </Field>
          <Field label={tx('Category')}>
            <select
              className="sol-select"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('Amount')}>
            <input
              type="number"
              min={0}
              className="sol-input"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
          </Field>
          <Field label={tx('Date')}>
            <input
              type="date"
              className="sol-input"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </Field>
          <Field label={tx('Recorded by')}>
            <select
              className="sol-select"
              value={form.member}
              onChange={(e) => setForm({ ...form, member: e.target.value })}
            >
              {team.map((m) => (
                <option key={m.id}>{m.full_name}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('Project')} className="full" hint={tx('Leave empty for studio overhead.')}>
            <select
              className="sol-select"
              value={form.project}
              onChange={(e) => setForm({ ...form, project: e.target.value })}
            >
              <option value="">{tx('Studio overhead')}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {tx(p.name)}
                </option>
              ))}
            </select>
          </Field>
          <div className="full sol-settings-row" style={{ paddingTop: 4, borderBottom: 0 }}>
            <div className="sol-settings-row-text">
              <strong>{tx('Recharge to client')}</strong>
              <small>{tx('Add this cost to the project&rsquo;s next invoice.')}</small>
            </div>
            <Switch
              checked={form.billable}
              onChange={(v) => setForm({ ...form, billable: v })}
              label={tx('Recharge to client')}
            />
          </div>
          <div className="full sol-row sol-gap-2 sol-small sol-muted">
            <Avatar name={form.member} size="sm" />
            {tx('Recorded by')}{' '}{form.member}
          </div>
        </div>
      </Sheet>
    </>
  );
}
