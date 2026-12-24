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
  SearchInput,
  Sheet,
  StatusBadge,
  TableWrap,
  Tabs,
  Td,
  Th,
  useToast,
} from '../primitives';
import { Donut, Legend } from '../charts';
import { Icon } from '../icons';
import { fmtDate, money, titleCase } from '../format';
import { invoices, paymentSummary, payments } from './mock';
import type { HealthPayment } from '../types';
import { downloadCsv } from '../action-helpers';
import { useSolutionsLive } from '../live';

type TabId = 'all' | 'settled' | 'pending' | 'refunded';

const METHODS: HealthPayment['method'][] = ['card', 'transfer', 'cash', 'pos', 'insurance'];

export function HealthcarePayments() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [tab, setTab] = useState<TabId>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<HealthPayment | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const [form, setForm] = useState({
    invoice: invoices.find((i) => i.status !== 'paid')?.number || invoices[0].number,
    amount: '45000',
    method: 'transfer',
  });

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments
      .filter((p) => (tab === 'all' ? true : p.status === tab))
      .filter((p) =>
        q
          ? p.patient_name.toLowerCase().includes(q) ||
            p.reference.toLowerCase().includes(q) ||
            p.invoice_number.toLowerCase().includes(q)
          : true,
      );
  }, [tab, query]);

  const methodMix = METHODS.map((m) => ({
    name: titleCase(m),
    value: payments.filter((p) => p.method === m).length,
  })).filter((m) => m.value > 0);

  const invoiceForPayment = invoices.find((i) => i.number === form.invoice);

  return (
    <>
      <PageHeader
        eyebrow={tx('Finance')}
        title={tx('Payments')}
        subtitle={tx('Collections, settlement status and refunds across every payment channel.')}
        meta={
          <>
            <Badge tone="green" dot>
              {paymentSummary.settled} {' '}{tx('settled')}{' '}</Badge>
            <span className="sol-small sol-muted">
              {money(paymentSummary.collectedToday)} {' '}{tx('collected today')}{' '}</span>
          </>
        }
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => setRecordOpen(true)}>
            <Plus size={15} aria-hidden /> {' '}{tx('Record payment')}{' '}</button>
        }
      />

      <div className="sol-kpis">
        <Kpi
          label={tx('Collected today')}
          value={money(paymentSummary.collectedToday)}
          icon="wallet"
          delta="+12.8%"
          deltaDir="up"
          foot={tx('vs yesterday')}
          accent
        />
        <Kpi
          label={tx('Settled payments')}
          value={paymentSummary.settled}
          icon="checkCircle"
          foot={tx('Cleared into the clinic account')}
        />
        <Kpi
          label={tx('Pending')}
          value={money(paymentSummary.pending)}
          icon="clock"
          foot={tx('Awaiting confirmation')}
        />
        <Kpi
          label={tx('Refunds')}
          value={money(paymentSummary.refunds)}
          icon="refresh"
          foot={tx('Processed this month')}
        />
      </div>

      <div className="sol-grid sol-grid-main sol-mt-3">
        <Card
          title={tx('Payments')}
          subtitle={tx('{p1} transactions in view', { p1: list.length })}
          flush
          action={
            <Tabs
              ariaLabel="Payment filters"
              items={[
                { id: 'all', label: tx('All'), count: payments.length },
                { id: 'settled', label: tx('Settled'), count: payments.filter((p) => p.status === 'settled').length },
                { id: 'pending', label: tx('Pending'), count: payments.filter((p) => p.status === 'pending').length },
                { id: 'refunded', label: tx('Refunded'), count: payments.filter((p) => p.status === 'refunded').length },
              ]}
              value={tab}
              onChange={setTab}
            />
          }
        >
          <div className="sol-card-body" style={{ paddingBottom: 0 }}>
            <div className="sol-toolbar">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder={tx('Search patient, reference or invoice…')}
                ariaLabel="Search payments"
              />
            </div>
          </div>
          <TableWrap>
            <table className="sol-table">
              <thead>
                <tr>
                  <Th>{tx('Reference')}</Th>
                  <Th>{tx('Patient')}</Th>
                  <Th>{tx('Method')}</Th>
                  <Th>{tx('Date')}</Th>
                  <Th align="right">{tx('Amount')}</Th>
                  <Th>{tx('Status')}</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} data-clickable="true" onClick={() => setSelected(p)}>
                    <Td>
                      <div className="sol-list-title">{p.reference}</div>
                      <div className="sol-list-sub">{p.invoice_number}</div>
                    </Td>
                    <Td>{p.patient_name}</Td>
                    <Td>
                      <Badge tone="gray">{titleCase(p.method)}</Badge>
                    </Td>
                    <Td className="muted">{fmtDate(p.date)}</Td>
                    <Td align="right" className="strong">
                      {money(p.amount)}
                    </Td>
                    <Td>
                      <StatusBadge status={p.status} />
                    </Td>
                  </tr>
                ))}
                {!list.length ? (
                  <tr>
                    <Td colSpan={6}>
                      <div className="sol-empty">
                        <span className="sol-empty-icon">
                          <Icon name="card" size={20} />
                        </span>
                        <h4>{tx('No payments in this view')}</h4>
                        <p>{tx('Change the filter to see other transactions.')}</p>
                      </div>
                    </Td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </TableWrap>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Payment mix')} subtitle={tx('Transactions by channel')}>
            <Donut data={methodMix} height={190} centerValue={`${payments.length}`} centerLabel="Payments" />
            <div className="sol-mt-3">
              <Legend items={methodMix.map((m) => ({ name: m.name, value: String(m.value) }))} />
            </div>
          </Card>

          <Card title={tx('Reconciliation')} subtitle={tx('Today’s settlement')}>
            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('Collected')}</span>
                <strong>{money(paymentSummary.collectedToday)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Pending')}</span>
                <strong>{money(paymentSummary.pending)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Refunds')}</span>
                <strong>{money(paymentSummary.refunds)}</strong>
              </div>
              <div className="sol-kv-row total">
                <span>{tx('Net position')}</span>
                <strong>{money(paymentSummary.collectedToday - paymentSummary.refunds)}</strong>
              </div>
            </div>
            <button
              type="button"
              className="sol-btn sol-btn-subtle sol-btn-sm sol-full sol-mt-3"
              onClick={() => { const { downloadCsv } = require('../action-helpers'); downloadCsv('settlement-report.csv', list); toast(tx('Settlement report exported.')); }}
            >
              <Icon name="chart" size={14} /> {' '}{tx('Export settlement')}{' '}</button>
          </Card>
        </div>
      </div>

      <Sheet
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.reference || 'Payment'}
        subtitle={selected ? `${selected.patient_name} · ${selected.invoice_number}` : undefined}
        width={400}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => {
                window.print();
                setSelected(null);
              }}
            >
              {tx('View receipt')}{' '}</button>
          </>
        }
      >
        {selected ? (
          <div className="sol-stack-3">
            <div className="sol-row sol-between">
              <div>
                <div className="sol-person-name">{money(selected.amount)}</div>
                <div className="sol-person-sub">{fmtDate(selected.date, { weekday: true, year: true })}</div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('Reference')}</span>
                <strong>{selected.reference}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Patient')}</span>
                <strong>{selected.patient_name}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Invoice')}</span>
                <strong>{selected.invoice_number}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Method')}</span>
                <strong>{titleCase(selected.method)}</strong>
              </div>
            </div>

            <div className="sol-row sol-gap-2 sol-wrap">
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={async () => {
                  if (!window.confirm(tx('Mark {p1} as refunded?', { p1: selected.reference }))) return;
                  const res = await mutate({ action: 'record_update', id: selected.id, status: 'refunded' });
                  if (!res.ok) {
                    toast(res.error || 'Could not record the refund.');
                    return;
                  }
                  toast(tx('{p1} marked as refunded.', { p1: selected.reference }));
                  setSelected(null);
                }}
              >
                <Icon name="refresh" size={14} /> {' '}{tx('Refund')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-ghost sol-btn-sm"
                onClick={() => toast(tx('Payment link resent to {p1}.', { p1: selected.patient_name }))}
              >
                {tx('Resend receipt')}{' '}</button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        title={tx('Record a payment')}
        subtitle={tx('Apply a payment to an open invoice.')}
        width={440}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setRecordOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={async () => {
                if (!Number(form.amount)) {
                  toast(tx('Enter the amount received to record the payment.'));
                  return;
                }
                const invoice = invoices.find((i) => i.number === form.invoice);
                const res = await mutate({
                  action: 'record_create',
                  module: 'payments',
                  title: invoice?.patient_name || form.invoice,
                  amount: Number(form.amount),
                  status: 'completed',
                  meta: {
                    reference: `PAY-${Date.now().toString(36).toUpperCase()}`,
                    patient_name: invoice?.patient_name || '',
                    invoice_number: form.invoice,
                    method: form.method,
                  },
                });
                if (!res.ok) {
                  toast(res.error || 'Could not record the payment.');
                  return;
                }
                if (invoice?.id) {
                  await mutate({
                    action: 'billing_update',
                    id: invoice.id,
                    paidAmount: Number(invoice.paid || 0) + Number(form.amount),
                  });
                }
                toast(tx('{p1} recorded against {p2}.', { p1: money(Number(form.amount)), p2: form.invoice }));
                setRecordOpen(false);
              }}
            >
              <Icon name="check" size={15} /> {' '}{tx('Record payment')}{' '}</button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Invoice')} className="full">
            <select
              className="sol-select"
              value={form.invoice}
              onChange={(e) => setForm({ ...form, invoice: e.target.value })}
            >
              {invoices.map((i) => (
                <option key={i.id} value={i.number}>
                  {i.number} · {i.patient_name} · {money(Math.max(0, i.amount - i.paid))} {' '}{tx('due')}{' '}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('Amount received')}>
            <input
              type="number"
              min={0}
              className="sol-input"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
          </Field>
          <Field label={tx('Method')}>
            <select
              className="sol-select"
              value={form.method}
              onChange={(e) => setForm({ ...form, method: e.target.value })}
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {titleCase(m)}
                </option>
              ))}
            </select>
          </Field>
          {invoiceForPayment ? (
            <div className="sol-full sol-small sol-muted">
              {invoiceForPayment.patient_name} {' '}{tx('· balance')}{' '}
              {money(Math.max(0, invoiceForPayment.amount - invoiceForPayment.paid))} {' '}{tx('· payer')}{' '}
              {invoiceForPayment.payer}
            </div>
          ) : null}
        </div>
      </Sheet>
    </>
  );
}
