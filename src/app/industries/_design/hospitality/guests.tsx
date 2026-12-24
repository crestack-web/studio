'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  Field,
  Kpi,
  Menu,
  MenuItem,
  PageHeader,
  SearchInput,
  Sheet,
  Tabs,
  Td,
  Th,
  TableWrap,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { compactMoney, fmtDate, money } from '../format';
import { bookings, guests } from './mock';
import { useSolutionsLive } from '../live';
import type { Guest } from '../types';
import { downloadCsv } from '../action-helpers';

type TabId = 'all' | 'vip' | 'in_house' | 'repeat';

export function HospitalityGuests({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate, version } = useSolutionsLive();
  const [tab, setTab] = useState<TabId>('all');
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('all');
  const [selected, setSelected] = useState<Guest | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [chargeOpen, setChargeOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const guestList = useMemo(() => [...guests], [version]);
  const bookingList = useMemo(() => [...bookings], [version]);

  const inHouseNames = useMemo(
    () => new Set(bookingList.filter((b) => b.status === 'checked_in').map((b) => b.guest_name)),
    [bookingList],
  );

  const counts = useMemo(
    () => ({
      all: guestList.length,
      vip: guestList.filter((g) => g.vip).length,
      in_house: guestList.filter((g) => inHouseNames.has(g.full_name)).length,
      repeat: guestList.filter((g) => g.stays > 1).length,
    }),
    [guestList, inHouseNames],
  );

  const countries = useMemo(
    () => Array.from(new Set(guestList.map((g) => g.country).filter(Boolean))).sort(),
    [guestList],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return guestList.filter((g) => {
      if (tab === 'vip' && !g.vip) return false;
      if (tab === 'in_house' && !inHouseNames.has(g.full_name)) return false;
      if (tab === 'repeat' && g.stays <= 1) return false;
      if (country !== 'all' && g.country !== country) return false;
      if (!q) return true;
      return `${g.full_name} ${g.email} ${g.phone}`.toLowerCase().includes(q);
    });
  }, [tab, country, query, inHouseNames, guestList]);

  const guestBookings = selected
    ? bookingList.filter(
        (b) =>
          (selected.id && b.guest_id === selected.id) ||
          b.guest_name === selected.full_name ||
          (selected.email && b.guest_email === selected.email),
      )
    : [];

  const openStay = guestBookings.find((b) => ['checked_in', 'confirmed', 'pending'].includes(b.status));
  const topSpend = guestList.reduce((a, b) => Math.max(a, b.total_spend), 0);
  const avgStays = guestList.length
    ? (guestList.reduce((a, b) => a + b.stays, 0) / guestList.length).toFixed(1)
    : '0';

  async function markVip(g: Guest, next: boolean) {
    setBusy(true);
    const res = await mutate({
      action: 'guest_update',
      id: g.id,
      vip: next,
      fullName: g.full_name,
      phone: g.phone || undefined,
      email: g.email || undefined,
      notes: g.notes || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      toast(res.error || 'Could not update guest');
      return;
    }
    const newId = res.data?.guest?.id || g.id;
    toast(next ? `${g.full_name} marked VIP` : `${g.full_name} VIP removed`);
    setSelected((s) =>
      s && (s.id === g.id || s.full_name === g.full_name)
        ? { ...s, id: newId, vip: next }
        : s,
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="users" size={13} /> {' '}{tx('Guests')}</>}
        title={tx('Guest directory')}
        subtitle={tx('Every guest, their stays and spend — with live profiles from your property.')}
        actions={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => { const { downloadCsv } = require('../action-helpers'); downloadCsv('guests.csv', filtered); toast(filtered.length ? 'Guests exported as CSV.' : 'Nothing to export.'); }}>
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => setAddOpen(true)}>
              <Plus size={15} aria-hidden /> {' '}{tx('Add guest')}{' '}</button>
          </>
        }
        meta={
          <>
            <span className="sol-stat-line"><span className="sol-dot green" /> {counts.in_house} {' '}{tx('in house')}</span>
            <span className="sol-stat-line"><span className="sol-dot amber" /> {counts.vip} {' '}{tx('VIP')}</span>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Guests')} value={guestList.length} icon="users" foot={tx('on file')} accent />
        <Kpi label={tx('Avg stays')} value={avgStays} icon="calendar" foot={tx('per guest')} />
        <Kpi label={tx('Top spend')} value={compactMoney(topSpend)} icon="wallet" foot={tx('single guest')} />
        <Kpi label={tx('In house')} value={counts.in_house} icon="bed" foot={tx('checked in')} />
      </div>

      <Card
        title={tx('Directory')}
        subtitle={tx('Search by name, phone or email')}
        action={<SearchInput value={query} onChange={setQuery} placeholder={tx('Search guests…')} />}
      >
        <div className="sol-mt-3 sol-flex sol-gap-2 sol-wrap">
          <Tabs<TabId>
            value={tab}
            onChange={setTab}
            items={[
              { id: 'all', label: tx('All'), count: counts.all },
              { id: 'in_house', label: tx('In house'), count: counts.in_house },
              { id: 'vip', label: tx('VIP'), count: counts.vip },
              { id: 'repeat', label: tx('Repeat'), count: counts.repeat },
            ]}
          />
          {countries.length > 0 ? (
            <select className="sol-input" style={{ maxWidth: 160 }} value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="all">{tx('All countries')}</option>
              {countries.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title={guestList.length === 0 ? 'No guests yet' : 'No matches'}
            message={
              guestList.length === 0
                ? 'Add a guest profile, or create a booking — guests are created automatically from reservations.'
                : 'Try another search or filter.'
            }
            action={
              guestList.length === 0 ? (
                <button type="button" className="sol-btn sol-btn-primary" onClick={() => setAddOpen(true)}>{tx('Add guest')}</button>
              ) : (
                <button type="button" className="sol-btn sol-btn-subtle" onClick={() => { setTab('all'); setCountry('all'); setQuery(''); }}>{tx('Clear filters')}</button>
              )
            }
          />
        ) : (
          <TableWrap>
            <table className="sol-table">
              <thead>
                <tr>
                  <Th>{tx('Guest')}</Th>
                  <Th>{tx('Contact')}</Th>
                  <Th>{tx('Stays')}</Th>
                  <Th>{tx('Spend')}</Th>
                  <Th>{tx('Last stay')}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((g) => (
                  <tr key={g.id} data-clickable="true" onClick={() => setSelected(g)}>
                    <Td>
                      <div className="sol-row-main">
                        <Avatar name={g.full_name} />
                        <div>
                          <div className="sol-row-title">
                            {g.full_name}{' '}
                            {g.vip ? <Badge tone="amber" dot>{tx('VIP')}</Badge> : null}{' '}
                            {inHouseNames.has(g.full_name) ? <Badge tone="green" dot>{tx('In house')}</Badge> : null}
                          </div>
                          <div className="sol-row-sub">{g.country || '—'}</div>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <div className="sol-row-sub">{g.phone || '—'}</div>
                      <div className="sol-row-sub">{g.email || ''}</div>
                    </Td>
                    <Td>{g.stays}</Td>
                    <Td>{compactMoney(g.total_spend)}</Td>
                    <Td>{g.last_stay ? fmtDate(g.last_stay) : '—'}</Td>
                    <Td>
                      <div onClick={(e) => e.stopPropagation()}>
                        <Menu>
                          {(close) => (
                            <>
                              <MenuItem onClick={() => { close(); setSelected(g); }}>{tx('View guest')}</MenuItem>
                              <MenuItem onClick={() => { close(); setSelected(g); setChargeOpen(true); }}>{tx('Add charge')}</MenuItem>
                              <MenuItem onClick={() => { close(); setSelected(g); setPayOpen(true); }}>{tx('Record payment')}</MenuItem>
                              <MenuItem onClick={() => { close(); void markVip(g, !g.vip); }}>{g.vip ? tx('Remove VIP') : tx('Mark VIP')}</MenuItem>
                            </>
                          )}
                        </Menu>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Sheet
        open={!!selected && !chargeOpen && !payOpen}
        onClose={() => setSelected(null)}
        width={520}
        title={selected?.full_name || 'Guest'}
        subtitle={selected?.email || selected?.phone || 'Guest profile'}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setSelected(null)}>{tx('Close')}</button>
            <button type="button" className="sol-btn sol-btn-subtle" disabled={!openStay} onClick={() => setChargeOpen(true)}>{tx('Add charge')}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => setPayOpen(true)}>{tx('Record payment')}</button>
          </>
        }
      >
        {selected ? (
          <>
            <div className="sol-kpis sol-kpis-compact">
              <Kpi label={tx('Stays')} value={selected.stays} icon="calendar" />
              <Kpi label={tx('Spend')} value={compactMoney(selected.total_spend)} icon="wallet" />
              <Kpi label={tx('Balance')} value={compactMoney(guestBookings.reduce((s, b) => s + Number(b.balance_amount || 0), 0))} icon="receipt" />
            </div>
            <div className="sol-mt-3 sol-flex sol-gap-2 sol-wrap">
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" disabled={busy} onClick={() => void markVip(selected, !selected.vip)}>
                {selected.vip ? tx('Remove VIP') : tx('Mark as VIP')}
              </button>
              {!openStay ? (
                <span className="sol-row-sub">{tx('No open stay — charges need a booking.')}</span>
              ) : (
                <span className="sol-row-sub">{tx('Open stay:')}{' '}{openStay.room_number || tx('room')} {' '}{tx('· balance')}{' '}{money(openStay.balance_amount || 0)}</span>
              )}
            </div>
            <h4 className="sol-section-title sol-mt-4">{tx('Stay history')}</h4>
            {guestBookings.length === 0 ? (
              <p className="sol-row-sub">{tx('No bookings linked yet.')}</p>
            ) : (
              <ul className="sol-simple-list">
                {guestBookings.map((b) => (
                  <li key={b.id}>
                    <strong>{b.room_number || tx('Room')}</strong> · {tx(b.status)} · {fmtDate(b.check_in_date)} → {fmtDate(b.check_out_date)} · {money(b.amount)}
                    {b.balance_amount ? tx('· bal {p1}', { p1: money(b.balance_amount) }) : ''}
                  </li>
                ))}
              </ul>
            )}
            {selected.notes ? <p className="sol-row-sub sol-mt-3"><strong>{tx('Notes:')}</strong> {selected.notes}</p> : null}
          </>
        ) : null}
      </Sheet>

      <AddGuestSheet open={addOpen} onClose={() => setAddOpen(false)} />
      <MoneySheet kind="charge" open={chargeOpen && !!selected} guest={selected} bookingId={openStay?.id} roomNumber={openStay?.room_number || ''} balanceDue={Number(openStay?.balance_amount || 0)} stayTotal={Number(openStay?.amount || 0)} onClose={() => setChargeOpen(false)} />
      <MoneySheet kind="payment" open={payOpen && !!selected} guest={selected} bookingId={openStay?.id} roomNumber={openStay?.room_number || ''} balanceDue={Number(openStay?.balance_amount || 0)} stayTotal={Number(openStay?.amount || 0)} onClose={() => setPayOpen(false)} />
    </>
  );
}

function AddGuestSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', country: 'Nigeria', notes: '' });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function save() {
    const fullName = form.name.trim();
    if (!fullName) { toast(tx('Full name is required.')); return; }
    setSaving(true);
    const res = await mutate({
      action: 'guest_create',
      fullName,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      country: form.country.trim() || 'Nigeria',
      notes: form.notes.trim() || null,
    });
    setSaving(false);
    if (!res.ok) { toast(res.error || 'Could not save guest'); return; }
    toast(tx('{p1} added to directory', { p1: fullName }));
    setForm({ name: '', phone: '', email: '', country: 'Nigeria', notes: '' });
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width={460}
      title={tx('Add a guest')}
      subtitle={tx('Create a profile now — bookings can attach later')}
      footer={
        <>
          <button type="button" className="sol-btn sol-btn-ghost" onClick={onClose} disabled={saving}>{tx('Cancel')}</button>
          <button type="button" className="sol-btn sol-btn-primary" disabled={saving || !form.name.trim()} onClick={() => void save()}>
            {saving ? tx('Saving…') : tx('Add guest')}
          </button>
        </>
      }
    >
      <div className="sol-form-grid">
        <Field label={tx('Full name')} className="full">
          <input className="sol-input" value={form.name} onChange={set('name')} placeholder={tx('e.g. Ada Nwosu')} />
        </Field>
        <Field label={tx('Phone')}>
          <input className="sol-input" value={form.phone} onChange={set('phone')} placeholder="+234 …" />
        </Field>
        <Field label={tx('Email')}>
          <input className="sol-input" value={form.email} onChange={set('email')} placeholder={tx('guest@email.com')} />
        </Field>
        <Field label={tx('Country')} className="full">
          <input className="sol-input" value={form.country} onChange={set('country')} />
        </Field>
        <Field label={tx('Notes')} className="full" hint={tx('Allergies, preferences and anything the team should remember.')}>
          <textarea className="sol-textarea" value={form.notes} onChange={set('notes')} placeholder={tx('Optional')} />
        </Field>
      </div>
    </Sheet>
  );
}

function MoneySheet({
  kind, open, onClose, guest, bookingId, roomNumber, balanceDue = 0, stayTotal = 0,
}: {
  kind: 'charge' | 'payment';
  open: boolean;
  onClose: () => void;
  guest: Guest | null;
  bookingId?: string;
  roomNumber: string;
  balanceDue?: number;
  stayTotal?: number;
}) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [saving, setSaving] = useState(false);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState(kind === 'charge' ? 'Extra service' : 'Payment received');
  const [method, setMethod] = useState<'card' | 'transfer' | 'cash' | 'pos'>('transfer');

  // Prefill payment amount with outstanding balance when opening
  React.useEffect(() => {
    if (!open) return;
    if (kind === 'payment' && balanceDue > 0) {
      setAmount(String(balanceDue));
      setDescription(balanceDue > 0 ? 'Balance settlement' : 'Payment received');
    } else if (kind === 'payment') {
      setAmount('');
      setDescription('Payment received');
    } else {
      setAmount('');
      setDescription('Extra service');
    }
  }, [open, kind, balanceDue]);

  async function save() {
    const amt = Number(amount);
    if (!guest) return;
    if (!amt || amt <= 0) { toast(tx('Enter a valid amount.')); return; }
    if (kind === 'charge' && !bookingId) {
      toast(tx('This guest has no open stay to charge. Create a booking first.'));
      return;
    }
    if (kind === 'payment' && !bookingId) {
      toast(tx('No open stay found — open a booking to collect against a balance.'));
      return;
    }
    setSaving(true);
    if (kind === 'charge' && bookingId) {
      const res = await mutate({
        action: 'folio_add',
        bookingId,
        lineType: 'charge',
        description: description.trim() || 'Charge',
        amount: amt,
      });
      setSaving(false);
      if (!res.ok) { toast(res.error || 'Could not add charge'); return; }
      toast(tx('Charge of {p1} posted for {p2}', { p1: amt.toLocaleString(), p2: guest.full_name }));
    } else if (bookingId) {
      const res = await mutate({
        action: 'folio_add',
        bookingId,
        lineType: 'payment',
        description: description.trim() || `Payment (${method})`,
        amount: amt,
      });
      if (res.ok) {
        await mutate({
          action: 'record_create',
          module: 'payments',
          title: guest.full_name,
          amount: amt,
          status: 'settled',
          notes: description.trim() || null,
          meta: {
            guest_name: guest.full_name,
            guest_id: guest.id,
            room_number: roomNumber,
            method,
            booking_id: bookingId,
            reference: `PAY-${Date.now().toString(36).toUpperCase()}`,
            date: new Date().toISOString().slice(0, 10),
          },
        });
      }
      setSaving(false);
      if (!res.ok) { toast(res.error || 'Could not record payment'); return; }
      const remaining = Math.max(0, Number(balanceDue || 0) - amt);
      toast(
        remaining > 0
          ? `Collected ₦${amt.toLocaleString()} · ₦${remaining.toLocaleString()} still due`
          : `Collected ₦${amt.toLocaleString()} · balance settled`,
      );
    } else {
      const res = await mutate({
        action: 'record_create',
        module: 'payments',
        title: guest.full_name,
        amount: amt,
        status: 'settled',
        notes: description.trim() || null,
        meta: {
          guest_name: guest.full_name,
          guest_id: guest.id,
          room_number: roomNumber,
          method,
          reference: `PAY-${Date.now().toString(36).toUpperCase()}`,
          date: new Date().toISOString().slice(0, 10),
        },
      });
      setSaving(false);
      if (!res.ok) { toast(res.error || 'Could not record payment'); return; }
      toast(tx('Payment of ₦{p1} recorded for {p2}', { p1: amt.toLocaleString(), p2: guest.full_name }));
    }
    setAmount('');
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width={420}
      title={kind === 'charge' ? 'Add charge' : 'Record payment'}
      subtitle={guest ? guest.full_name : ''}
      footer={
        <>
          <button type="button" className="sol-btn sol-btn-ghost" onClick={onClose} disabled={saving}>{tx('Cancel')}</button>
          <button type="button" className="sol-btn sol-btn-primary" disabled={saving} onClick={() => void save()}>
            {saving ? tx('Saving…') : kind === 'charge' ? tx('Post charge') : tx('Save payment')}
          </button>
        </>
      }
    >
      <div className="sol-form-grid">
        {kind === 'payment' ? (
          <div className="full" style={{ padding: '12px 14px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#64748b' }}>
              <span>{tx('Stay total')}</span>
              <strong style={{ color: '#0f172a' }}>₦{(stayTotal || 0).toLocaleString()}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginTop: 6, fontWeight: 700, color: balanceDue > 0 ? '#b45309' : '#059669' }}>
              <span>{tx('Balance due')}</span>
              <span>₦{(balanceDue || 0).toLocaleString()}</span>
            </div>
            {balanceDue > 0 ? (
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                style={{ marginTop: 10, width: '100%' }}
                onClick={() => setAmount(String(balanceDue))}
              >
                {tx('Collect full balance (₦')}{balanceDue.toLocaleString()})
              </button>
            ) : (
              <p className="sol-row-sub" style={{ marginTop: 8, marginBottom: 0 }}>{tx('No outstanding balance on this stay.')}</p>
            )}
          </div>
        ) : null}
        <Field label={kind === 'payment' ? 'Amount to collect (NGN)' : 'Amount (NGN)'} className="full">
          <input className="sol-input" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 15000" />
        </Field>
        <Field label={tx('Description')} className="full">
          <input className="sol-input" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {kind === 'payment' ? (
          <Field label={tx('Method')} className="full">
            <select className="sol-input" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              <option value="transfer">{tx('Transfer')}</option>
              <option value="card">{tx('Card')}</option>
              <option value="cash">{tx('Cash')}</option>
              <option value="pos">{tx('POS')}</option>
            </select>
          </Field>
        ) : null}
        {!bookingId && kind === 'charge' ? (
          <p className="sol-row-sub full">{tx('No open booking for this guest — open a reservation first to post folio charges.')}</p>
        ) : null}
      </div>
    </Sheet>
  );
}
