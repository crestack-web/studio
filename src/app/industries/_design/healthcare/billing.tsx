'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  Badge,
  Card,
  Field,
  Kpi,
  PageHeader,
  Progress,
  SearchInput,
  Sheet,
  StatusBadge,
  TableWrap,
  Tabs,
  Td,
  Th,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { addDays, fmtDate, money, todayISO } from '../format';
import { billingSummary, invoices, patients } from './mock';
import type { Invoice, InvoiceStatus } from '../types';
import { useSolutionsLive } from '../live';

type TabId = 'all' | InvoiceStatus;

export function HealthcareBilling() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const today = todayISO();
  const [tab, setTab] = useState<TabId>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    patient: patients[0]?.full_name || '',
    service: 'Consultation',
    amount: '22000',
    payer: 'Self-pay',
    due: addDays(today, 7),
  });

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices
      .filter((i) => (tab === 'all' ? true : i.status === tab))
      .filter((i) =>
        q
          ? i.patient_name.toLowerCase().includes(q) ||
            i.number.toLowerCase().includes(q) ||
            i.payer.toLowerCase().includes(q)
          : true,
      );
  }, [tab, query]);

  const collectionRate = Math.round((billingSummary.collectedMTD / billingSummary.billedMTD) * 100);
  const balanceOf = (i: Invoice) => Math.max(0, i.amount - i.paid);

  return (
    <>
      <PageHeader
        eyebrow={tx('Finance')}
        title={tx('Billing')}
        subtitle={tx('Invoices, HMO claims and outstanding balances across the clinic.')}
        meta={
          <>
            <Badge tone="accent" dot>
              {collectionRate}{tx('% collected')}{' '}</Badge>
            <span className="sol-small sol-muted">{invoices.length} {' '}{tx('invoices in view')}</span>
          </>
        }
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={15} aria-hidden /> {' '}{tx('New invoice')}{' '}</button>
        }
      />

      <div className="sol-kpis">
        <Kpi
          label={tx('Billed this month')}
          value={money(billingSummary.billedMTD)}
          icon="receipt"
          foot={tx('Target {p1}', { p1: money(billingSummary.target) })}
          accent
        />
        <Kpi
          label={tx('Collected')}
          value={money(billingSummary.collectedMTD)}
          icon="wallet"
          delta={`${collectionRate}%`}
          deltaDir="up"
          foot={tx('of invoices raised')}
        />
        <Kpi
          label={tx('Outstanding')}
          value={money(billingSummary.outstanding)}
          icon="clock"
          foot={tx('{p1} invoices open', { p1: invoices.filter((i) => balanceOf(i) > 0).length })}
        />
        <Kpi
          label={tx('Overdue')}
          value={money(billingSummary.overdue)}
          icon="alert"
          delta={tx('{p1} accounts', { p1: invoices.filter((i) => i.status === 'overdue').length })}
          deltaDir="flat"
          foot={tx('Past due date')}
        />
      </div>

      <Card className="sol-mt-3">
        <div className="sol-between">
          <div>
            <div className="sol-card-title">{tx('Monthly collection target')}</div>
            <div className="sol-small sol-muted sol-mt-2">
              {money(billingSummary.collectedMTD)} {' '}{tx('collected of')}{' '}{money(billingSummary.target)}
            </div>
          </div>
          <strong className="sol-num">{Math.round((billingSummary.collectedMTD / billingSummary.target) * 100)}%</strong>
        </div>
        <div className="sol-mt-3">
          <Progress
            value={(billingSummary.collectedMTD / billingSummary.target) * 100}
            tone="green"
            label={tx('Monthly collection target')}
          />
        </div>
      </Card>

      <Card className="sol-mt-3" flush>
        <div className="sol-card-body" style={{ paddingBottom: 0 }}>
          <div className="sol-toolbar">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={tx('Search invoice, patient or payer…')}
              ariaLabel="Search invoices"
            />
            <Tabs
              ariaLabel="Invoice filters"
              items={[
                { id: 'all', label: tx('All'), count: invoices.length },
                { id: 'pending', label: tx('Pending'), count: invoices.filter((i) => i.status === 'pending').length },
                {
                  id: 'partially_paid',
                  label: tx('Part paid'),
                  count: invoices.filter((i) => i.status === 'partially_paid').length,
                },
                { id: 'paid', label: tx('Paid'), count: invoices.filter((i) => i.status === 'paid').length },
                { id: 'overdue', label: tx('Overdue'), count: invoices.filter((i) => i.status === 'overdue').length },
              ]}
              value={tab}
              onChange={setTab}
            />
          </div>
        </div>

        <TableWrap>
          <table className="sol-table">
            <thead>
              <tr>
                <Th>{tx('Invoice')}</Th>
                <Th>{tx('Patient')}</Th>
                <Th>{tx('Payer')}</Th>
                <Th align="right">{tx('Amount')}</Th>
                <Th align="right">{tx('Balance')}</Th>
                <Th>{tx('Status')}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.id} data-clickable="true" onClick={() => setSelected(i)}>
                  <Td>
                    <div className="sol-list-title">{i.number}</div>
                    <div className="sol-list-sub">
                      {fmtDate(i.date)} {' '}{tx('· due')}{' '}{fmtDate(i.due_date)}
                    </div>
                  </Td>
                  <Td>
                    <div className="sol-list-title" style={{ fontSize: 12 }}>
                      {i.patient_name}
                    </div>
                    <div className="sol-list-sub">{i.services.length} {' '}{tx('service')}{i.services.length > 1 ? tx('s') : ''}</div>
                  </Td>
                  <Td>
                    <Badge tone={i.payer === 'HMO' ? 'violet' : i.payer === 'Corporate' ? 'blue' : 'gray'}>
                      {i.payer}
                    </Badge>
                  </Td>
                  <Td align="right" className="strong">
                    {money(i.amount)}
                  </Td>
                  <Td align="right" className={balanceOf(i) > 0 ? 'strong' : 'muted'}>
                    {balanceOf(i) > 0 ? money(balanceOf(i)) : '—'}
                  </Td>
                  <Td>
                    <StatusBadge status={i.status} />
                  </Td>
                </tr>
              ))}
              {!list.length ? (
                <tr>
                  <Td colSpan={6}>
                    <div className="sol-empty">
                      <span className="sol-empty-icon">
                        <Icon name="receipt" size={20} />
                      </span>
                      <h4>{tx('No invoices in this view')}</h4>
                      <p>{tx('Change the filter or create a new invoice.')}</p>
                    </div>
                  </Td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </TableWrap>
      </Card>

      <Sheet
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.number || 'Invoice'}
        subtitle={selected ? `${selected.patient_name} · ${selected.payer} · ${fmtDate(selected.date)}` : undefined}
        width={460}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => {
                toast(
                  selected && balanceOf(selected) > 0
                    ? `Payment recorded for ${selected.number}.`
                    : `${selected?.number} receipt opened.`,
                );
                setSelected(null);
              }}
            >
              {selected && balanceOf(selected) > 0 ? tx('Record payment') : tx('View receipt')}
            </button>
          </>
        }
      >
        {selected ? (
          <div className="sol-stack-3">
            <div className="sol-row sol-between">
              <div>
                <div className="sol-person-name">{selected.number}</div>
                <div className="sol-person-sub">
                  {tx('Due')}{' '}{fmtDate(selected.due_date, { year: true })}
                </div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div>
              <div className="sol-label">{tx('Services')}</div>
              <div className="sol-kv sol-mt-2">
                {selected.services.map((s) => (
                  <div key={s.name} className="sol-kv-row">
                    <span>{tx(s.name)}</span>
                    <strong>{money(s.amount)}</strong>
                  </div>
                ))}
                <div className="sol-kv-row total">
                  <span>{tx('Total')}</span>
                  <strong>{money(selected.amount)}</strong>
                </div>
                <div className="sol-kv-row">
                  <span>{tx('Paid')}</span>
                  <strong>{money(selected.paid)}</strong>
                </div>
                <div className="sol-kv-row">
                  <span>{tx('Balance')}</span>
                  <strong>{money(balanceOf(selected))}</strong>
                </div>
              </div>
            </div>

            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('Patient')}</span>
                <strong>{selected.patient_name}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Payer')}</span>
                <strong>{selected.payer}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Issued')}</span>
                <strong>{fmtDate(selected.date, { year: true })}</strong>
              </div>
            </div>

            <div className="sol-row sol-gap-2 sol-wrap">
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={() => toast(tx('Invoice {p1} queued for HMO submission.', { p1: selected.number }))}
              >
                <Icon name="mail" size={14} /> {' '}{tx('Send to payer')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={() => window.print()}
              >
                <Icon name="receipt" size={14} /> {' '}{tx('Print')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-ghost sol-btn-sm"
                onClick={() => toast(tx('Payment plan started for {p1}.', { p1: selected.patient_name }))}
              >
                {tx('Payment plan')}{' '}</button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tx('Create an invoice')}
        subtitle={tx('Raise a bill for a patient or their payer.')}
        width={460}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setCreateOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={async () => {
                if (!form.service.trim() || !Number(form.amount)) {
                  toast(tx('Add a service and amount to create the invoice.'));
                  return;
                }
                const patient = patients.find((p) => p.full_name === form.patient);
                const res = await mutate({
                  action: 'billing_create',
                  patientId: patient?.id,
                  patientName: form.patient,
                  description: form.service.trim(),
                  amount: Number(form.amount),
                  payer: form.payer,
                  due_date: form.due,
                });
                if (!res.ok) {
                  toast(res.error || 'Could not create the invoice.');
                  return;
                }
                toast(tx('Invoice for {p1} created.', { p1: form.patient }));
                setCreateOpen(false);
              }}
            >
              <Icon name="receipt" size={15} /> {' '}{tx('Create invoice')}{' '}</button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Patient')} className="full">
            <select
              className="sol-select"
              value={form.patient}
              onChange={(e) => setForm({ ...form, patient: e.target.value })}
            >
              {patients.map((p) => (
                <option key={p.id}>{p.full_name}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('Payer')}>
            <select
              className="sol-select"
              value={form.payer}
              onChange={(e) => setForm({ ...form, payer: e.target.value })}
            >
              {['Self-pay', 'HMO', 'Corporate', 'Insurance'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('Due date')}>
            <input
              type="date"
              className="sol-input"
              value={form.due}
              onChange={(e) => setForm({ ...form, due: e.target.value })}
            />
          </Field>
          <Field label={tx('Service')} className="full">
            <input
              className="sol-input"
              value={form.service}
              onChange={(e) => setForm({ ...form, service: e.target.value })}
              placeholder={tx('e.g. Consultation')}
            />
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
        </div>
      </Sheet>
    </>
  );
}
