'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Download, Filter, Plus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Card,
  Chips,
  EmptyState,
  Field,
  Menu,
  MenuItem,
  PageHeader,
  SearchInput,
  Sheet,
  StatusBadge,
  Tabs,
  Td,
  Th,
  TableWrap,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { addDays, fmtDate, money, nightsBetween, todayISO } from '../format';
import { bookings, folioLines, hotel, roomTypeStats, rooms } from './mock';
import { useSolutionsLive } from '../live';
import { copyText, downloadCsv, mailto } from '../action-helpers';
import type { Booking } from '../types';

type TabId = 'all' | 'arriving' | 'in_house' | 'departing' | 'cancelled';
type ViewId = 'list' | 'calendar';

const SOURCE_LABEL: Record<string, string> = {
  website: 'Website',
  ota: 'OTA',
  corporate: 'Corporate',
  front_desk: 'Front desk',
  phone: 'Phone',
  walk_in: 'Walk-in',
};

const SOURCE_TONE: Record<string, 'green' | 'blue' | 'violet' | 'amber' | 'gray'> = {
  website: 'green',
  ota: 'violet',
  corporate: 'blue',
  front_desk: 'gray',
  phone: 'amber',
  walk_in: 'gray',
};

export function HospitalityReservations({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const today = todayISO();
  const [tab, setTab] = useState<TabId>('all');
  const [view, setView] = useState<ViewId>('list');
  const [query, setQuery] = useState('');
  const [roomType, setRoomType] = useState('all');
  const [selected, setSelected] = useState<Booking | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const counts = useMemo(
    () => ({
      all: bookings.length,
      arriving: bookings.filter((b) => b.check_in_date === today && ['confirmed', 'pending'].includes(b.status)).length,
      in_house: bookings.filter((b) => b.status === 'checked_in').length,
      departing: bookings.filter((b) => b.check_out_date === today && b.status === 'checked_in').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
    }),
    [today]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookings.filter((b) => {
      if (tab === 'arriving' && !(b.check_in_date === today && ['confirmed', 'pending'].includes(b.status))) return false;
      if (tab === 'in_house' && b.status !== 'checked_in') return false;
      if (tab === 'departing' && !(b.check_out_date === today && b.status === 'checked_in')) return false;
      if (tab === 'cancelled' && b.status !== 'cancelled') return false;
      if (roomType !== 'all' && b.category !== roomType) return false;
      if (!q) return true;
      return `${b.guest_name} ${b.room_number} ${b.guest_email} ${b.category}`.toLowerCase().includes(q);
    });
  }, [tab, query, roomType, today]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const calRooms = rooms.slice(0, 12);

  const updateBooking = async (booking: Booking, status: string, message: string) => {
    const res = await mutate({
      action: 'booking_update',
      id: booking.id,
      status,
      roomId: rooms.find((r) => r.room_number === booking.room_number)?.id,
    });
    if (!res.ok) {
      toast(res.error || 'Could not update the reservation.');
      return;
    }
    toast(message);
    setSelected(null);
  };

  const mailtoGuest = (email: string, confirmation: string) => {
    const ok = mailto(email, `Your reservation ${confirmation}`);
    toast(ok ? 'Email draft opened.' : 'No guest email available.');
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="calendar" size={13} /> {' '}{tx('Reservations')}{' '}</>
        }
        title={tx('Reservations')}
        subtitle={tx('Every booking, arrival and departure in one place. Changes sync to the front desk and housekeeping instantly.')}
        actions={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => { downloadCsv('reservations.csv', filtered.map((r) => ({ confirmation: r.id, guest: r.guest_name, room: r.room_number, check_in: r.check_in_date, check_out: r.check_out_date, status: r.status, amount: r.amount }))); toast(tx('Reservation list exported as CSV.')); }}>
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => setNewOpen(true)}>
              <Plus size={15} aria-hidden /> {' '}{tx('New reservation')}{' '}</button>
          </>
        }
        meta={
          <>
            <span className="sol-stat-line">
              <span className="sol-dot blue" /> {counts.in_house} {' '}{tx('in-house')}{' '}</span>
            <span className="sol-stat-line">
              <span className="sol-dot green" /> {counts.arriving} {' '}{tx('arriving')}{' '}</span>
            <span className="sol-stat-line">
              <span className="sol-dot amber" /> {counts.departing} {' '}{tx('departing')}{' '}</span>
          </>
        }
      />

      <Card>
        <div className="sol-toolbar">
          <Tabs<TabId>
            value={tab}
            onChange={setTab}
            ariaLabel="Filter reservations"
            items={[
              { id: 'all', label: tx('All'), count: counts.all },
              { id: 'arriving', label: tx('Arriving'), count: counts.arriving },
              { id: 'in_house', label: tx('In-house'), count: counts.in_house },
              { id: 'departing', label: tx('Departing'), count: counts.departing },
              { id: 'cancelled', label: tx('Cancelled'), count: counts.cancelled },
            ]}
          />
          <div className="sol-toolbar-spacer" />
          <SearchInput value={query} onChange={setQuery} placeholder={tx('Search guest, room or email…')} />
          <div className="sol-tabs">
            <button type="button" className="sol-tab" aria-selected={view === 'list'} onClick={() => setView('list')}>
              {tx('List')}{' '}</button>
            <button type="button" className="sol-tab" aria-selected={view === 'calendar'} onClick={() => setView('calendar')}>
              {tx('7-day view')}{' '}</button>
          </div>
        </div>

        <div className="sol-mt-3">
          <Chips
            value={roomType}
            onChange={setRoomType}
            items={[
              { id: 'all', label: tx('All room types') },
              ...roomTypeStats.map((t) => ({ id: t.category, label: t.category })),
            ]}
          />
        </div>

        {view === 'list' ? (
          <div className="sol-mt-3">
            {filtered.length ? (
              <div className="sol-card" style={{ boxShadow: 'none' }}>
                <TableWrap>
                  <table className="sol-table">
                    <thead>
                      <tr>
                        <Th>{tx('Guest')}</Th>
                        <Th>{tx('Room')}</Th>
                        <Th>{tx('Stay')}</Th>
                        <Th>{tx('Status')}</Th>
                        <Th align="right">{tx('Balance')}</Th>
                        <Th>{tx('Source')}</Th>
                        <Th align="right" width={44} />
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((b) => (
                        <tr key={b.id} data-clickable="true" onClick={() => setSelected(b)}>
                          <Td>
                            <div className="sol-person">
                              <Avatar name={b.guest_name} />
                              <div className="sol-person-text">
                                <div className="sol-person-name">{b.guest_name}</div>
                                <div className="sol-person-sub">{b.guest_phone}</div>
                              </div>
                            </div>
                          </Td>
                          <Td>
                            <div className="sol-person-name">{tx('Room')}{' '}{b.room_number}</div>
                            <div className="sol-person-sub">{tx(b.category)}</div>
                          </Td>
                          <Td>
                            <div className="sol-person-name">
                              {fmtDate(b.check_in_date)} → {fmtDate(b.check_out_date)}
                            </div>
                            <div className="sol-person-sub">
                              {b.nights} {' '}{tx('night')}{b.nights > 1 ? tx('s') : ''} · {b.adults + b.children} {' '}{tx('guest')}{' '}{b.adults + b.children > 1 ? tx('s') : ''}
                            </div>
                          </Td>
                          <Td>
                            <StatusBadge status={b.status} />
                          </Td>
                          <Td align="right">
                            <span className={b.balance_amount > 0 ? 'strong' : 'muted'}>
                              {b.balance_amount > 0 ? money(b.balance_amount) : money(b.amount)}
                            </span>
                          </Td>
                          <Td>
                            <Badge tone={SOURCE_TONE[b.source] || 'gray'}>{SOURCE_LABEL[b.source]}</Badge>
                          </Td>
                          <Td align="right">
                            <div onClick={(e) => e.stopPropagation()}>
                              <Menu label={tx('Reservation actions')}>
                                {(close) => (
                                  <>
                                    <MenuItem
                                      onClick={() => {
                                        close();
                                        setSelected(b);
                                      }}
                                    >
                                      {tx('View reservation')}{' '}</MenuItem>
                                    <MenuItem
                                      onClick={() => {
                                        close();
                                        void updateBooking(
                                          b,
                                          'checked_in',
                                          `Check-in started for ${b.guest_name}.`,
                                        );
                                      }}
                                    >
                                      {tx('Check in guest')}{' '}</MenuItem>
                                    <MenuItem onClick={() => close()}>{tx('Copy confirmation')}</MenuItem>
                                    <div className="sol-menu-sep" />
                                    <MenuItem
                                      destructive
                                      onClick={() => {
                                        close();
                                        void updateBooking(
                                          b,
                                          'cancelled',
                                          `Reservation for ${b.guest_name} cancelled.`,
                                        );
                                      }}
                                    >
                                      {tx('Cancel reservation')}{' '}</MenuItem>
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
              </div>
            ) : (
              <EmptyState
                icon="calendar"
                title={tx('No reservations match')}
                message={tx('Try a different tab, room type or search term.')}
                action={
                  <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => { setTab('all'); setRoomType('all'); setQuery(''); }}>
                    {tx('Reset filters')}{' '}</button>
                }
              />
            )}
          </div>
        ) : (
          <div className="sol-mt-3">
            <div className="sol-cal-wrap sol-card" style={{ boxShadow: 'none' }}>
              <div className="sol-cal">
                <div className="sol-cal-head">
                  <div>{tx('Room')}</div>
                  {days.map((d) => (
                    <div key={d} className={d === today ? 'today' : ''}>
                      {fmtDate(d, { weekday: true })}
                    </div>
                  ))}
                </div>
                {calRooms.map((room) => {
                  const roomBookings = bookings.filter(
                    (b) => b.room_number === room.room_number && b.status !== 'cancelled'
                  );
                  return (
                    <div key={room.id} className="sol-cal-row">
                      <div className="sol-cal-room">
                        <strong>{room.room_number}</strong>
                        <small>{tx(room.category)}</small>
                      </div>
                      <div className="sol-cal-cells">
                        {days.map((day) => {
                          const booking = roomBookings.find(
                            (b) => b.check_in_date <= day && b.check_out_date > day
                          );
                          if (!booking) return <div key={day} className={`sol-cal-cell ${day === today ? 'today' : ''}`} />;
                          const isStart = booking.check_in_date === day;
                          return (
                            <div key={day} className={`sol-cal-cell ${day === today ? 'today' : ''}`}>
                              <div
                                className={`sol-cal-bar status-${booking.status}`}
                                title={`${booking.guest_name} · ${fmtDate(booking.check_in_date)} → ${fmtDate(booking.check_out_date)}`}
                                onClick={() => setSelected(booking)}
                                style={{
                                  borderTopLeftRadius: isStart ? 6 : 0,
                                  borderBottomLeftRadius: isStart ? 6 : 0,
                                }}
                              >
                                {isStart ? (
                                  <>
                                    {booking.guest_name.split(' ')[0]}
                                    <small>
                                      {booking.nights}n · {booking.adults + booking.children} {' '}{tx('guest')}{' '}</small>
                                  </>
                                ) : (
                                  <span aria-hidden>·</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="sol-legend sol-mt-3">
              <span className="sol-legend-item"><span className="sol-dot green" /> {' '}{tx('Checked in')}</span>
              <span className="sol-legend-item"><span className="sol-dot blue" /> {' '}{tx('Confirmed')}</span>
              <span className="sol-legend-item"><span className="sol-dot amber" /> {' '}{tx('Pending')}</span>
              <span className="sol-small sol-dim">{tx('Showing first 12 rooms · scroll for the rest')}</span>
            </div>
          </div>
        )}
      </Card>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? selected.guest_name : ''}
        subtitle={selected ? `${selected.category} · Room ${selected.room_number}` : ''}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() =>
                selected &&
                updateBooking(selected, 'checked_in', `Check-in started for ${selected.guest_name}.`)
              }
            >
              <Icon name="login" size={15} /> {' '}{tx('Check in guest')}{' '}</button>
          </>
        }
      >
        {selected ? (
          <>
            <div className="sol-row sol-between">
              <div className="sol-person">
                <Avatar name={selected.guest_name} size="lg" />
                <div className="sol-person-text">
                  <div className="sol-person-name">{selected.guest_name}</div>
                  <div className="sol-person-sub">
                    {selected.guest_phone} · {selected.guest_email}
                  </div>
                </div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="sol-grid sol-grid-2">
              <div className="sol-kv">
                <div className="sol-kv-row"><span>{tx('Check-in')}</span><strong>{fmtDate(selected.check_in_date, { weekday: true })} · {hotel.checkIn}</strong></div>
                <div className="sol-kv-row"><span>{tx('Check-out')}</span><strong>{fmtDate(selected.check_out_date, { weekday: true })} · {hotel.checkOut}</strong></div>
                <div className="sol-kv-row"><span>{tx('Nights')}</span><strong>{selected.nights}</strong></div>
                <div className="sol-kv-row"><span>{tx('Guests')}</span><strong>{selected.adults} {' '}{tx('adult')}{selected.adults > 1 ? tx('s') : ''}{selected.children ? tx(', {p1} child', { p1: selected.children }) : ''}</strong></div>
              </div>
              <div className="sol-kv">
                <div className="sol-kv-row"><span>{tx('Room')}</span><strong>{selected.room_number}</strong></div>
                <div className="sol-kv-row"><span>{tx('Rate')}</span><strong>{money(selected.rate_per_night)}{tx('/night')}</strong></div>
                <div className="sol-kv-row"><span>{tx('Source')}</span><strong>{SOURCE_LABEL[selected.source]}</strong></div>
                <div className="sol-kv-row"><span>{tx('Booked')}</span><strong>{fmtDate(selected.created_at.slice(0, 10))}</strong></div>
              </div>
            </div>

            {selected.special_requests ? (
              <div className="sol-banner">
                <span className="sol-banner-icon"><Icon name="bell" size={16} /></span>
                <div className="sol-banner-body">
                  <strong>{tx('Special requests')}</strong>
                  <div>{selected.special_requests}</div>
                </div>
              </div>
            ) : null}

            <div>
              <div className="sol-section-title">
                <h2>{tx('Folio')}</h2>
                <Badge tone={selected.balance_amount > 0 ? 'amber' : 'green'}>
                  {selected.balance_amount > 0 ? tx('{p1} due', { p1: money(selected.balance_amount) }) : tx('Settled')}
                </Badge>
              </div>
              <div className="sol-kv">
                <div className="sol-kv-row"><span>{tx('Room charges ·')}{' '}{selected.nights} {' '}{tx('nights')}</span><strong>{money(selected.amount)}</strong></div>
                <div className="sol-kv-row"><span>{tx('Food & beverage')}</span><strong>{money(24_000)}</strong></div>
                <div className="sol-kv-row"><span>{tx('Services')}</span><strong>{money(18_000)}</strong></div>
                <div className="sol-kv-row"><span>{tx('VAT 7.5%')}</span><strong>{money(24_375)}</strong></div>
                <div className="sol-kv-row"><span>{tx('Deposit paid')}</span><strong>−{money(selected.deposit_amount)}</strong></div>
                <div className="sol-kv-row total"><span>{tx('Balance due')}</span><strong>{money(selected.balance_amount || 0)}</strong></div>
              </div>
            </div>

            <div className="sol-row sol-gap-2 sol-wrap">
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={async () => { const ok = await copyText(selected.id); toast(ok ? 'Confirmation copied to clipboard.' : 'Could not copy confirmation.'); }}>
                {tx('Copy confirmation')}{' '}</button>
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => mailtoGuest(selected.guest_email, selected.id)}>
                {tx('Email folio')}{' '}</button>
            </div>

            {selected.id === 'bk-1000' ? (
              <div className="sol-help">
                {folioLines.length} {' '}{tx('folio lines synced from the front desk.')}{' '}</div>
            ) : null}
          </>
        ) : null}
      </Sheet>

      <NewReservationSheet open={newOpen} onClose={() => setNewOpen(false)} />
    </>
  );
}

function NewReservationSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const today = todayISO();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    guest: '',
    phone: '',
    email: '',
    checkIn: today,
    checkOut: addDays(today, 1),
    category: 'Deluxe King',
    room: '',
    adults: '2',
    children: '0',
    requests: '',
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const nights = nightsBetween(form.checkIn, form.checkOut);
  const rate = roomTypeStats.find((t) => t.category === form.category)?.rate_amount || 65000;
  const available = rooms.filter((r) => r.category === form.category && r.status === 'available');

  const createReservation = async () => {
    const room = rooms.find((r) => r.room_number === form.room);
    setSaving(true);
    const res = await mutate({
      action: 'booking_create',
      guestName: form.guest.trim(),
      guestPhone: form.phone.trim() || undefined,
      guestEmail: form.email.trim() || undefined,
      checkInDate: form.checkIn,
      checkOutDate: form.checkOut,
      roomId: room?.id,
      roomNumber: room?.room_number,
      category: form.category,
      ratePerNight: room?.rate_amount || rate,
      adults: Number(form.adults) || 1,
      children: Number(form.children) || 0,
      specialRequests: form.requests.trim() || undefined,
      status: 'confirmed',
      source: 'front_desk',
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not create the reservation.');
      return;
    }
    toast(tx('Reservation created for {p1} · {p2} night{p3}.', { p1: form.guest.trim(), p2: nights, p3: nights > 1 ? 's' : '' }));
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width={520}
      title={tx('New reservation')}
      subtitle={tx('Book a stay and hold the room instantly')}
      footer={
        <>
          <button type="button" className="sol-btn sol-btn-ghost" onClick={onClose}>
            {tx('Cancel')}{' '}</button>
          <button
            type="button"
            className="sol-btn sol-btn-primary"
            disabled={!form.guest.trim() || nights < 1 || saving}
            onClick={createReservation}
          >
            {saving ? tx('Creating…') : tx('Create reservation')}
          </button>
        </>
      }
    >
      <div className="sol-form-grid">
        <Field label={tx('Guest name')} className="full">
          <input className="sol-input" value={form.guest} onChange={set('guest')} placeholder={tx('e.g. Ada Nwosu')} />
        </Field>
        <Field label={tx('Phone')}>
          <input className="sol-input" value={form.phone} onChange={set('phone')} placeholder="+234 …" />
        </Field>
        <Field label={tx('Email')}>
          <input className="sol-input" value={form.email} onChange={set('email')} placeholder={tx('guest@email.com')} />
        </Field>
        <Field label={tx('Check-in')}>
          <input className="sol-input" type="date" value={form.checkIn} onChange={set('checkIn')} />
        </Field>
        <Field label={tx('Check-out')}>
          <input className="sol-input" type="date" value={form.checkOut} onChange={set('checkOut')} />
        </Field>
        <Field label={tx('Room type')}>
          <select className="sol-select" value={form.category} onChange={set('category')}>
            {roomTypeStats.map((t) => (
              <option key={t.category} value={t.category}>
                {tx(t.category)} · {money(t.rate_amount)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tx('Room')}>
          <select className="sol-select" value={form.room} onChange={set('room')}>
            <option value="">{tx('Assign on arrival')}</option>
            {available.map((r) => (
              <option key={r.id} value={r.room_number}>
                {tx('Room')}{' '}{r.room_number} · {r.floor}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tx('Adults')}>
          <select className="sol-select" value={form.adults} onChange={set('adults')}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={String(n)}>{n}</option>)}
          </select>
        </Field>
        <Field label={tx('Children')}>
          <select className="sol-select" value={form.children} onChange={set('children')}>
            {[0, 1, 2, 3].map((n) => <option key={n} value={String(n)}>{n}</option>)}
          </select>
        </Field>
        <Field label={tx('Special requests')} className="full" hint={tx('Allergies, arrival time, transfers or anything the team should know.')}>
          <textarea className="sol-textarea" value={form.requests} onChange={set('requests')} placeholder={tx('Optional')} />
        </Field>
      </div>

      <div className="sol-banner green">
        <span className="sol-banner-icon"><Icon name="calendar" size={16} /></span>
        <div className="sol-banner-body">
          <strong>{nights || 0} {' '}{tx('night')}{nights === 1 ? '' : tx('s')} · {tx(form.category)}</strong>
          <div>
            {money(rate)} {' '}{tx('per night · estimated total')}{' '}{money(rate * nights)} · {available.length} {' '}{tx('rooms available')}{' '}</div>
        </div>
      </div>
    </Sheet>
  );
}
