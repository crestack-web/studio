'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  Kpi,
  PageHeader,
  SearchInput,
  Sheet,
  StatusBadge,
  Tabs,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { fmtDate, money } from '../format';
import { bookings, hotel, todaysArrivals, todaysDepartures } from './mock';
import { useSolutionsLive } from '../live';
import type { Booking } from '../types';

type TabId = 'arrivals' | 'departures' | 'in_house';

export function HospitalityCheckin({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [tab, setTab] = useState<TabId>('arrivals');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Booking | null>(null);
  const [action, setAction] = useState<'check_in' | 'check_out'>('check_in');

  const inHouse = useMemo(() => bookings.filter((b) => b.status === 'checked_in'), []);

  const list = tab === 'arrivals' ? todaysArrivals : tab === 'departures' ? todaysDepartures : inHouse;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((b) => `${b.guest_name} ${b.room_number} ${b.guest_phone}`.toLowerCase().includes(q));
  }, [list, query]);

  const openCheckIn = (b: Booking) => {
    setAction('check_in');
    setSelected(b);
  };
  const openCheckOut = (b: Booking) => {
    setAction('check_out');
    setSelected(b);
  };

  const arriveValue = todaysArrivals.reduce((a, b) => a + b.balance_amount, 0);
  const departValue = todaysDepartures.reduce((a, b) => a + b.balance_amount, 0);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="login" size={13} /> {' '}{tx('Front desk')}{' '}</>
        }
        title={tx('Check-in & check-out')}
        subtitle={tx('Move guests through arrival and departure in a few taps. Folios, balances and room status update together.')}
        meta={
          <>
            <span className="sol-stat-line"><span className="sol-dot green" /> {todaysArrivals.length} {' '}{tx('arrivals')}</span>
            <span className="sol-stat-line"><span className="sol-dot amber" /> {todaysDepartures.length} {' '}{tx('departures')}</span>
            <span className="sol-stat-line"><span className="sol-dot blue" /> {inHouse.length} {' '}{tx('in-house')}</span>
            <span className="sol-stat-line">{tx('Check-in')}{' '}{hotel.checkIn} {' '}{tx('· check-out')}{' '}{hotel.checkOut}</span>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Arrivals today')} value={todaysArrivals.length} icon="login" delta={tx('First at 13:00')} deltaDir="flat" foot={tx('expected')} accent />
        <Kpi label={tx('Departures today')} value={todaysDepartures.length} icon="logout" foot={tx('before 11:00')} />
        <Kpi label={tx('Arrival balances')} value={money(arriveValue)} icon="wallet" foot={tx('to collect at desk')} />
        <Kpi label={tx('Departure balances')} value={money(departValue)} icon="receipt" foot={tx('to settle before release')} />
      </div>

      <Card>
        <div className="sol-toolbar">
          <Tabs<TabId>
            value={tab}
            onChange={setTab}
            ariaLabel="Front desk lists"
            items={[
              { id: 'arrivals', label: tx('Arrivals'), count: todaysArrivals.length },
              { id: 'departures', label: tx('Departures'), count: todaysDepartures.length },
              { id: 'in_house', label: tx('In-house'), count: inHouse.length },
            ]}
          />
          <div className="sol-toolbar-spacer" />
          <SearchInput value={query} onChange={setQuery} placeholder={tx('Search guest or room…')} />
        </div>

        <div className="sol-mt-3">
          {filtered.length ? (
            <div className="sol-desk-grid">
              {filtered.map((b) => (
                <div key={b.id} className="sol-desk-card">
                  <div className="sol-desk-top">
                    <div className="sol-person">
                      <Avatar name={b.guest_name} />
                      <div className="sol-person-text">
                        <div className="sol-person-name">{b.guest_name}</div>
                        <div className="sol-person-sub">
                          {tx('Room')}{' '}{b.room_number} · {tx(b.category)}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={b.status} />
                  </div>

                  <div className="sol-desk-meta">
                    <span><Icon name="calendar" size={13} /> {fmtDate(b.check_in_date)} → {fmtDate(b.check_out_date)}</span>
                    <span><Icon name="users" size={13} /> {b.adults + b.children} {' '}{tx('guest')}{b.adults + b.children > 1 ? tx('s') : ''}</span>
                    <span><Icon name="phone" size={13} /> {b.guest_phone}</span>
                  </div>

                  {b.special_requests ? (
                    <div className="sol-help"><Icon name="bell" size={13} /> {b.special_requests}</div>
                  ) : null}

                  <div className="sol-desk-foot">
                    <div>
                      <div className="sol-small sol-muted">{tx('Balance')}</div>
                      <strong className={b.balance_amount > 0 ? '' : 'sol-muted'}>
                        {b.balance_amount > 0 ? money(b.balance_amount) : tx('Settled')}
                      </strong>
                    </div>
                    {tab === 'arrivals' ? (
                      <button type="button" className="sol-btn sol-btn-primary sol-btn-sm" onClick={() => openCheckIn(b)}>
                        <Icon name="login" size={14} /> {' '}{tx('Check in')}{' '}</button>
                    ) : tab === 'departures' ? (
                      <button type="button" className="sol-btn sol-btn-primary sol-btn-sm" onClick={() => openCheckOut(b)}>
                        <Icon name="logout" size={14} /> {' '}{tx('Check out')}{' '}</button>
                    ) : (
                      <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => openCheckOut(b)}>
                        <Icon name="logout" size={14} /> {' '}{tx('Check out')}{' '}</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={tab === 'arrivals' ? 'login' : 'logout'}
              title={query ? 'No guests match your search' : 'Nothing left on this list'}
              message={
                query
                  ? 'Try another name or room number.'
                  : tab === 'arrivals'
                    ? 'Every expected arrival is already checked in.'
                    : tab === 'departures'
                      ? 'All departures are settled for today.'
                      : 'No guests are currently in-house.'
              }
            />
          )}
        </div>
      </Card>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        width={480}
        title={selected ? `${action === 'check_in' ? 'Check in' : 'Check out'} ${selected.guest_name}` : ''}
        subtitle={selected ? `Room ${selected.room_number} · ${selected.category}` : ''}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setSelected(null)}>{tx('Cancel')}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => {
                toast(
                  action === 'check_in'
                    ? `${selected?.guest_name} checked into room ${selected?.room_number}.`
                    : `${selected?.guest_name} checked out — room released to housekeeping.`
                );
                setSelected(null);
              }}
            >
              <Icon name={action === 'check_in' ? 'login' : 'logout'} size={15} />
              {action === 'check_in' ? tx('Complete check-in') : tx('Complete check-out')}
            </button>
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
                  <div className="sol-person-sub">{selected.guest_email}</div>
                </div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="sol-kv">
              <div className="sol-kv-row"><span>{tx('Stay')}</span><strong>{fmtDate(selected.check_in_date)} → {fmtDate(selected.check_out_date)}</strong></div>
              <div className="sol-kv-row"><span>{tx('Nights')}</span><strong>{selected.nights}</strong></div>
              <div className="sol-kv-row"><span>{tx('Guests')}</span><strong>{selected.adults} {' '}{tx('adult')}{selected.adults > 1 ? tx('s') : ''}{selected.children ? tx(', {p1} child', { p1: selected.children }) : ''}</strong></div>
              <div className="sol-kv-row"><span>{tx('Rate')}</span><strong>{money(selected.rate_per_night)} {' '}{tx('/ night')}</strong></div>
              <div className="sol-kv-row"><span>{tx('Room total')}</span><strong>{money(selected.amount)}</strong></div>
              <div className="sol-kv-row"><span>{tx('Deposit paid')}</span><strong>−{money(selected.deposit_amount)}</strong></div>
              <div className="sol-kv-row total"><span>{tx('Balance due')}</span><strong>{money(selected.balance_amount)}</strong></div>
            </div>

            {action === 'check_in' ? (
              <div className="sol-banner green">
                <span className="sol-banner-icon"><Icon name="checkCircle" size={16} /></span>
                <div className="sol-banner-body">
                  <strong>{tx('Room is clean and ready')}</strong>
                  <div>{tx('Issue keys, confirm ID and collect the deposit if outstanding.')}</div>
                </div>
              </div>
            ) : (
              <div className="sol-banner amber">
                <span className="sol-banner-icon"><Icon name="receipt" size={16} /></span>
                <div className="sol-banner-body">
                  <strong>{tx('Folio will be closed')}</strong>
                  <div>{tx('Collect')}{' '}{money(selected.balance_amount)} {' '}{tx('balance and email the final folio.')}</div>
                </div>
              </div>
            )}

            <div className="sol-row sol-gap-2 sol-wrap">
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={async () => { const amt = window.prompt(tx('Amount received'), String(selected.balance_amount || '')); if(!amt) return; const res = await mutate({ action: 'folio_add', bookingId: selected.id, lineType: 'payment', description: tx('Front desk payment'), amount: Number(amt) }); toast(res.ok ? 'Payment recorded.' : (res.error || 'Could not record payment.')); }}>
                {tx('Take payment')}{' '}</button>
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => { const { mailto } = require('../action-helpers'); const ok = mailto(selected.guest_email, `Your folio ${selected.id}`); toast(ok ? 'Email draft opened.' : 'No guest email available.'); }}>
                {tx('Email folio')}{' '}</button>
            </div>
          </>
        ) : null}
      </Sheet>
    </>
  );
}
