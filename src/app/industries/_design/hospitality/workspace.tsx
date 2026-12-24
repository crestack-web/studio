'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import {
  Avatar,
  Badge,
  Banner,
  Card,
  Field,
  Kpi,
  PageHeader,
  Progress,
  StatusBadge,
  Switch,
  Td,
  Th,
  TableWrap,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { fmtDate, money } from '../format';
import { copyText } from '../action-helpers';
import {
  hotel,
  orgSettings,
  reviews,
  websiteInquiries,
  websiteSections,
  websiteStats,
} from './mock';
import { useSolutionsLive } from '../live';

export function HospitalityWebsite({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [sections, setSections] = useState(websiteSections);
  const [published, setPublished] = useState(websiteStats.published);

  const toggle = async (id: string, enabled: boolean) => {
    const section = sections.find((s) => s.id === id);
    setSections((list) => list.map((s) => (s.id === id ? { ...s, enabled } : s)));
    const res = await mutate({
      action: 'record_update',
      id,
      meta: { enabled, name: section?.name, description: section?.description },
    });
    if (!res.ok) {
      setSections((list) => list.map((s) => (s.id === id ? { ...s, enabled: !enabled } : s)));
      toast(res.error || 'Could not update section.');
      return;
    }
    toast(tx('{p1} {p2} on the website.', { p1: section?.name || 'Section', p2: enabled ? 'enabled' : 'hidden' }));
  };

  const setPublish = async (v: boolean) => {
    setPublished(v);
    const res = await mutate({
      action: 'settings_save',
      settings: { websitePublished: v, name: hotel.name },
    });
    if (!res.ok) {
      setPublished(!v);
      toast(res.error || 'Could not update website status.');
      return;
    }
    toast(v ? 'Website published.' : 'Website moved to draft.');
  };

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="globe" size={13} /> {' '}{tx('Website')}</>}
        title={tx('Your booking website')}
        subtitle={tx('A direct-booking site that stays in sync with rooms, rates and availability.')}
        actions={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={async () => { const ok = await copyText(`https://${hotel.website}`); toast(ok ? 'Website link copied.' : 'Could not copy link.'); }}>
              <Copy size={15} aria-hidden /> {' '}{tx('Copy link')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => (()=>{if(typeof window!=='undefined'&&hotel?.website)window.open(`https://${hotel.website}`,'_blank','noopener,noreferrer'); else toast(tx('No website configured.'));})()}>
              <ExternalLink size={15} aria-hidden /> {' '}{tx('Visit site')}{' '}</button>
          </>
        }
        meta={
          <>
            <span className="sol-stat-line">
              <span className={`sol-dot ${published ? 'green' : 'amber'}`} /> {published ? tx('Published') : tx('Draft')}
            </span>
            <span className="sol-stat-line">{hotel.website || tx('No public URL yet')}</span>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Visits · 30 days')} value={websiteStats.visits30d.toLocaleString()} icon="globe" foot={tx('tracked visits')} accent />
        <Kpi label={tx('Direct bookings')} value={websiteStats.directBookings30d} icon="calendar" foot={tx('from live bookings')} />
        <Kpi label={tx('Inquiries')} value={websiteStats.inquiries30d || websiteInquiries.length} icon="mail" foot={tx('contact form')} />
        <Kpi label={tx('Conversion')} value={`${websiteStats.conversion}%`} icon="trend" foot={tx('visit to booking')} />
      </div>

      <div className="sol-split">
        <Card title={tx('Live preview')} subtitle={tx('What guests see when they land on your site')}>
          <div className="sol-site-preview">
            <div className="sol-site-frame">
              <span className="sol-site-dots"><span /><span /><span /></span>
              <span className="sol-site-url">{hotel.website || tx('your-hotel.busmo.site')}</span>
              <Badge tone={published ? 'green' : 'amber'}>{published ? tx('Live') : tx('Draft')}</Badge>
            </div>
            <div className="sol-site-hero">
              <small>{hotel.location || tx('Nigeria')}</small>
              <strong>{hotel.name || tx('Your hotel')}</strong>
              <p>{tx('Rooms, rates and availability stay in sync with this workspace.')}</p>
              <span className="sol-site-cta">{tx('Check availability →')}</span>
            </div>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Publishing')} subtitle={tx('Control what is live')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text">
                <strong>{tx('Website status')}</strong>
                <small>{published ? tx('Your site is live and taking bookings.') : tx('Your site is hidden from guests.')}</small>
              </div>
              <Switch checked={published} onChange={(v) => { void setPublish(v); }} label={tx('Website status')} />
            </div>
          </Card>
        </div>
      </div>

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Page sections')} subtitle={tx('Choose what appears on your site')} flush>
          <div style={{ padding: '0 18px' }}>
            {sections.length ? sections.map((s) => (
              <div key={s.id} className="sol-settings-row">
                <div className="sol-settings-row-text">
                  <strong>{tx(s.name)}</strong>
                  <small>{tx(s.description)}</small>
                </div>
                <Switch checked={s.enabled} onChange={(v) => { void toggle(s.id, v); }} label={s.name} />
              </div>
            )) : (
              <p className="sol-small sol-muted" style={{ padding: '16px 0' }}>{tx('No website sections yet. They appear after the website module is seeded for this property.')}</p>
            )}
          </div>
        </Card>

        <Card title={tx('Guest reviews')} subtitle={tx('Recent stays')} flush>
          <div style={{ padding: '4px 18px' }}>
            {reviews.length ? reviews.map((r: any) => (
              <div key={r.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--sol-border)' }}>
                <div className="sol-between" style={{ marginBottom: 4 }}>
                  <div className="sol-person">
                    <Avatar name={r.guest} size="sm" />
                    <div className="sol-person-text">
                      <span className="sol-person-name">{r.guest}</span>
                      <span className="sol-person-sub">{fmtDate(r.date)}</span>
                    </div>
                  </div>
                  <span className="sol-small" style={{ color: 'var(--sol-amber)' }}>{'★'.repeat(Math.max(0, Number(r.rating) || 0))}</span>
                </div>
                <p className="sol-small sol-muted" style={{ margin: 0, lineHeight: 1.5 }}>{tx(r.text)}</p>
              </div>
            )) : (
              <p className="sol-small sol-muted" style={{ padding: '16px 0' }}>{tx('No reviews yet.')}</p>
            )}
          </div>
        </Card>
      </div>

      <Card title={tx('Website inquiries')} subtitle={tx('Messages from the contact form')} flush>
        {websiteInquiries.length ? (
          <TableWrap>
            <table className="sol-table">
              <thead>
                <tr>
                  <Th>{tx('Guest')}</Th>
                  <Th>{tx('Dates')}</Th>
                  <Th align="right">{tx('Guests')}</Th>
                  <Th>{tx('Status')}</Th>
                  <Th>{tx('Received')}</Th>
                </tr>
              </thead>
              <tbody>
                {websiteInquiries.map((q) => (
                  <tr key={q.id}>
                    <Td>
                      <div className="sol-person-name">{tx(q.name)}</div>
                      <div className="sol-person-sub">{q.email}</div>
                    </Td>
                    <Td>{q.dates}</Td>
                    <Td align="right" className="num">{q.guests}</Td>
                    <Td><StatusBadge status={q.status} /></Td>
                    <Td className="muted">{q.received_at}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <p className="sol-small sol-muted" style={{ padding: '16px 18px' }}>{tx('No inquiries yet.')}</p>
        )}
      </Card>
    </>
  );
}

export function HospitalityHotelSettings({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: hotel.name,
    legal: hotel.legalName,
    phone: hotel.phone,
    email: hotel.email,
    address: hotel.address,
    checkIn: hotel.checkIn,
    checkOut: hotel.checkOut,
    tax: String(hotel.taxRate),
  });
  const [settings, setSettings] = useState({
    autoConfirm: orgSettings.autoConfirm ?? true,
    overbooking: orgSettings.overbooking ?? false,
    deposit: orgSettings.deposit ?? true,
    nightAudit: orgSettings.nightAudit ?? true,
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async () => {
    setSaving(true);
    const res = await mutate({
      action: 'settings_save',
      settings: { ...form, ...settings, currency: hotel.currency },
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not save hotel settings.');
      return;
    }
    toast(tx('Hotel settings saved.'));
  };

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="settings" size={13} /> {' '}{tx('Workspace')}</>}
        title={tx('Hotel settings')}
        subtitle={tx('Property details, policies and the defaults that power reservations, folios and the website.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={save} disabled={saving}>
            {saving ? tx('Saving…') : tx('Save changes')}
          </button>
        }
      />

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Property details')} subtitle={tx('Shown on confirmations and your website')}>
          <div className="sol-form-section">
            <div className="sol-form-grid">
              <Field label={tx('Hotel name')} className="full"><input className="sol-input" value={form.name} onChange={set('name')} /></Field>
              <Field label={tx('Legal name')} className="full"><input className="sol-input" value={form.legal} onChange={set('legal')} /></Field>
              <Field label={tx('Phone')}><input className="sol-input" value={form.phone} onChange={set('phone')} /></Field>
              <Field label={tx('Email')}><input className="sol-input" value={form.email} onChange={set('email')} /></Field>
              <Field label={tx('Address')} className="full"><textarea className="sol-textarea" value={form.address} onChange={set('address')} /></Field>
            </div>
          </div>
        </Card>

        <div className="sol-aside-stack">
          <Card title={tx('Check-in & tax')} subtitle={tx('Applied to every reservation')}>
            <div className="sol-form-grid">
              <Field label={tx('Check-in time')}><input className="sol-input" value={form.checkIn} onChange={set('checkIn')} placeholder="14:00" /></Field>
              <Field label={tx('Check-out time')}><input className="sol-input" value={form.checkOut} onChange={set('checkOut')} placeholder="11:00" /></Field>
              <Field label={tx('VAT / tax rate')} className="full" hint={tx('Percent applied to folio charges.')}>
                <input className="sol-input" value={form.tax} onChange={set('tax')} inputMode="decimal" />
              </Field>
            </div>
          </Card>

          <Card title={tx('Automation')} subtitle={tx('Defaults for the front desk')}>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text"><strong>{tx('Auto-confirm online bookings')}</strong><small>{tx('Website reservations are confirmed instantly.')}</small></div>
              <Switch checked={settings.autoConfirm} onChange={(v) => setSettings((s) => ({ ...s, autoConfirm: v }))} label={tx('Auto confirm')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text"><strong>{tx('Allow overbooking')}</strong><small>{tx('Not recommended — rooms can be sold twice.')}</small></div>
              <Switch checked={settings.overbooking} onChange={(v) => setSettings((s) => ({ ...s, overbooking: v }))} label={tx('Overbooking')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text"><strong>{tx('Collect deposit at booking')}</strong><small>{tx('Take one night upfront on direct bookings.')}</small></div>
              <Switch checked={settings.deposit} onChange={(v) => setSettings((s) => ({ ...s, deposit: v }))} label={tx('Deposit')} />
            </div>
            <div className="sol-settings-row">
              <div className="sol-settings-row-text"><strong>{tx('Run night audit automatically')}</strong><small>{tx('Reconcile folios and payments at midnight.')}</small></div>
              <Switch checked={settings.nightAudit} onChange={(v) => setSettings((s) => ({ ...s, nightAudit: v }))} label={tx('Night audit')} />
            </div>
          </Card>
        </div>
      </div>

      <Banner tone="amber" icon="help" title={tx('Danger zone')} action={
        <button type="button" className="sol-btn sol-btn-danger sol-btn-sm" onClick={() => { if(window.confirm(tx('Close this property? This should only be done by the owner.'))) toast(tx('Contact support to close the property workspace.')); }}>
          {tx('Close property')}{' '}</button>
      }>
        {tx('Closing the property hides it from guests and stops new bookings. Existing reservations are kept.')}{' '}</Banner>
    </>
  );
}

export function HospitalityAccount({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const [name, setName] = useState(hotel.ownerName || '');
  const [email, setEmail] = useState(hotel.ownerEmail || '');

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="user" size={13} /> {' '}{tx('Workspace')}</>}
        title={tx('Account')}
        subtitle={tx('Your profile, security and notification preferences.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => toast(tx('Account preferences are managed from your Busmo profile.'))}>
            {tx('Save changes')}{' '}</button>
        }
      />
      <Card title={tx('Your profile')} subtitle={tx('How you appear to the team')}>
        <div className="sol-row sol-gap-2" style={{ marginBottom: 14 }}>
          <Avatar name={name || 'Owner'} size="lg" />
          <div>
            <div className="sol-person-name">{name || tx('Owner')}</div>
            <div className="sol-person-sub">{tx('Owner ·')}{' '}{hotel.name || tx('Your hotel')}</div>
          </div>
        </div>
        <div className="sol-form-grid">
          <Field label={tx('Full name')} className="full"><input className="sol-input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={tx('Email')} className="full"><input className="sol-input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        </div>
      </Card>
    </>
  );
}

export function SuitePreviewPlaceholder({ suiteName, suiteId }: { suiteName: string; suiteId?: string }) {
  const { t: tx } = usePublicLang();
  return (
    <Card title={tx('{p1} module', { p1: suiteName })} subtitle={tx('This section is available in the live suite workspace.')}>
      <p className="sol-small sol-muted">{tx('Open the corresponding nav item once data is connected for')}{' '}{suiteId || suiteName}.</p>
    </Card>
  );
}
