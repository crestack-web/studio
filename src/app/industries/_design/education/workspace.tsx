'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useState } from 'react';
import { Avatar, Badge, Banner, Card, Field, PageHeader, Sheet, Switch, TableWrap, Td, Th, useToast } from '../primitives';
import { Icon } from '../icons';
import { classes, orgSettings, school, teachers } from './mock';
import { useSolutionsLive } from '../live';
import { toastInviteResult } from '../invite-feedback';
import { mailto } from '../action-helpers';

/* ── School settings ───────────────────────────────────────────────── */

export function EducationSchoolSettings() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: school.name,
    legal: school.legalName,
    principal: school.principal,
    location: school.location,
    address: school.address,
    phone: school.phone,
    email: school.email,
    website: school.website,
    motto: school.motto,
    session: school.session,
  });
  const [settings, setSettings] = useState({
    smsGuardians: orgSettings.smsGuardians ?? true,
    lateFeePolicy: orgSettings.lateFeePolicy ?? true,
    autoReceipts: orgSettings.autoReceipts ?? true,
    termReminders: orgSettings.termReminders ?? true,
  });

  const save = async () => {
    setSaving(true);
    const res = await mutate({
      action: 'settings_save',
      settings: { ...form, ...settings, currency: school.currency },
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not save school settings.');
      return;
    }
    toast(tx('School settings saved.'));
  };

  const set =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const feeRows = Object.entries(
    classes.reduce<Record<string, { count: number; amount: number }>>((acc, c) => {
      const level = c.level;
      if (!acc[level]) acc[level] = { count: 0, amount: 0 };
      acc[level].count += 1;
      acc[level].amount += c.fee_amount;
      return acc;
    }, {}),
  );

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="settings" size={13} /> {' '}{tx('Workspace')}{' '}</>
        }
        title={tx('School settings')}
        subtitle={tx('Institution profile, fee schedule and the automations that keep operations smooth.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={save} disabled={saving}>
            {saving ? tx('Saving…') : tx('Save changes')}
          </button>
        }
      />

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Institution profile')} subtitle={tx('Shown on reports, communications and the parent portal')}>
          <div className="sol-form-grid">
            <Field label={tx('School name')} className="full">
              <input className="sol-input" value={form.name} onChange={set('name')} />
            </Field>
            <Field label={tx('Legal name')} className="full">
              <input className="sol-input" value={form.legal} onChange={set('legal')} />
            </Field>
            <Field label={tx('Principal / owner')}>
              <input className="sol-input" value={form.principal} onChange={set('principal')} />
            </Field>
            <Field label={tx('Session')}>
              <input className="sol-input" value={form.session} onChange={set('session')} />
            </Field>
            <Field label={tx('Location')} className="full">
              <input className="sol-input" value={form.location} onChange={set('location')} />
            </Field>
            <Field label={tx('Address')} className="full">
              <textarea className="sol-textarea" rows={2} value={form.address} onChange={set('address')} />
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
            <Field label={tx('Motto')} className="full">
              <input className="sol-input" value={form.motto} onChange={set('motto')} />
            </Field>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Fee schedule')} subtitle={tx('Per-level annual tuition')}>
            <div className="sol-stack-2">
              {feeRows.map(([level, row]) => (
                <div key={level} className="sol-list-row" style={{ border: 'none', padding: 0 }}>
                  <div className="sol-list-main">
                    <div className="sol-list-title" style={{ fontSize: 13 }}>{level}</div>
                  </div>
                  <div className="sol-list-side">
                    <small className="sol-muted">{row.count} {' '}{tx('classes')}</small>
                    <strong className="sol-num">₦{(row.amount / 1_000_000).toFixed(1)}{tx('M/yr')}</strong>
                  </div>
                </div>
              ))}
            </div>
            <div className="sol-divider sol-mt-3" />
            <div className="sol-small sol-muted">
              {tx('Fee policy: termly billing with instalment plans. Outstanding balances escalate after 14 days.')}{' '}</div>
          </Card>

          <Card title={tx('Automation')} subtitle={tx('Defaults for guardians, receipts and term reminders')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('SMS guardians')}</strong>
                <small>{tx('Notify guardians of absences and fee reminders.')}</small>
              </div>
              <Switch
                checked={settings.smsGuardians}
                onChange={(v) => setSettings((s) => ({ ...s, smsGuardians: v }))}
                label={tx('SMS guardians')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Late fee policy')}</strong>
                <small>{tx('Charge a small late fee after the due date.')}</small>
              </div>
              <Switch
                checked={settings.lateFeePolicy}
                onChange={(v) => setSettings((s) => ({ ...s, lateFeePolicy: v }))}
                label={tx('Late fee policy')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Auto receipts')}</strong>
                <small>{tx('Issue receipts automatically after settlement.')}</small>
              </div>
              <Switch
                checked={settings.autoReceipts}
                onChange={(v) => setSettings((s) => ({ ...s, autoReceipts: v }))}
                label={tx('Auto receipts')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Term reminders')}</strong>
                <small>{tx('Heads-up before resumption and mid-term break.')}</small>
              </div>
              <Switch
                checked={settings.termReminders}
                onChange={(v) => setSettings((s) => ({ ...s, termReminders: v }))}
                label={tx('Term reminders')}
              />
            </div>
          </Card>
        </div>
      </div>

      <Banner tone="amber" icon="help" title={tx('Term close')}>
        {tx('The current term closes in 34 days. Fee statements are generated automatically and outstanding balances are escalated to the bursar on the due date.')}{' '}</Banner>
    </>
  );
}

/* ── Account ───────────────────────────────────────────────────────── */

export function EducationAccount() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [name, setName] = useState(school.ownerName);
  const [email, setEmail] = useState(school.ownerEmail);
  const [twoFactor, setTwoFactor] = useState(true);
  const [digest, setDigest] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', subject: '' });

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
      module: 'teachers',
      title: staffName,
      status: 'active',
      meta: { email: staffEmail, subject: inviteForm.subject.trim() },
    });
    setInviteSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not add the teacher.');
      return;
    }
    toastInviteResult(toast, { staffName, email: staffEmail, result: res });
    setInviteForm({ name: '', email: '', subject: '' });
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
          <button type="button" className="sol-btn sol-btn-primary" onClick={async () => { const res = await mutate({ action: 'settings_save', ownerName: name.trim(), ownerEmail: email.trim(), dailyDigest: digest, twoFactor }); toast(res.ok ? 'Account updated.' : (res.error || 'Could not update account.')); }}>
            {tx('Save changes')}{' '}</button>
        }
      />

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Your profile')} subtitle={tx('How you appear to staff and guardians')}>
          <div className="sol-row sol-gap-2" style={{ marginBottom: 14 }}>
            <Avatar name={name} size="lg" />
            <div>
              <div className="sol-person-name">{name}</div>
              <div className="sol-person-sub">{tx('Owner ·')}{' '}{tx(school.name)}</div>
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
              <input className="sol-input" value="School owner & principal" readOnly />
            </Field>
            <Field label={tx('Signature')} className="full" hint={tx('Added to reports and communications.')}>
              <textarea className="sol-textarea" rows={2} defaultValue={`${school.ownerName} · ${school.name} · ${school.motto}`} />
            </Field>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Security')} subtitle={tx('Keep the school workspace safe')}>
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
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => (()=>{const {mailto}=require('../action-helpers'); const ok=mailto(typeof email!=='undefined'?email:'','Password reset request'); toast(ok?'Reset email draft opened.':'No email address available.');})()}>
                {tx('Change')}{' '}</button>
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Staff sessions')}</strong>
                <small>{teachers.filter((t) => t.status === 'active').length} {' '}{tx('teachers signed in this week.')}</small>
              </div>
              <button type="button" className="sol-btn sol-btn-ghost sol-btn-sm" onClick={() => toast(tx('Session management is handled by your auth provider.'))}>
                {tx('Sign out')}{' '}</button>
            </div>
          </Card>

          <Card title={tx('Notifications')} subtitle={tx('What lands in your inbox')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Daily digest')}</strong>
                <small>{tx('Attendance, fees and admissions in one email.')}</small>
              </div>
              <Switch checked={digest} onChange={setDigest} label={tx('Daily digest')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Overdue alerts')}</strong>
                <small>{tx('Fee accounts past due and attendance dips.')}</small>
              </div>
              <Switch checked onChange={() => toast(tx('Overdue alerts are on.'))} label={tx('Overdue alerts')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Admissions updates')}</strong>
                <small>{tx('New applications and offers for enrolment.')}</small>
              </div>
              <Switch checked onChange={() => toast(tx('Admissions alerts are on.'))} label={tx('Admissions alerts')} />
            </div>
          </Card>
        </div>
      </div>

      <Card
        title={tx('Staff directory')}
        subtitle={tx('{p1} teachers on the roster', { p1: teachers.length })}
        className="sol-mt-3"
        action={
          <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => setInviteOpen(true)}>
            <Icon name="plus" size={14} aria-hidden /> {' '}{tx('Invite')}{' '}</button>
        }
        flush
      >
        <TableWrap>
          <table className="sol-table">
            <thead>
              <tr>
                <Th>{tx('Teacher')}</Th>
                <Th>{tx('Subject')}</Th>
                <Th>{tx('Status')}</Th>
              </tr>
            </thead>
            <tbody>
              {teachers.slice(0, 6).map((t) => (
                <tr key={t.id}>
                  <Td>
                    <div className="sol-person">
                      <Avatar name={t.full_name} />
                      <span className="sol-person-name">{t.full_name}</span>
                    </div>
                  </Td>
                  <Td className="muted">{tx(t.subject)}</Td>
                  <Td>
                    <Badge tone={t.status === 'active' ? 'green' : 'amber'}>{t.status.replace(/_/g, ' ')}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>

      <Sheet
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={tx('Invite a teacher')}
        subtitle={tx('They will get an email to join the school workspace.')}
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
              placeholder={tx('e.g. Mrs. Ngozi Eze')}
            />
          </Field>
          <Field label={tx('Work email')} className="full">
            <input
              type="email"
              className="sol-input"
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              placeholder={tx('name@school.edu.ng')}
            />
          </Field>
          <Field label={tx('Subject')} className="full">
            <input
              className="sol-input"
              value={inviteForm.subject}
              onChange={(e) => setInviteForm({ ...inviteForm, subject: e.target.value })}
              placeholder={tx('e.g. Mathematics')}
            />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
