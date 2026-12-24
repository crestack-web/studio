'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Avatar, Badge, Card, Field, Kpi, PageHeader, Progress, Sheet, useToast } from '../primitives';
import { Icon } from '../icons';
import { classStats, classes, teachers } from './mock';
import { useSolutionsLive } from '../live';

export function EducationClasses({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    level: 'Primary',
    teacher: teachers[0]?.full_name || '',
    room: '',
    capacity: '30',
  });

  const utilisation = Math.round((classStats.totalStudents / Math.max(1, classStats.totalCapacity)) * 100);

  function set<K extends keyof typeof form>(key: K) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));
  }

  async function create() {
    if (!form.name.trim()) {
      toast(tx('Enter a class name.'));
      return;
    }
    setSaving(true);
    const res = await mutate({
      action: 'record_create',
      module: 'classes',
      title: form.name.trim(),
      status: 'active',
      meta: {
        name: form.name.trim(),
        level: form.level,
        teacher: form.teacher,
        room: form.room,
        capacity: Number(form.capacity) || 0,
      },
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not create the class.');
      return;
    }
    setCreateOpen(false);
    toast(tx('{p1} created and ready for enrollment.', { p1: form.name.trim() }));
    setForm({ name: '', level: 'Primary', teacher: teachers[0]?.full_name || '', room: '', capacity: '30' });
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="layers" size={13} /> {' '}{tx('Classes')}{' '}</>
        }
        title={tx('Classes')}
        subtitle={tx('Every teaching group, its room, teacher and current learner performance.')}
        actions={
          <>
            <Link href={hrefFor('teachers')} className="sol-btn sol-btn-subtle">
              <Icon name="badge" size={15} aria-hidden /> {' '}{tx('Manage teachers')}{' '}</Link>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => setCreateOpen(true)}>
              <Icon name="plus" size={15} aria-hidden /> {' '}{tx('Create class')}{' '}</button>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi
          label={tx('Classes')}
          value={classStats.total}
          icon="layers"
          foot={tx('{p1} learners in total', { p1: classStats.totalStudents })}
          accent
        />
        <Kpi label={tx('Seats used')} value={`${utilisation}%`} icon="checklist" foot={tx('{p1} of {p2}', { p1: classStats.totalStudents, p2: classStats.totalCapacity })} />
        <Kpi
          label={tx('Average attendance')}
          value={`${classStats.averageAttendance}%`}
          icon="checklist"
          delta={tx('Roll')}
          deltaDir="flat"
          foot={tx('Across classes')}
        />
        <Kpi label={tx('Average score')} value={`${classStats.averageScore}%`} icon="chart" foot={tx('Learner average')} />
      </div>

      <div className="sol-grid sol-grid-3 sol-mt-3">
        {classes.map((c) => (
          <Card key={c.id} title={c.name} subtitle={`${c.level} · ${c.teacher}`}>
            <div className="sol-row sol-between">
              <span className="sol-muted small">{c.room}</span>
              <Badge tone={c.attendance_rate >= 90 ? 'green' : c.attendance_rate >= 75 ? 'amber' : 'red'}>
                {c.attendance_rate}{tx('% attendance')}{' '}</Badge>
            </div>
            <div className="sol-mt-3">
              <div className="sol-between sol-small sol-muted">
                <span>{tx('Learners')}</span>
                <span className="sol-num">
                  {c.students}/{c.capacity}
                </span>
              </div>
              <div className="sol-mt-2">
                <Progress value={(c.students / Math.max(1, c.capacity)) * 100} label={tx('{p1} enrolment', { p1: c.name })} />
              </div>
            </div>
            <div className="sol-divider sol-mt-3" />
            <div className="sol-grid sol-grid-2">
              <div>
                <div className="sol-kpi-label">{tx('Average score')}</div>
                <div className="sol-kpi-value" style={{ fontSize: 20 }}>
                  {c.average_score}%
                </div>
              </div>
              <div>
                <div className="sol-kpi-label">{tx('Next lesson')}</div>
                <div className="sol-kpi-value" style={{ fontSize: 20 }}>
                  {c.next_lesson}
                </div>
              </div>
            </div>
            <div className="sol-row sol-gap-2 sol-wrap sol-mt-3">
              <Link href={hrefFor('attendance')} className="sol-btn sol-btn-ghost sol-btn-sm">
                {tx('Take attendance')}{' '}<ArrowRight size={13} aria-hidden />
              </Link>
              <Link href={hrefFor('fees')} className="sol-btn sol-btn-ghost sol-btn-sm">
                {tx('Fee register')}{' '}<ArrowRight size={13} aria-hidden />
              </Link>
            </div>
          </Card>
        ))}
      </div>

      <Sheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tx('Create a class')}
        subtitle={tx('Set the group, room and lead teacher. Learners can be enrolled next.')}
        width={460}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setCreateOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={create} disabled={saving}>
              <Icon name="plus" size={15} /> {saving ? tx('Creating…') : tx('Create class')}
            </button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Class name')} className="full">
            <input className="sol-input" value={form.name} onChange={set('name')} placeholder={tx('e.g. Primary 4B')} />
          </Field>
          <Field label={tx('Level')}>
            <select className="sol-input" value={form.level} onChange={set('level')}>
              <option>{tx('Nursery')}</option>
              <option>{tx('Primary')}</option>
              <option>{tx('JSS')}</option>
              <option>{tx('SSS')}</option>
            </select>
          </Field>
          <Field label={tx('Capacity')}>
            <input className="sol-input" type="number" min={1} value={form.capacity} onChange={set('capacity')} />
          </Field>
          <Field label={tx('Lead teacher')} className="full">
            <select className="sol-input" value={form.teacher} onChange={set('teacher')}>
              {teachers.map((t) => (
                <option key={t.id} value={t.full_name}>
                  {t.full_name} · {tx(t.subject)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Room')} className="full">
            <input className="sol-input" value={form.room} onChange={set('room')} placeholder={tx('e.g. Block B · R3')} />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
