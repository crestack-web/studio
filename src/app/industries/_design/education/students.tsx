'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Download, Mail, Phone } from 'lucide-react';
import {
  Avatar,
  Badge,
  Card,
  Field,
  Kpi,
  PageHeader,
  SearchInput,
  Sheet,
  StatusBadge,
  TableWrap,
  Td,
  Th,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { compactMoney, fmtDate, money } from '../format';
import { classes, students } from './mock';
import { useSolutionsLive } from '../live';
import { downloadCsv } from '../action-helpers';

const emptyEnroll = {
  name: '',
  admissionNo: '',
  className: '',
  gender: 'Female',
  dob: '',
  guardian: '',
  guardianPhone: '',
  email: '',
};

export function EducationStudents() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate, status: liveStatus } = useSolutionsLive();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<(typeof students)[number] | null>(null);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enroll, setEnroll] = useState(emptyEnroll);
  const [saving, setSaving] = useState(false);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students
      .filter((s) => (status === 'all' ? true : s.status === status))
      .filter((s) =>
        q
          ? s.full_name.toLowerCase().includes(q) ||
            s.class_name.toLowerCase().includes(q) ||
            s.admission_no.toLowerCase().includes(q) ||
            s.guardian.toLowerCase().includes(q)
          : true,
      );
  }, [query, status]);

  const active = students.filter((s) => s.status === 'active').length;
  const onHold = students.filter((s) => s.status === 'on_hold').length;
  const outstanding = students.reduce((sum, s) => sum + Math.max(0, s.balance), 0);

  const totals = students.reduce(
    (acc, s) => ({
      billed: acc.billed + s.fees_billed,
      paid: acc.paid + s.fees_paid,
    }),
    { billed: 0, paid: 0 },
  );

  const openEnroll = () => {
    setEnroll({ ...emptyEnroll, className: classes[0]?.name || '' });
    setEnrollOpen(true);
  };

  const enrollStudent = async () => {
    if (!enroll.name.trim() || !enroll.className) {
      toast(tx('Enter the student’s name and choose a class.'));
      return;
    }
    setSaving(true);
    const res = await mutate({
      action: 'student_create',
      fullName: enroll.name.trim(),
      admissionNo: enroll.admissionNo.trim() || undefined,
      className: enroll.className,
      gender: enroll.gender,
      dateOfBirth: enroll.dob || undefined,
      guardian: enroll.guardian.trim() || undefined,
      guardianPhone: enroll.guardianPhone.trim() || undefined,
      email: enroll.email.trim() || undefined,
      status: 'active',
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not enroll the student.');
      return;
    }
    toast(tx('{p1} enrolled in {p2}.', { p1: enroll.name.trim(), p2: enroll.className }));
    setEnroll(emptyEnroll);
    setEnrollOpen(false);
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="graduation" size={13} /> {' '}{tx('Students')}{' '}</>
        }
        title={tx('Students')}
        subtitle={tx('Admissions, enrolment status, guardians and fee balances per learner.')}
        meta={
          <>
            <Badge tone={active ? 'green' : 'red'} dot>
              {active} {' '}{tx('active')}{' '}</Badge>
            {onHold ? (
              <Badge tone="amber" dot>
                {onHold} {' '}{tx('on hold')}{' '}</Badge>
            ) : null}
            <span className="sol-small sol-muted">
              {compactMoney(outstanding)} {' '}{tx('outstanding across the roll')}{' '}</span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="sol-btn sol-btn-subtle"
              onClick={() => { downloadCsv('students.csv', list); toast(tx('Student register exported as CSV.')); }}
            >
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={openEnroll}>
              <Icon name="plus" size={15} aria-hidden /> {' '}{tx('Enroll student')}{' '}</button>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi
          label={tx('Total students')}
          value={students.length}
          icon="graduation"
          foot={tx('Across all classes')}
          accent
          delta={tx('{p1} classes', { p1: new Set(students.map((s) => s.class_name)).size })}
          deltaDir="flat"
        />
        <Kpi label={tx('Fee balance')} value={compactMoney(totals.billed - totals.paid)} icon="receipt" foot={tx('Outstanding')} />
        <Kpi label={tx('Avg attendance')} value={`${Math.round(students.reduce((s, x) => s + x.attendance_rate, 0) / Math.max(1, students.length))}%`} icon="checklist" foot={tx('Roll average')} />
        <Kpi label={tx('Avg score')} value={`${Math.round(students.reduce((s, x) => s + x.average_score, 0) / Math.max(1, students.length))}%`} icon="chart" foot={tx('Learner average')} />
      </div>

      <Card flush className="sol-mt-3">
        <div className="sol-card-body" style={{ paddingBottom: 0 }}>
          <div className="sol-toolbar">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={tx('Search name, class, admission no or guardian…')}
              ariaLabel="Search students"
            />
            <div className="sol-toolbar-spacer" />
            <div className="sol-chips" style={{ flexWrap: 'wrap' }}>
              {['all', 'active', 'on_hold', 'graduated'].map((s) => (
                <button
                  key={s}
                  type="button"
                  className="sol-chip"
                  aria-pressed={status === s}
                  onClick={() => setStatus(s)}
                >
                  {s === 'all' ? tx('All') : s.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
          </div>
        </div>

        <TableWrap>
          <table className="sol-table">
            <thead>
              <tr>
                <Th>{tx('Student')}</Th>
                <Th>{tx('Class')}</Th>
                <Th>{tx('Guardian')}</Th>
                <Th>{tx('Attendance')}</Th>
                <Th align="right">{tx('Avg score')}</Th>
                <Th align="right">{tx('Fee balance')}</Th>
                <Th>{tx('Status')}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id} data-clickable="true" onClick={() => setSelected(s)}>
                  <Td>
                    <div className="sol-row sol-gap-2">
                      <Avatar name={s.full_name} size="sm" />
                      <div>
                        <div className="sol-list-title">{s.full_name}</div>
                        <div className="sol-list-sub">{s.admission_no}</div>
                      </div>
                    </div>
                  </Td>
                  <Td className="muted">{s.class_name}</Td>
                  <Td>
                    <div className="sol-list-title" style={{ fontSize: 12 }}>{s.guardian}</div>
                    <div className="sol-list-sub">{s.guardian_phone}</div>
                  </Td>
                  <Td>
                    <div className="sol-meter-row" style={{ minWidth: 110 }}>
                      <span className="sol-meter-main">
                        <span
                          className={`sol-progress ${s.attendance_rate >= 90 ? 'green' : s.attendance_rate >= 75 ? 'amber' : 'red'}`}
                          style={{ width: `${s.attendance_rate}%` }}
                        />
                      </span>
                      <small className="sol-num">{s.attendance_rate}%</small>
                    </div>
                  </Td>
                  <Td align="right" className="num">{s.average_score}%</Td>
                  <Td align="right" className="num strong">{s.balance ? compactMoney(s.balance) : '—'}</Td>
                  <Td>
                    <StatusBadge status={s.status} />
                  </Td>
                </tr>
              ))}
              {!list.length ? (
                <tr>
                  <Td colSpan={7}>
                    <div className="sol-empty">
                      <span className="sol-empty-icon">
                        <Icon name="users" size={20} />
                      </span>
                      <h4>{tx('No students found')}</h4>
                      <p>{tx('Try a different search or status.')}</p>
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
        title={selected ? selected.full_name : 'Student'}
        subtitle={selected ? `${selected.admission_no} · ${selected.class_name}` : undefined}
        width={480}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => {
                setSelected(null);
                toast(tx('Guardian contacted via SMS.'));
              }}
            >
              <Icon name="phone" size={15} aria-hidden /> {' '}{tx('Contact guardian')}{' '}</button>
          </>
        }
      >
        {selected ? (
          <div className="sol-stack-3">
            <div className="sol-row sol-between">
              <div className="sol-row sol-gap-2">
                <Avatar name={selected.full_name} size="lg" />
                <div>
                  <div className="sol-person-name">{selected.full_name}</div>
                  <div className="sol-person-sub">
                    {selected.gender} {' '}{tx('· age')}{' '}{selected.age}
                  </div>
                </div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('Guardian')}</span>
                <strong>
                  {selected.guardian} · {selected.guardian_phone}
                </strong>
              </div>
              {selected.email ? (
                <div className="sol-kv-row">
                  <span>{tx('Guardian email')}</span>
                  <strong>{selected.email}</strong>
                </div>
              ) : null}
              <div className="sol-kv-row">
                <span>{tx('Enrolled')}</span>
                <strong>{fmtDate(selected.enrolled_at)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Attendance')}</span>
                <strong>{selected.attendance_rate}%</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Average score')}</span>
                <strong>{selected.average_score}%</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Fees billed')}</span>
                <strong>{money(selected.fees_billed)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Fees paid')}</span>
                <strong>{money(selected.fees_paid)}</strong>
              </div>
              <div className="sol-kv-row total">
                <span>{tx('Balance due')}</span>
                <strong>{selected.balance ? money(selected.balance) : tx('Paid in full')}</strong>
              </div>
            </div>

            {selected.notes ? (
              <div>
                <div className="sol-label">{tx('Notes')}</div>
                <p className="sol-small sol-muted sol-mt-2" style={{ lineHeight: 1.6 }}>{selected.notes}</p>
              </div>
            ) : null}

            <div className="sol-row sol-gap-2 sol-wrap">
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => { const { mailto } = require('../action-helpers'); const email = (selected as any).guardian_email || (selected as any).guardianEmail || ''; mailto(email, `Regarding ${selected.full_name}`); toast(email ? 'Email draft opened.' : 'No guardian email on file.'); }}>
                <Mail size={14} aria-hidden /> {' '}{tx('Message guardian')}{' '}</button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={enrollOpen}
        onClose={() => setEnrollOpen(false)}
        title={tx('Enroll a student')}
        subtitle={tx('Add a learner to the roll for this term.')}
        width={480}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setEnrollOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={enrollStudent} disabled={saving}>
              <Icon name="plus" size={15} aria-hidden /> {saving ? tx('Saving…') : tx('Enroll student')}
            </button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Full name')} className="full">
            <input
              className="sol-input"
              value={enroll.name}
              onChange={(e) => setEnroll({ ...enroll, name: e.target.value })}
              placeholder={tx('e.g. Tobi Adeleke')}
            />
          </Field>
          <Field label={tx('Class')}>
            <select
              className="sol-select"
              value={enroll.className}
              onChange={(e) => setEnroll({ ...enroll, className: e.target.value })}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.name}>
                  {tx(c.name)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Admission no')} hint={tx('Leave blank to auto-generate.')}>
            <input
              className="sol-input"
              value={enroll.admissionNo}
              onChange={(e) => setEnroll({ ...enroll, admissionNo: e.target.value })}
              placeholder={tx('e.g. CA/2026/091')}
            />
          </Field>
          <Field label={tx('Gender')}>
            <select
              className="sol-select"
              value={enroll.gender}
              onChange={(e) => setEnroll({ ...enroll, gender: e.target.value })}
            >
              <option>{tx('Female')}</option>
              <option>{tx('Male')}</option>
            </select>
          </Field>
          <Field label={tx('Date of birth')}>
            <input
              type="date"
              className="sol-input"
              value={enroll.dob}
              onChange={(e) => setEnroll({ ...enroll, dob: e.target.value })}
            />
          </Field>
          <Field label={tx('Guardian')}>
            <input
              className="sol-input"
              value={enroll.guardian}
              onChange={(e) => setEnroll({ ...enroll, guardian: e.target.value })}
              placeholder={tx('Parent or guardian name')}
            />
          </Field>
          <Field label={tx('Guardian phone')}>
            <input
              className="sol-input"
              value={enroll.guardianPhone}
              onChange={(e) => setEnroll({ ...enroll, guardianPhone: e.target.value })}
              placeholder="+234 800 000 0000"
            />
          </Field>
          <Field label={tx('Guardian email')} className="full">
            <input
              className="sol-input"
              value={enroll.email}
              onChange={(e) => setEnroll({ ...enroll, email: e.target.value })}
              placeholder={tx('guardian@email.com')}
            />
          </Field>
        </div>
        {liveStatus === 'live' ? (
          <p className="sol-small sol-muted" style={{ marginTop: 10 }}>
            {tx('Saves straight to your live student register.')}{' '}</p>
        ) : null}
      </Sheet>
    </>
  );
}
