'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Avatar, Badge, Card, Chips, Field, Kpi, PageHeader, Progress, Sheet, StatusBadge, useToast } from '../primitives';
import { Icon } from '../icons';
import { classes, enrollmentStats, enrollments } from './mock';
import type { EnrollmentStage } from '../types';
import { useSolutionsLive } from '../live';

const STAGES: { id: EnrollmentStage; label: string }[] = [
  { id: 'inquiry', label: 'Inquiry' },
  { id: 'applied', label: 'Applied' },
  { id: 'assessment', label: 'Assessment' },
  { id: 'offered', label: 'Offered' },
  { id: 'enrolled', label: 'Enrolled' },
  { id: 'declined', label: 'Declined' },
];

type EnrollmentFilter = EnrollmentStage | 'all';

export function EducationEnrollment() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [stage, setStage] = useState<EnrollmentFilter>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    applicant: '',
    class_name: classes[0]?.name || '',
    guardian: '',
    phone: '',
    email: '',
    source: 'website',
    notes: '',
  });

  const list = useMemo(
    () =>
      enrollments
        .filter((e) => (stage === 'all' ? true : e.stage === stage))
        .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at)),
    [stage],
  );

  const counts = Object.fromEntries(STAGES.map((s) => [s.id, enrollments.filter((e) => e.stage === s.id).length]));

  const chips = [
    { id: 'all' as EnrollmentFilter, label: tx('All'), count: enrollments.length },
    ...STAGES.map((s) => ({ id: s.id, label: s.label, count: counts[s.id] })),
  ];

  function set<K extends keyof typeof form>(key: K) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));
  }

  async function create() {
    if (!form.applicant.trim() || !form.guardian.trim()) {
      toast(tx('Enter the applicant and guardian names.'));
      return;
    }
    setSaving(true);
    const res = await mutate({
      action: 'record_create',
      module: 'enrollments',
      title: form.applicant.trim(),
      status: 'applied',
      notes: form.notes.trim() || undefined,
      meta: {
        applicant: form.applicant.trim(),
        class_name: form.class_name,
        guardian: form.guardian.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        source: form.source,
      },
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not add the application.');
      return;
    }
    setCreateOpen(false);
    toast(tx('Application for {p1} added to the pipeline.', { p1: form.applicant.trim() }));
    setForm({
        applicant: '',
        class_name: classes[0]?.name || '',
        guardian: '',
        phone: '',
        email: '',
        source: 'website',
        notes: '',
      });
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="sparkles" size={13} /> {' '}{tx('Admissions')}{' '}</>
        }
        title={tx('Enrollment')}
        subtitle={tx('Applications from inquiry to enrollment, with offers and assessments tracked end to end.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => setCreateOpen(true)}>
            <Icon name="plus" size={15} aria-hidden /> {' '}{tx('New application')}{' '}</button>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Open applications')} value={enrollmentStats.open} icon="sparkles" foot={tx('In pipeline')} accent />
        <Kpi label={tx('Offers made')} value={enrollmentStats.offered} icon="badge" foot={tx('{p1} awaiting response', { p1: enrollmentStats.offered })} />
        <Kpi label={tx('Enrolled')} value={enrollmentStats.enrolled} icon="graduation" foot={tx('Joined this term')} />
        <Kpi
          label={tx('Conversion')}
          value={`${enrollmentStats.conversion}%`}
          icon="trend"
          delta={enrollmentStats.seatsAvailable > 0 ? `${enrollmentStats.seatsAvailable} seats open` : 'Roll full'}
          deltaDir={enrollmentStats.seatsAvailable > 0 ? 'up' : 'down'}
          foot={tx('Seats available')}
        />
      </div>

      <div className="sol-grid sol-grid-3 sol-mt-3">
        {STAGES.map((s) => (
          <Card key={s.id} tight>
            <div className="sol-card-body tight">
              <div className="sol-between sol-small">
                <span className="sol-muted">{tx(s.label)}</span>
                <Badge tone={s.id === 'enrolled' ? 'green' : s.id === 'declined' ? 'red' : s.id === 'offered' ? 'amber' : 'blue'}>
                  {counts[s.id]}
                </Badge>
              </div>
              <div className="sol-mt-2">
                <Progress
                  value={(counts[s.id] / Math.max(1, enrollments.length)) * 100}
                  tone={s.id === 'enrolled' ? 'green' : s.id === 'declined' ? 'red' : 'amber'}
                  label={tx('{p1} applications', { p1: s.label })}
                />
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Card flush className="sol-mt-3">
        <div className="sol-card-body" style={{ paddingBottom: 0 }}>
          <div className="sol-toolbar">
            <Chips<EnrollmentFilter> items={chips} value={stage} onChange={setStage} />
            <div className="sol-toolbar-spacer" />
            <span className="sol-small sol-muted">{list.length} {' '}{tx('applications')}</span>
          </div>
        </div>

        <div className="sol-list sol-card-body" style={{ paddingTop: 0 }}>
          {list.map((e) => (
            <div key={e.id} className="sol-list-row">
              <Avatar name={e.applicant} size="sm" />
              <div className="sol-list-main">
                <div className="sol-list-title">{e.applicant}</div>
                <div className="sol-list-sub">
                  {e.class_name} {' '}{tx('· guardian')}{' '}{e.guardian} · {e.source.replace(/_/g, ' ')}
                </div>
              </div>
              <div className="sol-list-side">
                <StatusBadge status={e.stage} />
                <small>{e.submitted_at ? e.submitted_at.slice(0, 10) : ''}</small>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Sheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tx('New application')}
        subtitle={tx('Capture an inquiry or full application into the admissions pipeline.')}
        width={480}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setCreateOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={create} disabled={saving}>
              <Icon name="plus" size={15} /> {saving ? tx('Saving…') : tx('Add application')}
            </button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Applicant name')} className="full">
            <input className="sol-input" value={form.applicant} onChange={set('applicant')} placeholder={tx('e.g. Oluwaseun Ajayi')} />
          </Field>
          <Field label={tx('Class applied for')} className="full">
            <select className="sol-input" value={form.class_name} onChange={set('class_name')}>
              {classes.map((c) => (
                <option key={c.id} value={c.name}>
                  {tx(c.name)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Guardian name')}>
            <input className="sol-input" value={form.guardian} onChange={set('guardian')} placeholder={tx('Parent or guardian')} />
          </Field>
          <Field label={tx('Phone')}>
            <input className="sol-input" value={form.phone} onChange={set('phone')} placeholder="+234 …" />
          </Field>
          <Field label={tx('Email')} className="full">
            <input className="sol-input" type="email" value={form.email} onChange={set('email')} placeholder={tx('guardian@email.com')} />
          </Field>
          <Field label={tx('Source')}>
            <select className="sol-input" value={form.source} onChange={set('source')}>
              <option value="website">{tx('Website')}</option>
              <option value="walk_in">{tx('Walk-in')}</option>
              <option value="referral">{tx('Referral')}</option>
              <option value="open_day">{tx('Open day')}</option>
            </select>
          </Field>
          <Field label={tx('Notes')} className="full">
            <textarea className="sol-textarea" value={form.notes} onChange={set('notes')} placeholder={tx('Assessment notes, preferences…')} />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
