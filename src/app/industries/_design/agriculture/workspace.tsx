'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useState } from 'react';
import Link from 'next/link';
import { Avatar, Banner, Card, Field, PageHeader, Switch, useToast } from '../primitives';
import { Icon } from '../icons';
import { farm, orgSettings, team } from './mock';
import { useSolutionsLive } from '../live';

/* ── Farm settings ─────────────────────────────────────────────────── */

export function AgricultureFarmSettings() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: String(orgSettings.name ?? farm.name),
    legal: String(orgSettings.legal ?? farm.legalName),
    location: String(orgSettings.location ?? farm.location),
    address: String(orgSettings.address ?? farm.address),
    phone: String(orgSettings.phone ?? farm.phone),
    email: String(orgSettings.email ?? farm.email),
    website: String(orgSettings.website ?? farm.website),
    currency: String(orgSettings.currency ?? farm.currency),
    season: String(orgSettings.season ?? farm.season),
    ownerName: String(orgSettings.ownerName ?? farm.ownerName),
    ownerEmail: String(orgSettings.ownerEmail ?? farm.ownerEmail),
  });
  const [settings, setSettings] = useState({
    lowStockAlerts: orgSettings.lowStockAlerts ?? true,
    harvestReminders: orgSettings.harvestReminders ?? true,
    exportDocumentReminders: orgSettings.exportDocumentReminders ?? true,
    autoPackagingLabels: orgSettings.autoPackagingLabels ?? false,
  });

  const save = async () => {
    setSaving(true);
    const res = await mutate({ action: 'settings_save', settings: { ...form, ...settings } });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not save farm settings.');
      return;
    }
    toast(tx('Farm settings saved.'));
  };

  const set =
    (key: keyof typeof form) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((previous) => ({ ...previous, [key]: event.target.value }));

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="settings" size={13} /> {' '}{tx('Workspace')}{' '}</>
        }
        title={tx('Farm settings')}
        subtitle={tx('Farm profile, season details and the alerts that keep the operation running.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => void save()} disabled={saving}>
            {saving ? tx('Saving…') : tx('Save changes')}
          </button>
        }
      />

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Farm profile')} subtitle={tx('Shown on reports, delivery notes and export documents')}>
          <div className="sol-form-grid">
            <Field label={tx('Farm name')} className="full">
              <input className="sol-input" value={form.name} onChange={set('name')} />
            </Field>
            <Field label={tx('Legal name')} className="full">
              <input className="sol-input" value={form.legal} onChange={set('legal')} />
            </Field>
            <Field label={tx('Location')}>
              <input className="sol-input" value={form.location} onChange={set('location')} />
            </Field>
            <Field label={tx('Season')}>
              <input className="sol-input" value={form.season} onChange={set('season')} />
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
            <Field label={tx('Website')}>
              <input className="sol-input" value={form.website} onChange={set('website')} />
            </Field>
            <Field label={tx('Currency')}>
              <input className="sol-input" value={form.currency} onChange={set('currency')} />
            </Field>
            <Field label={tx('Owner name')}>
              <input className="sol-input" value={form.ownerName} onChange={set('ownerName')} />
            </Field>
            <Field label={tx('Owner email')}>
              <input className="sol-input" value={form.ownerEmail} onChange={set('ownerEmail')} />
            </Field>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Operation at a glance')} subtitle={tx('Current network snapshot')}>
            <div className="sol-stack-2">
              <div className="sol-list-row" style={{ border: 'none', padding: 0 }}>
                <div className="sol-list-main">
                  <div className="sol-list-title" style={{ fontSize: 13 }}>{tx('Total farmland')}</div>
                </div>
                <div className="sol-list-side">
                  <strong className="sol-num">{farm.totalHectares} {' '}{tx('ha')}</strong>
                </div>
              </div>
              <div className="sol-list-row" style={{ border: 'none', padding: 0 }}>
                <div className="sol-list-main">
                  <div className="sol-list-title" style={{ fontSize: 13 }}>{tx('Main enterprises')}</div>
                </div>
                <div className="sol-list-side">
                  <small className="sol-muted">{farm.primaryEnterprises}</small>
                </div>
              </div>
              <div className="sol-list-row" style={{ border: 'none', padding: 0 }}>
                <div className="sol-list-main">
                  <div className="sol-list-title" style={{ fontSize: 13 }}>{tx('Certification')}</div>
                </div>
                <div className="sol-list-side">
                  <small className="sol-muted">{farm.certification}</small>
                </div>
              </div>
            </div>
            <div className="sol-divider sol-mt-3" />
            <div className="sol-small sol-muted">
              {tx('Based in')}{' '}{tx(farm.location)} · {farm.region}{tx('. Season runs under the')}{' '}{farm.season} {' '}{tx('plan.')}{' '}</div>
          </Card>

          <Card title={tx('Alerts & automation')} subtitle={tx('What the workspace reminds you about')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Low stock alerts')}</strong>
                <small>{tx('Flag inputs and inventory at or below reorder level.')}</small>
              </div>
              <Switch
                checked={settings.lowStockAlerts}
                onChange={(value) => setSettings((previous) => ({ ...previous, lowStockAlerts: value }))}
                label={tx('Low stock alerts')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Harvest reminders')}</strong>
                <small>{tx('Nudge field teams when a batch is ready for lifting.')}</small>
              </div>
              <Switch
                checked={settings.harvestReminders}
                onChange={(value) => setSettings((previous) => ({ ...previous, harvestReminders: value }))}
                label={tx('Harvest reminders')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Export document reminders')}</strong>
                <small>{tx('Chase phytosanitary and NAFDAC papers before ship dates.')}</small>
              </div>
              <Switch
                checked={settings.exportDocumentReminders}
                onChange={(value) =>
                  setSettings((previous) => ({ ...previous, exportDocumentReminders: value }))
                }
                label={tx('Export document reminders')}
              />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Auto packaging labels')}</strong>
                <small>{tx('Generate bag and pack labels when a batch is graded.')}</small>
              </div>
              <Switch
                checked={settings.autoPackagingLabels}
                onChange={(value) => setSettings((previous) => ({ ...previous, autoPackagingLabels: value }))}
                label={tx('Auto packaging labels')}
              />
            </div>
          </Card>
        </div>
      </div>

      <Banner tone="amber" icon="help" title={tx('Season planning')}>
        {tx('Settings are shared with every member of the workspace. Changes to currency or season labels also update the dashboards and reports generated for')}{' '}{farm.season}.
      </Banner>
    </>
  );
}

/* ── Account ───────────────────────────────────────────────────────── */

export function AgricultureAccount({ hrefFor }: { hrefFor?: (sectionId: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const href = hrefFor ?? ((section: string) => `#${section}`);
  const [name, setName] = useState(farm.ownerName);
  const [email, setEmail] = useState(farm.ownerEmail);
  const [twoFactor, setTwoFactor] = useState(true);
  const [digest, setDigest] = useState(true);
  const [saving, setSaving] = useState(false);
  const activeStaff = team.filter((member) => member.status === 'active').length;

  const save = async () => {
    setSaving(true);
    const res = await mutate({ action: 'settings_save', ownerName: name.trim(), ownerEmail: email.trim(), dailyDigest: digest, twoFactor });
    setSaving(false);
    if (!res.ok) { toast(res.error || 'Could not save account settings.'); return; }
    toast(tx('Account updated.'));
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
          <button type="button" className="sol-btn sol-btn-primary" onClick={save} disabled={saving}>
            {saving ? tx('Saving…') : tx('Save changes')}
          </button>
        }
      />

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Your profile')} subtitle={tx('How you appear to the farm team')}>
          <div className="sol-row sol-gap-2" style={{ marginBottom: 14 }}>
            <Avatar name={name} size="lg" />
            <div>
              <div className="sol-person-name">{name}</div>
              <div className="sol-person-sub">{tx('Owner ·')}{' '}{tx(farm.name)}</div>
            </div>
          </div>
          <div className="sol-form-grid">
            <Field label={tx('Full name')} className="full">
              <input className="sol-input" value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Field label={tx('Email')} className="full">
              <input className="sol-input" value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field label={tx('Role')} className="full">
              <input className="sol-input" value="Farm owner & managing director" readOnly />
            </Field>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Security')} subtitle={tx('Keep the farm workspace safe')}>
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
                onClick={() => { const { mailto } = require('../action-helpers'); mailto(email, 'Password reset request'); toast(tx('Reset email draft opened.')); }}
              >
                {tx('Change')}{' '}</button>
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Staff sessions')}</strong>
                <small>{activeStaff} {' '}{tx('team members signed in this week.')}</small>
              </div>
              <span className="sol-muted sol-small">{tx('Managed by your auth provider')}</span>
            </div>
          </Card>

          <Card title={tx('Notifications')} subtitle={tx('What lands in your inbox')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Daily farm digest')}</strong>
                <small>{tx('Harvest, activities and stock in one email.')}</small>
              </div>
              <Switch checked={digest} onChange={setDigest} label={tx('Daily farm digest')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Harvest alerts')}</strong>
                <small>{tx('Batch readiness and grading updates.')}</small>
              </div>
              <Switch checked onChange={() => toast(tx('Harvest alerts are on.'))} label={tx('Harvest alerts')} />
            </div>
          </Card>
        </div>
      </div>

      <Card title={tx('Workspace links')} subtitle={tx('Where to go next')} className="sol-mt-3">
        <div className="sol-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <Link href={href('settings')} className="sol-btn sol-btn-subtle">
            <Icon name="settings" size={15} /> {' '}{tx('Farm settings')}{' '}</Link>
          <Link href={href('reports')} className="sol-btn sol-btn-subtle">
            <Icon name="chart" size={15} /> {' '}{tx('Reports')}{' '}</Link>
          <span className="sol-muted sol-small">{tx('Use the main account menu to sign out.')}</span>
        </div>
      </Card>
    </>
  );
}
