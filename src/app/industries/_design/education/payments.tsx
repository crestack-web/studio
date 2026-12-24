'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Avatar, Badge, Card, Field, Kpi, PageHeader, Progress, SearchInput, Sheet, StatusBadge, TableWrap, Td, Th, useToast } from '../primitives';
import { Icon } from '../icons';
import { compactMoney, money } from '../format';
import { payments, paymentSummary, students } from './mock';
import { useSolutionsLive } from '../live';
import { downloadCsv } from '../action-helpers';

const METHOD_LABEL: Record<string, string> = {
  cash: 'Cash',
  transfer: 'Bank transfer',
  card: 'Card',
  pos: 'POS',
};

export function EducationPayments() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    student: students[0]?.full_name || '',
    amount: '',
    method: 'transfer',
    status: 'settled',
    invoice: '',
    note: '',
  });

  const recordPayment = async () => {
    const amount = Number(form.amount);
    if (!form.student || !amount || amount <= 0) {
      toast(tx('Choose a student and enter an amount.'));
      return;
    }
    const student = students.find((s) => s.full_name === form.student);
    setSaving(true);
    const res = await mutate({
      action: 'fee_create',
      studentId: student?.id,
      studentName: form.student,
      className: student?.class_name,
      amount,
      method: form.method,
      status: form.status,
      invoiceNumber: form.invoice.trim() || undefined,
      note: form.note.trim() || undefined,
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not record the payment.');
      return;
    }
    toast(tx('{p1} recorded for {p2}.', { p1: money(amount), p2: form.student }));
    setForm({ ...form, amount: '', invoice: '', note: '' });
    setOpen(false);
  };

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter(
      (p) => !q || p.student_name.toLowerCase().includes(q) || p.reference.toLowerCase().includes(q) || p.invoice_number.toLowerCase().includes(q),
    );
  }, [query]);

  const settledTotal = payments.filter((p) => p.status === 'settled').reduce((s, p) => s + p.amount, 0);
  const pendingTotal = payments.filter((p) => p.status === 'pending').reduce((s, p) => s + p.amount, 0);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="card" size={13} /> {' '}{tx('Finance')}{' '}</>
        }
        title={tx('Payments')}
        subtitle={tx('Fee collections by channel, status and student.')}
        actions={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => { downloadCsv('payments.csv', list); toast(tx('Payment register exported as CSV.')); }}>
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => setOpen(true)}>
              <Icon name="plus" size={15} aria-hidden /> {' '}{tx('Record payment')}{' '}</button>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Collected')} value={compactMoney(settledTotal)} icon="cash" foot={tx('{p1} payments settled', { p1: payments.filter((p) => p.status === 'settled').length })} accent />
        <Kpi label={tx('Pending')} value={compactMoney(pendingTotal)} icon="clock" foot={tx('Awaiting settlement confirmation')} />
        <Kpi label={tx('Collected today')} value={compactMoney(paymentSummary.today)} icon="checkCircle" foot={tx('{p1} records this term', { p1: paymentSummary.count })} />
        <Kpi label={tx('Collection rate')} value={`${Math.round((settledTotal / Math.max(1, settledTotal + pendingTotal)) * 100)}%`} icon="trend" foot={tx('Settled over open')} />
      </div>

      <Card flush className="sol-mt-3">
        <div className="sol-card-body" style={{ paddingBottom: 0 }}>
          <div className="sol-toolbar">
            <SearchInput value={query} onChange={setQuery} placeholder={tx('Search student, reference or invoice…')} ariaLabel="Search payments" />
            <div className="sol-toolbar-spacer" />
            <Badge tone="green" dot>
              {paymentSummary.settled > 0 ? tx('Settlement engine healthy') : tx('No settlements yet')}
            </Badge>
          </div>
        </div>
        <TableWrap>
          <table className="sol-table">
            <thead>
              <tr>
                <Th>{tx('Student')}</Th>
                <Th>{tx('Reference')}</Th>
                <Th>{tx('Invoice')}</Th>
                <Th align="right">{tx('Amount')}</Th>
                <Th>{tx('Method')}</Th>
                <Th>{tx('Status')}</Th>
                <Th>{tx('Date')}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <Td>
                    <div className="sol-row sol-gap-2">
                      <Avatar name={p.student_name} size="sm" />
                      <span className="sol-list-title" style={{ fontSize: 12.5 }}>{p.student_name}</span>
                    </div>
                  </Td>
                  <Td className="muted">{p.reference}</Td>
                  <Td className="muted">{p.invoice_number}</Td>
                  <Td align="right" className="num strong">{money(p.amount)}</Td>
                  <Td className="muted">{METHOD_LABEL[p.method] || tx(p.method)}</Td>
                  <Td>
                    <StatusBadge status={p.status} />
                  </Td>
                  <Td className="muted">{p.date}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>

      <div className="sol-grid sol-grid-2 sol-mt-3">
        <Card title={tx('Collections by channel')} subtitle={tx('Settled payments this term')}>
          <div className="sol-stack-2">
            {(['transfer', 'card', 'cash', 'pos'] as const).map((m) => {
              const total = payments.filter((p) => p.method === m && p.status === 'settled').reduce((s, p) => s + p.amount, 0);
              const pct = Math.round((total / Math.max(1, settledTotal)) * 100);
              return (
                <div key={m} className="sol-list-row" style={{ border: 'none', padding: 0 }}>
                  <div className="sol-list-main">
                    <div className="sol-list-title" style={{ fontSize: 13 }}>{METHOD_LABEL[m]}</div>
                  </div>
                  <div className="sol-list-side">
                    <small className="sol-muted">{pct}{tx('% of settled')}</small>
                    <strong className="sol-num">{compactMoney(total)}</strong>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="sol-divider sol-mt-3" />
          <div className="sol-stack-2">
            {(['transfer', 'card', 'cash', 'pos'] as const).map((m) => {
              const total = payments.filter((p) => p.method === m && p.status === 'settled').reduce((s, p) => s + p.amount, 0);
              const pct = Math.round((total / Math.max(1, settledTotal)) * 100);
              return (
                <div key={m} className="sol-meter-row" style={{ gridTemplateColumns: 'minmax(0,1fr) 120px' }}>
                  <span className="sol-meter-main">
                    <span className="sol-progress green" style={{ width: `${Math.max(4, pct)}%` }} />
                  </span>
                  <small className="sol-num">{compactMoney(total)}</small>
                </div>
              );
            })}
          </div>
        </Card>

        <Card title={tx('Payment summary')} subtitle={tx('Term to date')}>
          <div className="sol-kv">
            <div className="sol-kv-row">
              <span>{tx('Settled')}</span>
              <strong>{compactMoney(paymentSummary.settled)}</strong>
            </div>
            <div className="sol-kv-row">
              <span>{tx('Pending')}</span>
              <strong>{compactMoney(paymentSummary.pending)}</strong>
            </div>
            <div className="sol-kv-row">
              <span>{tx('Today')}</span>
              <strong>{compactMoney(paymentSummary.today)}</strong>
            </div>
            <div className="sol-kv-row total">
              <span>{tx('Records')}</span>
              <strong>{paymentSummary.count}</strong>
            </div>
          </div>
        </Card>
      </div>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={tx('Record a fee payment')}
        subtitle={tx('Post a payment against a student’s fee account.')}
        width={480}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={recordPayment} disabled={saving}>
              <Icon name="plus" size={15} aria-hidden /> {saving ? tx('Saving…') : tx('Record payment')}
            </button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Student')} className="full">
            <select
              className="sol-select"
              value={form.student}
              onChange={(e) => setForm({ ...form, student: e.target.value })}
            >
              {students.map((s) => (
                <option key={s.id} value={s.full_name}>
                  {s.full_name} · {s.class_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Amount (₦)')}>
            <input
              className="sol-input"
              type="number"
              min={0}
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="e.g. 75000"
            />
          </Field>
          <Field label={tx('Method')}>
            <select
              className="sol-select"
              value={form.method}
              onChange={(e) => setForm({ ...form, method: e.target.value })}
            >
              {Object.entries(METHOD_LABEL).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Status')}>
            <select
              className="sol-select"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="settled">{tx('Settled')}</option>
              <option value="pending">{tx('Pending')}</option>
            </select>
          </Field>
          <Field label={tx('Invoice no')}>
            <input
              className="sol-input"
              value={form.invoice}
              onChange={(e) => setForm({ ...form, invoice: e.target.value })}
              placeholder={tx('e.g. INV-2026-041')}
            />
          </Field>
          <Field label={tx('Note')} className="full">
            <input
              className="sol-input"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder={tx('e.g. Second instalment')}
            />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
