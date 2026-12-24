'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useState } from 'react';
import { Field, Sheet, useToast } from '../primitives';
import { Icon } from '../icons';
import { classes, students } from './mock';

export function NewFeeInvoiceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    student_id: students[0]?.id || '',
    term: 'Current term',
    tuition: '',
    books: '',
    transport: '',
    due: '',
  });

  function submit() {
    const student = students.find((s) => s.id === form.student_id);
    if (!student) {
      toast(tx('Choose a student.'));
      return;
    }
    const total = (Number(form.tuition) || 0) + (Number(form.books) || 0) + (Number(form.transport) || 0);
    if (!total) {
      toast(tx('Enter at least one fee line amount.'));
      return;
    }
    setSaving(true);
    window.setTimeout(() => {
      setSaving(false);
      onClose();
      toast(tx('Invoice created for {p1} · ₦{p2}.', { p1: student.full_name, p2: total.toLocaleString() }));
      setForm({ student_id: students[0]?.id || '', term: 'Current term', tuition: '', books: '', transport: '', due: '' });
    }, 500);
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tx('New fee invoice')}
      subtitle={tx('Bill tuition, books and transport for a learner this term.')}
      width={480}
      footer={
        <>
          <button type="button" className="sol-btn sol-btn-subtle" onClick={onClose}>
            {tx('Cancel')}{' '}</button>
          <button type="button" className="sol-btn sol-btn-primary" onClick={submit} disabled={saving}>
            <Icon name="plus" size={15} /> {saving ? tx('Creating…') : tx('Create invoice')}
          </button>
        </>
      }
    >
      <div className="sol-form-grid">
        <Field label={tx('Student')} className="full">
          <select
            className="sol-input"
            value={form.student_id}
            onChange={(e) => setForm((f) => ({ ...f, student_id: e.target.value }))}
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} · {s.class_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tx('Term')} className="full">
          <input className="sol-input" value={form.term} onChange={(e) => setForm((f) => ({ ...f, term: e.target.value }))} />
        </Field>
        <Field label={tx('Tuition (₦)')}>
          <input className="sol-input" type="number" min={0} value={form.tuition} onChange={(e) => setForm((f) => ({ ...f, tuition: e.target.value }))} placeholder="0" />
        </Field>
        <Field label={tx('Books (₦)')}>
          <input className="sol-input" type="number" min={0} value={form.books} onChange={(e) => setForm((f) => ({ ...f, books: e.target.value }))} placeholder="0" />
        </Field>
        <Field label={tx('Transport (₦)')}>
          <input className="sol-input" type="number" min={0} value={form.transport} onChange={(e) => setForm((f) => ({ ...f, transport: e.target.value }))} placeholder="0" />
        </Field>
        <Field label={tx('Due date')}>
          <input className="sol-input" type="date" value={form.due} onChange={(e) => setForm((f) => ({ ...f, due: e.target.value }))} />
        </Field>
      </div>
    </Sheet>
  );
}

export function TakeAttendanceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    class_name: classes[0]?.name || '',
    present: '',
    absent: '',
    late: '',
    note: '',
  });

  function submit() {
    if (!form.class_name) {
      toast(tx('Choose a class.'));
      return;
    }
    setSaving(true);
    window.setTimeout(() => {
      setSaving(false);
      onClose();
      toast(tx('Attendance saved for {p1}.', { p1: form.class_name }));
      setForm({ class_name: classes[0]?.name || '', present: '', absent: '', late: '', note: '' });
    }, 500);
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tx('Take attendance')}
      subtitle={tx('Record today’s register for a class.')}
      width={460}
      footer={
        <>
          <button type="button" className="sol-btn sol-btn-subtle" onClick={onClose}>
            {tx('Cancel')}{' '}</button>
          <button type="button" className="sol-btn sol-btn-primary" onClick={submit} disabled={saving}>
            <Icon name="checkCircle" size={15} /> {saving ? tx('Saving…') : tx('Save register')}
          </button>
        </>
      }
    >
      <div className="sol-form-grid">
        <Field label={tx('Class')} className="full">
          <select
            className="sol-input"
            value={form.class_name}
            onChange={(e) => setForm((f) => ({ ...f, class_name: e.target.value }))}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.name}>
                {tx(c.name)} · {c.students} {' '}{tx('learners')}{' '}</option>
            ))}
          </select>
        </Field>
        <Field label={tx('Present')}>
          <input className="sol-input" type="number" min={0} value={form.present} onChange={(e) => setForm((f) => ({ ...f, present: e.target.value }))} placeholder="0" />
        </Field>
        <Field label={tx('Absent')}>
          <input className="sol-input" type="number" min={0} value={form.absent} onChange={(e) => setForm((f) => ({ ...f, absent: e.target.value }))} placeholder="0" />
        </Field>
        <Field label={tx('Late')}>
          <input className="sol-input" type="number" min={0} value={form.late} onChange={(e) => setForm((f) => ({ ...f, late: e.target.value }))} placeholder="0" />
        </Field>
        <Field label={tx('Note')} className="full">
          <input className="sol-input" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} placeholder={tx('Optional')} />
        </Field>
      </div>
    </Sheet>
  );
}
