'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useState } from 'react';
import {
  Avatar,
  Badge,
  Banner,
  Card,
  Field,
  PageHeader,
  Sheet,
  StatusBadge,
  Switch,
  TableWrap,
  Td,
  Th,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { money } from '../format';
import { firm, orgSettings, team } from './mock';
import { useSolutionsLive } from '../live';
import { toastInviteResult } from '../invite-feedback';
import { mailto } from '../action-helpers';

/* ── Business settings ────────────────────────────────────────────── */

const RATE_CARD = [
  { discipline: 'Strategy', rate: 75000, members: 1 },
  { discipline: 'Design', rate: 65000, members: 4 },
  { discipline: 'Engineering', rate: 50000, members: 1 },
  { discipline: 'Content', rate: 40000, members: 1 },
  { discipline: 'Operations', rate: 38000, members: 1 },
];

export function ProfessionalBusinessSettings() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: firm.name,
    legal: firm.legalName,
    phone: firm.phone,
    email: firm.email,
    website: firm.website,
    address: firm.address,
    rate: String(firm.standardRate),
    tax: String(firm.taxRate),
    terms: String(firm.paymentTerms),
    target: String(firm.monthlyTarget),
  });
  const [settings, setSettings] = useState({
    autoDraft: orgSettings.autoDraft ?? true,
    overdueChase: orgSettings.overdueChase ?? true,
    timesheet: orgSettings.timesheet ?? true,
    digest: orgSettings.digest ?? true,
  });
  const set =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async () => {
    setSaving(true);
    const res = await mutate({
      action: 'settings_save',
      settings: { ...form, ...settings, currency: firm.currency },
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not save business settings.');
      return;
    }
    toast(tx('Business settings saved.'));
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="settings" size={13} /> {' '}{tx('Workspace')}{' '}</>
        }
        title={tx('Business settings')}
        subtitle={tx('Firm details, rates, billing defaults and the automation that keeps the studio moving.')}
        actions={
          <button
            type="button"
            className="sol-btn sol-btn-primary"
            onClick={save}
            disabled={saving}
          >
            {saving ? tx('Saving…') : tx('Save changes')}
          </button>
        }
      />

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Firm details')} subtitle={tx('Shown on invoices, proposals and client emails')}>
          <div className="sol-form-grid">
            <Field label={tx('Trading name')} className="full">
              <input className="sol-input" value={form.name} onChange={set('name')} />
            </Field>
            <Field label={tx('Legal name')} className="full">
              <input className="sol-input" value={form.legal} onChange={set('legal')} />
            </Field>
            <Field label={tx('Phone')}>
              <input className="sol-input" value={form.phone} onChange={set('phone')} />
            </Field>
            <Field label={tx('Email')}>
              <input className="sol-input" value={form.email} onChange={set('email')} />
            </Field>
            <Field label={tx('Website')} className="full">
              <input className="sol-input" value={form.website} onChange={set('website')} />
            </Field>
            <Field label={tx('Address')} className="full">
              <textarea className="sol-textarea" rows={2} value={form.address} onChange={set('address')} />
            </Field>
            <Field label={tx('Registration')} className="full">
              <input className="sol-input" value="RC 1482092 · VAT NG-4482019" readOnly />
            </Field>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Rates & billing')} subtitle={tx('Applied to invoices and project costing')}>
            <div className="sol-form-grid">
              <Field label={tx('Standard hourly rate')} className="full">
                <input
                  className="sol-input"
                  value={form.rate}
                  onChange={set('rate')}
                  inputMode="numeric"
                />
              </Field>
              <Field label={tx('VAT / tax rate')} hint={tx('Percent added to invoices.')}>
                <input className="sol-input" value={form.tax} onChange={set('tax')} inputMode="decimal" />
              </Field>
              <Field label={tx('Payment terms')} hint={tx('Days until an invoice is due.')}>
                <input className="sol-input" value={form.terms} onChange={set('terms')} inputMode="numeric" />
              </Field>
              <Field label={tx('Monthly revenue target')} className="full">
                <input
                  className="sol-input"
                  value={form.target}
                  onChange={set('target')}
                  inputMode="numeric"
                />
              </Field>
              <div className="full sol-small sol-muted">
                {tx('At the current rate, the studio needs roughly')}{' '}
                <strong>{Math.round(Number(form.target || 0) / Math.max(1, Number(form.rate || 1)))}</strong>{' '}
                {tx('billable hours a month to hit target.')}{' '}</div>
            </div>
          </Card>

          <Card title={tx('Automation')} subtitle={tx('Defaults that keep delivery and billing in sync')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Draft invoices from billable time')}</strong>
                <small>{tx('Create month-end drafts automatically from unbilled hours.')}</small>
              </div>
              <Switch
                checked={settings.autoDraft}
                onChange={(v) => setSettings((s) => ({ ...s, autoDraft: v }))}
                label={tx('Draft invoices automatically')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Overdue payment reminders')}</strong>
                <small>{tx('Email clients 3 and 14 days after an invoice falls due.')}</small>
              </div>
              <Switch
                checked={settings.overdueChase}
                onChange={(v) => setSettings((s) => ({ ...s, overdueChase: v }))}
                label={tx('Overdue reminders')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Timesheet reminders')}</strong>
                <small>{tx('Nudge the team every Friday at 16:00.')}</small>
              </div>
              <Switch
                checked={settings.timesheet}
                onChange={(v) => setSettings((s) => ({ ...s, timesheet: v }))}
                label={tx('Timesheet reminders')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Monday studio digest')}</strong>
                <small>{tx('Delivery, cash and utilisation in one email.')}</small>
              </div>
              <Switch
                checked={settings.digest}
                onChange={(v) => setSettings((s) => ({ ...s, digest: v }))}
                label={tx('Monday digest')}
              />
            </div>
          </Card>
        </div>
      </div>

      <Card title={tx('Rate card')} subtitle={tx('Standard hourly rates by discipline')} flush className="sol-mt-3">
        <TableWrap>
          <table className="sol-table">
            <thead>
              <tr>
                <Th>{tx('Discipline')}</Th>
                <Th align="right">{tx('People')}</Th>
                <Th align="right">{tx('Standard rate')}</Th>
                <Th align="right" width={90} />
              </tr>
            </thead>
            <tbody>
              {RATE_CARD.map((r) => (
                <tr key={r.discipline}>
                  <Td>
                    <span className="strong">{r.discipline}</span>
                  </Td>
                  <Td align="right" className="num">
                    {r.members}
                  </Td>
                  <Td align="right" className="num">
                    {money(r.rate)}{tx('/hr')}{' '}</Td>
                  <Td align="right">
                    <button
                      type="button"
                      className="sol-btn sol-btn-ghost sol-btn-sm"
                      onClick={() => toast(tx('{p1} rate editor opened.', { p1: r.discipline }))}
                    >
                      {tx('Edit')}{' '}</button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>

      <Banner
        tone="amber"
        icon="help"
        title={tx('Danger zone')}
        action={
          <button
            type="button"
            className="sol-btn sol-btn-danger sol-btn-sm"
            onClick={() => { if(window.confirm(tx('Close this workspace? This should only be done by the owner.'))) toast(tx('Contact support to close the workspace.')); }}
          >
            {tx('Close workspace')}{' '}</button>
        }
      >
        {tx('Closing the studio workspace hides it from clients and stops new invoices. Existing records are kept for seven years.')}{' '}</Banner>
    </>
  );
}

/* ── Account ──────────────────────────────────────────────────────── */

export function ProfessionalAccount() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [name, setName] = useState(firm.ownerName);
  const [email, setEmail] = useState(firm.ownerEmail);
  const [twoFactor, setTwoFactor] = useState(true);
  const [emails, setEmails] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', discipline: 'Design' });

  const inviteStaff = async () => {
    const staffName = inviteForm.name.trim();
    const staffEmail = inviteForm.email.trim().toLowerCase();
    if (!staffName || !staffEmail || !staffEmail.includes('@')) {
      toast(tx('Add a name and valid email to send the invite.'));
      return;
    }
    setInviteSaving(true);
    const res = await mutate({
      action: 'record_create',
      module: 'team',
      title: staffName,
      status: 'active',
      meta: { email: staffEmail, discipline: inviteForm.discipline },
    });
    setInviteSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not add the team member.');
      return;
    }
    toastInviteResult(toast, { staffName, email: staffEmail, result: res });
    setInviteForm({ name: '', email: '', discipline: 'Design' });
    setInviteOpen(false);
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="user" size={13} /> {' '}{tx('Workspace')}{' '}</>
        }
        title={tx('Account')}
        subtitle={tx('Your profile, security and notification preferences.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={async () => { const res = await mutate({ action: 'settings_save', ownerName: name.trim(), ownerEmail: email.trim(), dailyDigest: emails, twoFactor }); toast(res.ok ? 'Account updated.' : (res.error || 'Could not update account.')); }}>
            {tx('Save changes')}{' '}</button>
        }
      />

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Your profile')} subtitle={tx('How you appear to the team and clients')}>
          <div className="sol-row sol-gap-2" style={{ marginBottom: 14 }}>
            <Avatar name={name} size="lg" />
            <div>
              <div className="sol-person-name">{name}</div>
              <div className="sol-person-sub">{tx('Owner ·')}{' '}{tx(firm.name)}</div>
            </div>
          </div>
          <div className="sol-form-grid">
            <Field label={tx('Full name')} className="full">
              <input className="sol-input" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label={tx('Email')} className="full">
              <input className="sol-input" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label={tx('Role')} className="full">
              <input className="sol-input" value="Founder & strategy lead" readOnly />
            </Field>
            <Field label={tx('Signature')} className="full" hint={tx('Added to invoices and client emails.')}>
              <textarea
                className="sol-textarea"
                rows={2}
                defaultValue={`${firm.ownerName} · ${firm.name} · ${firm.phone}`}
              />
            </Field>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Security')} subtitle={tx('Keep the studio workspace safe')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Two-factor authentication')}</strong>
                <small>{tx('Require a code from your phone at sign-in.')}</small>
              </div>
              <Switch checked={twoFactor} onChange={setTwoFactor} label={tx('Two factor authentication')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Password')}</strong>
                <small>{tx('Last changed 3 months ago.')}</small>
              </div>
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={() => (()=>{const {mailto}=require('../action-helpers'); const ok=mailto(typeof email!=='undefined'?email:'','Password reset request'); toast(ok?'Reset email draft opened.':'No email address available.');})()}
              >
                {tx('Change')}{' '}</button>
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Active sessions')}</strong>
                <small>{tx('3 devices signed in.')}</small>
              </div>
              <button
                type="button"
                className="sol-btn sol-btn-ghost sol-btn-sm"
                onClick={() => toast(tx('Session management is handled by your auth provider.'))}
              >
                {tx('Sign out')}{' '}</button>
            </div>
          </Card>

          <Card title={tx('Notifications')} subtitle={tx('What lands in your inbox')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Daily summary email')}</strong>
                <small>{tx('Tasks, deadlines and cash each morning.')}</small>
              </div>
              <Switch checked={emails} onChange={setEmails} label={tx('Daily summary email')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Project alerts')}</strong>
                <small>{tx('Budget overruns, blocked tasks and at-risk delivery.')}</small>
              </div>
              <Switch checked onChange={() => toast(tx('Project alerts are on.'))} label={tx('Project alerts')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Invoice activity')}</strong>
                <small>{tx('Payments received and reminders sent.')}</small>
              </div>
              <Switch checked onChange={() => toast(tx('Invoice alerts are on.'))} label={tx('Invoice activity')} />
            </div>
          </Card>
        </div>
      </div>

      <Card
        title={tx('Workspace access')}
        subtitle={tx('{p1} people have a seat in {p2}', { p1: team.length, p2: firm.name })}
        action={
          <button
            type="button"
            className="sol-btn sol-btn-subtle sol-btn-sm"
            onClick={() => setInviteOpen(true)}
          >
            <Icon name="plus" size={14} /> {' '}{tx('Invite')}{' '}</button>
        }
        flush
        className="sol-mt-3"
      >
        <TableWrap>
          <table className="sol-table">
            <thead>
              <tr>
                <Th>{tx('Name')}</Th>
                <Th>{tx('Role')}</Th>
                <Th>{tx('Email')}</Th>
                <Th>{tx('Status')}</Th>
              </tr>
            </thead>
            <tbody>
              {team.slice(0, 6).map((m) => (
                <tr key={m.id}>
                  <Td>
                    <div className="sol-person">
                      <Avatar name={m.full_name} />
                      <span className="sol-person-name">{m.full_name}</span>
                    </div>
                  </Td>
                  <Td className="muted">{tx(m.role)}</Td>
                  <Td className="muted">{m.email}</Td>
                  <Td>
                    <StatusBadge status={m.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>

      <div className="sol-mt-3">
        <Badge tone="green" dot>
          {tx('Workspace healthy ·')}{' '}{team.filter((m) => m.status === 'active').length} {' '}{tx('active seats')}{' '}</Badge>
      </div>

      <Sheet
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={tx('Invite a team member')}
        subtitle={tx('They will get an email to join the workspace.')}
        width={440}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setInviteOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={inviteStaff} disabled={inviteSaving}>
              {inviteSaving ? tx('Sending…') : tx('Send invite')}
            </button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Full name')} className="full">
            <input
              className="sol-input"
              value={inviteForm.name}
              onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
              placeholder={tx('e.g. Ada Okafor')}
            />
          </Field>
          <Field label={tx('Work email')} className="full">
            <input
              type="email"
              className="sol-input"
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              placeholder={tx('name@firm.com')}
            />
          </Field>
          <Field label={tx('Discipline')} className="full">
            <select
              className="sol-select"
              value={inviteForm.discipline}
              onChange={(e) => setInviteForm({ ...inviteForm, discipline: e.target.value })}
            >
              {['Design', 'Engineering', 'Strategy', 'Content', 'Operations'].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </Field>
        </div>
      </Sheet>
    </>
  );
}
