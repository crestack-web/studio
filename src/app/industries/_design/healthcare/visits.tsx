'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Banner,
  Card,
  Field,
  Kpi,
  PageHeader,
  Sheet,
  StatusBadge,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { secondsLabel } from '../format';
import { clinicians, patients, visitStats, visits } from './mock';
import type { Visit } from '../types';
import { useSolutionsLive } from '../live';

const COLUMNS: { id: Visit['status']; label: string }[] = [
  { id: 'waiting', label: 'Waiting' },
  { id: 'in_consultation', label: 'In consultation' },
  { id: 'completed', label: 'Completed' },
];

export function HealthcareVisits() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [selected, setSelected] = useState<Visit | null>(null);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [form, setForm] = useState({
    patient: patients[0]?.full_name || '',
    clinician: clinicians[0]?.full_name || '',
    reason: '',
    room: 'Consult 1',
  });

  const fever = visits.filter((v) => v.vitals.temperature >= 38);

  const submit = async () => {
    if (!form.reason.trim()) {
      toast(tx('Add a reason for the visit before checking the patient in.'));
      return;
    }
    const patient = patients.find((p) => p.full_name === form.patient);
    const clinician = clinicians.find((c) => c.full_name === form.clinician);
    const res = await mutate({
      action: 'visit_create',
      patientId: patient?.id,
      patientName: form.patient,
      clinicianName: form.clinician,
      department: clinician?.department,
      reason: form.reason.trim(),
      room: form.room,
      visitType: 'consultation',
    });
    if (!res.ok) {
      toast(res.error || 'Could not check the patient in.');
      return;
    }
    toast(tx('{p1} checked in and added to the waiting queue.', { p1: form.patient }));
    setCheckInOpen(false);
    setForm({ ...form, reason: '' });
  };

  return (
    <>
      <PageHeader
        eyebrow={tx('Care delivery')}
        title={tx('Visits')}
        subtitle={tx('The live care queue — from check-in through consultation to completion.')}
        meta={
          <>
            <Badge tone="amber" dot>
              {visitStats.queue} {' '}{tx('waiting')}{' '}</Badge>
            <span className="sol-small sol-muted">{tx('Average wait')}{' '}{visitStats.avgWait} {' '}{tx('minutes')}</span>
          </>
        }
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => setCheckInOpen(true)}>
            <Plus size={15} aria-hidden /> {' '}{tx('Check in patient')}{' '}</button>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Waiting')} value={visitStats.queue} icon="clock" foot={tx('Checked in, not yet seen')} accent />
        <Kpi
          label={tx('In consultation')}
          value={visitStats.inConsultation}
          icon="stethoscope"
          foot={tx('With a clinician now')}
        />
        <Kpi label={tx('Completed')} value={visitStats.completed} icon="checkCircle" foot={tx('Consultations closed today')} />
        <Kpi
          label={tx('Average wait')}
          value={`${visitStats.avgWait}m`}
          icon="activity"
          delta="-4m"
          deltaDir="down"
          foot={tx('vs last week')}
        />
      </div>

      {fever.length ? (
        <div className="sol-mt-3">
          <Banner tone="amber" icon="alert" title={tx('{p1} patient with a fever flag', { p1: fever.length })}>
            {fever.map((v) => v.patient_name).join(', ')} {' '}{tx('· temperature at or above 38°C. Review before the consultation starts.')}{' '}</Banner>
        </div>
      ) : null}

      <div className="sol-grid sol-grid-3 sol-mt-4">
        {COLUMNS.map((col) => {
          const items = visits.filter((v) => v.status === col.id);
          return (
            <div key={col.id} className="sol-board-col">
              <div className="sol-board-head">
                <span>{tx(col.label)}</span>
                <span className="sol-board-count">{items.length}</span>
              </div>
              {items.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className="sol-board-card"
                  style={{ textAlign: 'start', cursor: 'pointer' }}
                  onClick={() => setSelected(v)}
                >
                  <div className="sol-board-card-top">
                    <span className="sol-board-person">
                      <Avatar name={v.patient_name} size="sm" />
                      {v.patient_name}
                    </span>
                    {v.vitals.temperature >= 38 ? <Badge tone="red">{tx('Fever')}</Badge> : null}
                  </div>
                  <strong>{tx(v.reason)}</strong>
                  <small>
                    {v.clinician} · {v.room}
                  </small>
                  <div className="sol-board-foot">
                    <span className="sol-small sol-muted">{secondsLabel(v.checked_in_at)}</span>
                    <StatusBadge status={v.status} />
                  </div>
                </button>
              ))}
              {!items.length ? (
                <div className="sol-small sol-muted" style={{ padding: '10px 4px' }}>
                  {tx('Nothing here right now.')}{' '}</div>
              ) : null}
            </div>
          );
        })}
      </div>

      <Sheet
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.patient_name || 'Visit'}
        subtitle={selected ? `${selected.reason} · ${selected.department}` : undefined}
        width={440}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => {
                toast(
                  selected?.status === 'completed'
                    ? `Visit summary for ${selected.patient_name} opened.`
                    : `${selected?.patient_name} consultation completed.`,
                );
                setSelected(null);
              }}
            >
              {selected?.status === 'completed' ? tx('View summary') : tx('Complete visit')}
            </button>
          </>
        }
      >
        {selected ? (
          <div className="sol-stack-3">
            <div className="sol-row sol-between">
              <div className="sol-row sol-gap-2">
                <Avatar name={selected.patient_name} size="lg" />
                <div>
                  <div className="sol-person-name">{selected.patient_name}</div>
                  <div className="sol-person-sub">
                    {selected.clinician} · {selected.room}
                  </div>
                </div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('Checked in')}</span>
                <strong>{secondsLabel(selected.checked_in_at)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Visit type')}</span>
                <strong>{selected.type.replace(/_/g, ' ')}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Department')}</span>
                <strong>{tx(selected.department)}</strong>
              </div>
            </div>

            <div>
              <div className="sol-label">{tx('Vitals')}</div>
              <div className="sol-grid sol-grid-3 sol-mt-2">
                <div className="sol-kpi" style={{ padding: 12 }}>
                  <div className="sol-kpi-label">{tx('BP')}</div>
                  <div className="sol-kpi-value" style={{ fontSize: 18 }}>
                    {selected.vitals.blood_pressure}
                  </div>
                </div>
                <div className="sol-kpi" style={{ padding: 12 }}>
                  <div className="sol-kpi-label">{tx('Temp')}</div>
                  <div className="sol-kpi-value" style={{ fontSize: 18 }}>
                    {selected.vitals.temperature}°C
                  </div>
                </div>
                <div className="sol-kpi" style={{ padding: 12 }}>
                  <div className="sol-kpi-label">{tx('Pulse')}</div>
                  <div className="sol-kpi-value" style={{ fontSize: 18 }}>
                    {selected.vitals.pulse}
                  </div>
                </div>
                <div className="sol-kpi" style={{ padding: 12 }}>
                  <div className="sol-kpi-label">{tx('Weight')}</div>
                  <div className="sol-kpi-value" style={{ fontSize: 18 }}>
                    {selected.vitals.weight}{tx('kg')}{' '}</div>
                </div>
                <div className="sol-kpi" style={{ padding: 12 }}>
                  <div className="sol-kpi-label">{tx('Oxygen')}</div>
                  <div className="sol-kpi-value" style={{ fontSize: 18 }}>
                    {selected.vitals.oxygen}%
                  </div>
                </div>
                <div className="sol-kpi" style={{ padding: 12 }}>
                  <div className="sol-kpi-label">{tx('Room')}</div>
                  <div className="sol-kpi-value" style={{ fontSize: 18 }}>
                    {selected.room.replace('Consult ', 'C')}
                  </div>
                </div>
              </div>
            </div>

            {selected.diagnosis ? (
              <div>
                <div className="sol-label">{tx('Diagnosis')}</div>
                <p className="sol-small sol-mt-2" style={{ lineHeight: 1.6 }}>
                  {tx(selected.diagnosis)}
                </p>
              </div>
            ) : null}

            {selected.note ? (
              <div>
                <div className="sol-label">{tx('Clinical note')}</div>
                <p className="sol-small sol-muted sol-mt-2" style={{ lineHeight: 1.6 }}>
                  {tx(selected.note)}
                </p>
              </div>
            ) : null}

            <div className="sol-row sol-gap-2 sol-wrap">
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={async () => {
                  const raw = window.prompt(tx('Vitals: blood pressure, temperature (C), pulse, weight (kg), SpO2 (%)'), '120/80, 36.8, 76, 70, 98');
                  if (!raw) return;
                  const [bp, temp, pulse, weight, oxygen] = raw.split(',').map((v) => v.trim());
                  const res = await mutate({
                    action: 'visit_update',
                    id: selected.id,
                    status: 'in_progress',
                    vitals: {
                      blood_pressure: bp || '',
                      temperature: Number(temp) || 0,
                      pulse: Number(pulse) || 0,
                      weight: Number(weight) || 0,
                      oxygen: Number(oxygen) || 0,
                    },
                  });
                  if (!res.ok) {
                    toast(res.error || 'Could not record vitals.');
                    return;
                  }
                  toast(tx('Vitals recorded for {p1}.', { p1: selected.patient_name }));
                  setSelected(null);
                }}
              >
                <Icon name="activity" size={14} /> {' '}{tx('Record vitals')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={async () => {
                  const test = window.prompt(tx('Which lab test should be requested?'));
                  if (!test?.trim()) return;
                  const note = [selected.note, `Lab request: ${test.trim()}`].filter(Boolean).join('\n');
                  const res = await mutate({ action: 'visit_update', id: selected.id, notes: note });
                  if (!res.ok) {
                    toast(res.error || 'Could not create the lab request.');
                    return;
                  }
                  toast(tx('Lab request created for {p1}.', { p1: selected.patient_name }));
                  setSelected(null);
                }}
              >
                <Icon name="flask" size={14} /> {' '}{tx('Request lab')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-ghost sol-btn-sm"
                onClick={async () => {
                  const rx = window.prompt(tx('Prescription (drug, dose, frequency, duration)'));
                  if (!rx?.trim()) return;
                  const note = [selected.note, `Rx: ${rx.trim()}`].filter(Boolean).join('\n');
                  const res = await mutate({ action: 'visit_update', id: selected.id, notes: note });
                  if (!res.ok) {
                    toast(res.error || 'Could not save the prescription.');
                    return;
                  }
                  toast(tx('Prescription saved for {p1}.', { p1: selected.patient_name }));
                  setSelected(null);
                }}
              >
                <Icon name="pill" size={14} /> {' '}{tx('Prescribe')}{' '}</button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={checkInOpen}
        onClose={() => setCheckInOpen(false)}
        title={tx('Check in a patient')}
        subtitle={tx('Add a walk-in or booked patient to the care queue.')}
        width={460}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setCheckInOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={submit}>
              <Icon name="login" size={15} /> {' '}{tx('Check in')}{' '}</button>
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
          <Field label={tx('Clinician')}>
            <select
              className="sol-select"
              value={form.clinician}
              onChange={(e) => setForm({ ...form, clinician: e.target.value })}
            >
              {clinicians.map((c) => (
                <option key={c.id}>{c.full_name}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('Room')}>
            <select
              className="sol-select"
              value={form.room}
              onChange={(e) => setForm({ ...form, room: e.target.value })}
            >
              {['Consult 1', 'Consult 2', 'Consult 3', 'Consult 4', 'Consult 5', 'Consult 6'].map(
                (r) => (
                  <option key={r}>{r}</option>
                ),
              )}
            </select>
          </Field>
          <Field label={tx('Reason for visit')} className="full">
            <input
              className="sol-input"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder={tx('e.g. Fever and chills')}
            />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
