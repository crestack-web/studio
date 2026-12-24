'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Clock } from 'lucide-react';
import { Avatar, Badge, Card, Kpi, Progress, Ring, StatusBadge } from '../primitives';
import { MiniBars, TrendChart } from '../charts';
import { Icon } from '../icons';
import { compactMoney, fmtDate, todayISO } from '../format';
import {
  activity,
  attendanceDays,
  attendanceStats,
  classes,
  enrollmentStats,
  enrollments,
  feeSummary,
  revenueSeries,
  school,
  studentStats,
  students,
  teachers,
  timetable,
} from './mock';

const enrolmentStages = [
  { id: 'applied', label: 'Applied', tone: 'blue' as const },
  { id: 'assessment', label: 'Assessment', tone: 'violet' as const },
  { id: 'offered', label: 'Offered', tone: 'amber' as const },
  { id: 'enrolled', label: 'Enrolled', tone: 'green' as const },
];

const kindIcon: Record<string, string> = {
  enrollment: 'graduation',
  fees: 'receipt',
  attendance: 'checklist',
  class: 'book',
  teacher: 'badge',
  alert: 'alert',
};

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function EducationOverview({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const revenueChart = revenueSeries.map((p) => ({
    label: fmtDate(p.date),
    Billed: p.billed,
    Collected: p.collected,
  }));

  const attendanceSpark = attendanceDays.map((d) => d.rate);

  const jsDay = new Date(`${todayISO()}T12:00:00`).getDay();
  const isSchoolDay = jsDay >= 1 && jsDay <= 5;
  const lessonDay = isSchoolDay ? WEEKDAY_SHORT[jsDay] : 'Mon';
  const lessonWhen = isSchoolDay ? 'today' : 'on Monday';
  const lessonsLabel = isSchoolDay ? "Today's lessons" : "Monday's lessons";

  const todayLessons = timetable.filter((slot) => slot.day === lessonDay).slice(0, 5);

  const collecting = students
    .filter((s) => s.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 5);

  const targetPct = Math.min(
    100,
    Math.round((feeSummary.collected / Math.max(1, feeSummary.collected + feeSummary.outstanding)) * 100),
  );

  return (
    <>
      <section className="sol-hero">
        <div className="sol-hero-body">
          <div className="sol-hero-date">
            <Clock size={13} aria-hidden /> {fmtDate(todayISO(), { weekday: true, year: true })} · {tx(school.term)}
          </div>
          <h1>{tx('Good morning, Mrs. Lawal.')}</h1>
          <p className="sol-hero-sub">
            {attendanceStats.present} {' '}{tx('students are in today,')}{' '}{feeSummary.overdueInvoices} {' '}{tx('fee accounts are overdue and')}{' '}{enrollmentStats.open} {' '}{tx('applications are moving through admissions. Here is how')}{' '}
            {tx(school.name)} {' '}{tx('is tracking this term.')}{' '}</p>
        </div>
        <div className="sol-hero-side">
          <div className="sol-hero-actions">
            <Link href={hrefFor('students')} className="sol-btn sol-btn-primary">
              <Icon name="plus" size={15} /> {' '}{tx('Enroll a student')}{' '}</Link>
            <Link href={hrefFor('attendance')} className="sol-btn sol-btn-subtle">
              <Icon name="checklist" size={15} /> {' '}{tx('Take attendance')}{' '}</Link>
          </div>
          <div className="sol-row sol-small sol-muted">
            <span className="sol-dot green" /> {todayLessons.length} {' '}{tx('lessons scheduled')}{' '}{lessonWhen} {' '}{tx('· first at')}{' '}
            {todayLessons[0]?.start || '08:00'}
          </div>
        </div>
      </section>

      <div className="sol-kpis">
        <Kpi
          label={tx('Students enrolled')}
          value={studentStats.total}
          icon="graduation"
          delta={tx('{p1} new this term', { p1: studentStats.newThisTerm })}
          deltaDir="up"
          foot={tx('{p1} classes · {p2} seats open', { p1: classes.length, p2: enrollmentStats.seatsAvailable })}
          accent
          spark={<MiniBars data={revenueSeries.map((p) => p.enrollment)} />}
        />
        <Kpi
          label={tx('Attendance today')}
          value={`${attendanceStats.today.rate}%`}
          icon="checklist"
          delta={tx('{p1} absent', { p1: attendanceStats.absent })}
          deltaDir={attendanceStats.absent > 12 ? 'down' : 'flat'}
          foot={tx('{p1} present · {p2} late', { p1: attendanceStats.present, p2: attendanceStats.late })}
          spark={<MiniBars data={attendanceSpark} color="var(--sol-chart-2)" />}
        />
        <Kpi
          label={tx('Fees collected')}
          value={compactMoney(feeSummary.collected)}
          icon="receipt"
          delta={tx('{p1}% of billed', { p1: feeSummary.collectionRate })}
          deltaDir="up"
          foot={tx('{p1} outstanding', { p1: compactMoney(feeSummary.outstanding) })}
        />
        <Kpi
          label={tx('Open applications')}
          value={enrollmentStats.open}
          icon="sparkles"
          foot={tx('{p1} offers · {p2}% conversion', { p1: enrollmentStats.offered, p2: enrollmentStats.conversion })}
        />
      </div>

      <div className="sol-grid sol-grid-main">
        <Card
          title={tx('Fees billed & collected')}
          subtitle={tx('Last 14 days across every class')}
          action={
            <Link href={hrefFor('reports')} className="sol-btn sol-btn-ghost sol-btn-sm">
              {tx('Fees report')}{' '}<ArrowUpRight size={13} aria-hidden />
            </Link>
          }
        >
          <TrendChart
            data={revenueChart}
            series={[
              { key: 'Billed', name: 'Billed' },
              { key: 'Collected', name: 'Collected', color: 'var(--sol-chart-2)' },
            ]}
            height={264}
            money
            yFormat={(v) => compactMoney(v)}
          />
          <div className="sol-between sol-mt-3">
            <div className="sol-legend">
              <span className="sol-legend-item">
                <span className="sol-swatch" /> {' '}{tx('Billed')}{' '}</span>
              <span className="sol-legend-item">
                <span className="sol-swatch" style={{ background: 'var(--sol-chart-2)' }} /> {' '}{tx('Collected')}{' '}</span>
            </div>
            <span className="sol-small sol-muted">
              {tx('Term collected')}{' '}
              <strong className="sol-num">{compactMoney(feeSummary.collected)}</strong> {' '}{tx('· Outstanding')}{' '}
              <strong className="sol-num">{compactMoney(feeSummary.outstanding)}</strong>
            </span>
          </div>
        </Card>

        <Card title={tx('Attendance this week')} subtitle={tx('Daily rate across the whole school')}>
          <div className="sol-ring-card">
            <Ring value={attendanceStats.average} label={`${attendanceStats.average}%`} sub="Average" />
            <div className="sol-ring-stats">
              <div className="sol-ring-stat">
                <span>
                  <span className="sol-dot green" /> {' '}{tx('Present')}{' '}</span>
                <strong>{attendanceStats.present}</strong>
              </div>
              <div className="sol-ring-stat">
                <span>
                  <span className="sol-dot red" /> {' '}{tx('Absent')}{' '}</span>
                <strong>{attendanceStats.absent}</strong>
              </div>
              <div className="sol-ring-stat">
                <span>
                  <span className="sol-dot amber" /> {' '}{tx('Late')}{' '}</span>
                <strong>{attendanceStats.late}</strong>
              </div>
              <div className="sol-ring-stat">
                <span>
                  <span className="sol-dot violet" /> {' '}{tx('Excused')}{' '}</span>
                <strong>{attendanceStats.excused}</strong>
              </div>
            </div>
          </div>
          <div className="sol-divider sol-mt-3" />
          <div className="sol-row sol-between sol-mt-3">
            <div>
              <div className="sol-kpi-label">{tx('Fee collection target')}</div>
              <div className="sol-small sol-muted sol-mt-2">
                {compactMoney(feeSummary.collected)} {' '}{tx('of')}{' '}
                {compactMoney(feeSummary.collected + feeSummary.outstanding)}
              </div>
            </div>
            <Badge tone="accent" dot>
              {targetPct}%
            </Badge>
          </div>
          <div className="sol-mt-2">
            <Progress value={targetPct} label={tx('Fee collection target')} />
          </div>
        </Card>
      </div>

      <div className="sol-grid sol-grid-2">
        <Card
          title={tx('Admissions pipeline')}
          subtitle={tx('{p1} applications in progress', { p1: enrollmentStats.open })}
          flush
          action={
            <Link href={hrefFor('enrollment')} className="sol-btn sol-btn-ghost sol-btn-sm">
              {tx('All applications')}{' '}<ArrowRight size={13} aria-hidden />
            </Link>
          }
        >
          <div className="sol-card-body">
            <div className="sol-grid sol-grid-4">
              {enrolmentStages.map((stage) => {
                const count = enrollments.filter((e) => e.stage === stage.id).length;
                return (
                  <div key={stage.id}>
                    <div className="sol-between sol-small">
                      <span className="sol-muted">{tx(stage.label)}</span>
                      <Badge tone={stage.tone}>{count}</Badge>
                    </div>
                    <div className="sol-mt-2">
                      <Progress
                        value={(count / Math.max(1, enrollments.length)) * 100}
                        label={tx('{p1} applications', { p1: stage.label })}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="sol-list">
            {enrollments
              .filter((e) => e.stage === 'offered' || e.stage === 'assessment')
              .slice(0, 4)
              .map((e) => (
                <Link key={e.id} href={hrefFor('enrollment')} className="sol-list-row">
                  <Avatar name={e.applicant} size="sm" />
                  <div className="sol-list-main">
                    <div className="sol-list-title">{e.applicant}</div>
                    <div className="sol-list-sub">
                      {e.class_name} {' '}{tx('· guardian')}{' '}{e.guardian}
                    </div>
                  </div>
                  <div className="sol-list-side">
                    <StatusBadge status={e.stage} />
                    <small>{fmtDate(e.submitted_at)}</small>
                  </div>
                </Link>
              ))}
          </div>
        </Card>

        <Card
          title={tx('Outstanding fees')}
          subtitle={tx('{p1} largest balances to follow up', { p1: collecting.length })}
          flush
          action={
            <Link href={hrefFor('fees')} className="sol-btn sol-btn-ghost sol-btn-sm">
              {tx('Fee register')}{' '}<ArrowRight size={13} aria-hidden />
            </Link>
          }
        >
          <div className="sol-list">
            {collecting.map((s) => (
              <Link key={s.id} href={hrefFor('fees')} className="sol-list-row">
                <Avatar name={s.full_name} size="sm" />
                <div className="sol-list-main">
                  <div className="sol-list-title">{s.full_name}</div>
                  <div className="sol-list-sub">
                    {s.class_name} · {s.guardian}
                  </div>
                </div>
                <div className="sol-list-side">
                  <strong className="sol-num">{compactMoney(s.balance)}</strong>
                  <small className="sol-muted">{tx('balance')}</small>
                </div>
              </Link>
            ))}
            {!collecting.length ? (
              <div className="sol-list-row sol-small sol-muted">
                <Icon name="checkCircle" size={15} /> {' '}{tx('No outstanding balances this term.')}{' '}</div>
            ) : null}
          </div>
        </Card>
      </div>

      <div className="sol-split">
        <Card
          title={tx('Classes')}
          subtitle={tx('{p1} classes · {p2}% average attendance', { p1: classes.length, p2: studentStats.averageAttendance })}
          action={
            <Link href={hrefFor('classes')} className="sol-btn sol-btn-ghost sol-btn-sm">
              {tx('All classes')}{' '}<ArrowRight size={13} aria-hidden />
            </Link>
          }
        >
          <div className="sol-mini-rooms">
            {classes.slice(0, 10).map((c) => (
              <Link key={c.id} href={hrefFor('classes')} className="sol-mini-room" data-status="available">
                <strong>{tx(c.name)}</strong>
                <small>
                  {c.students}/{c.capacity} · {c.attendance_rate}%
                </small>
              </Link>
            ))}
          </div>
          <div className="sol-divider sol-mt-3" />
          <div className="sol-grid sol-grid-3 sol-mt-3">
            <div>
              <div className="sol-kpi-label">{tx('Students')}</div>
              <div className="sol-kpi-value" style={{ fontSize: 21 }}>
                {studentStats.total}
              </div>
            </div>
            <div>
              <div className="sol-kpi-label">{tx('Teachers')}</div>
              <div className="sol-kpi-value" style={{ fontSize: 21 }}>
                {teachers.filter((t) => t.status === 'active').length}
              </div>
            </div>
            <div>
              <div className="sol-kpi-label">{tx('Average score')}</div>
              <div className="sol-kpi-value" style={{ fontSize: 21 }}>
                {studentStats.averageScore}%
              </div>
            </div>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card
            title={lessonsLabel}
            subtitle={tx('{p1} on the timetable', { p1: todayLessons.length })}
            action={
              <Link href={hrefFor('timetable')} className="sol-btn sol-btn-ghost sol-btn-sm">
                {tx('Timetable')}{' '}</Link>
            }
          >
            <div className="sol-stack-2">
              {todayLessons.map((slot) => (
                <div key={slot.id} className="sol-between">
                  <div>
                    <div className="sol-list-title">
                      {tx(slot.subject)} · {slot.class_name}
                    </div>
                    <div className="sol-small sol-muted">
                      {slot.teacher} · {slot.room}
                    </div>
                  </div>
                  <span className="sol-small sol-muted sol-num">{slot.start}</span>
                </div>
              ))}
              {!todayLessons.length ? (
                <div className="sol-small sol-muted">{tx('No lessons scheduled today.')}</div>
              ) : null}
            </div>
          </Card>

          <Card title={tx('Recent activity')} subtitle={tx('Across the school')} flush>
            <div className="sol-card-body" style={{ padding: '14px 18px' }}>
              <div className="sol-timeline">
                {activity.slice(0, 5).map((a) => (
                  <div key={a.id} className="sol-timeline-item">
                    <span className="sol-timeline-dot">
                      <Icon name={kindIcon[a.kind] || 'dot'} size={14} />
                    </span>
                    <div className="sol-timeline-body">
                      <strong>{tx(a.title)}</strong>
                      <small>{tx(a.detail)}</small>
                    </div>
                    <span className="sol-timeline-time">{a.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div className="sol-grid sol-grid-3 sol-mt-3">
        {teachers
          .filter((t) => t.status === 'active')
          .slice(0, 3)
          .map((t) => (
            <Card key={t.id} tight>
              <div className="sol-row sol-between">
                <div className="sol-row sol-gap-2">
                  <Avatar name={t.full_name} />
                  <div>
                    <div className="sol-list-title">{t.full_name}</div>
                    <div className="sol-list-sub">{tx(t.subject)}</div>
                  </div>
                </div>
                <Badge tone={t.attendance_rate >= 95 ? 'green' : 'amber'}>{t.attendance_rate}%</Badge>
              </div>
              <div className="sol-mt-3">
                <Progress
                  value={t.attendance_rate}
                  tone={t.attendance_rate >= 95 ? 'green' : 'amber'}
                  label={tx('{p1} attendance', { p1: t.full_name })}
                />
              </div>
              <div className="sol-small sol-muted sol-mt-2">
                {t.classes} {' '}{tx('classes ·')}{' '}{t.students} {' '}{tx('students')}{' '}</div>
            </Card>
          ))}
      </div>
    </>
  );
}
