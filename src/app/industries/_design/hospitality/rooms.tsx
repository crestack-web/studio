'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import {
  Badge,
  Card,
  Chips,
  EmptyState,
  Field,
  Kpi,
  Menu,
  MenuItem,
  PageHeader,
  Progress,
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
import { compactMoney, fmtDate, money } from '../format';
import { bookings, occupancy, roomTypeStats, rooms } from './mock';
import { useSolutionsLive } from '../live';
import type { Room, RoomStatus } from '../types';
import { downloadCsv } from '../action-helpers';

type StatusTab = 'all' | RoomStatus;
type ViewId = 'grid' | 'list';

const STATUS_LABEL: Record<string, string> = {
  occupied: 'Occupied',
  available: 'Available',
  cleaning: 'Cleaning',
  ooo: 'Out of order',
  inspected: 'Inspected',
  reserved: 'Reserved',
};

export function HospitalityRooms({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [tab, setTab] = useState<StatusTab>('all');
  const [view, setView] = useState<ViewId>('grid');
  const [query, setQuery] = useState('');
  const [floor, setFloor] = useState('all');
  const [category, setCategory] = useState('all');
  const [selected, setSelected] = useState<Room | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const counts = useMemo(
    () => ({
      all: rooms.length,
      occupied: rooms.filter((r) => r.status === 'occupied').length,
      available: rooms.filter((r) => r.status === 'available').length,
      cleaning: rooms.filter((r) => r.status === 'cleaning').length,
      ooo: rooms.filter((r) => r.status === 'ooo').length,
    }),
    []
  );

  const floors = useMemo(
    () => Array.from(new Set(rooms.map((r) => r.floor))).sort(),
    []
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms.filter((r) => {
      if (tab !== 'all' && r.status !== tab) return false;
      if (floor !== 'all' && r.floor !== floor) return false;
      if (category !== 'all' && r.category !== category) return false;
      if (!q) return true;
      return `${r.room_number} ${r.category} ${r.guest_name || ''}`.toLowerCase().includes(q);
    });
  }, [tab, floor, category, query]);

  const selectedBooking = selected?.guest_name
    ? bookings.find((b) => b.guest_name === selected.guest_name && b.room_number === selected.room_number)
    : undefined;

  const setRoomStatus = async (room: Room, status: RoomStatus, message: string) => {
    const res = await mutate({ action: 'room_update', id: room.id, status });
    if (!res.ok) {
      toast(res.error || 'Could not update the room.');
      return;
    }
    toast(message);
    setSelected(null);
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="bed" size={13} /> {' '}{tx('Rooms')}{' '}</>
        }
        title={tx('Rooms & suites')}
        subtitle={tx('The live state of every room in the property. Availability syncs to reservations, housekeeping and your website.')}
        actions={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => { downloadCsv('rooms.csv', filtered); toast(tx('Room list exported as CSV.')); }}>
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => setAddOpen(true)}>
              <Plus size={15} aria-hidden /> {' '}{tx('Add room')}{' '}</button>
          </>
        }
        meta={
          <>
            <span className="sol-stat-line">
              <span className="sol-dot green" /> {counts.available} {' '}{tx('available')}{' '}</span>
            <span className="sol-stat-line">
              <span className="sol-dot blue" /> {counts.occupied} {' '}{tx('occupied')}{' '}</span>
            <span className="sol-stat-line">
              <span className="sol-dot amber" /> {counts.cleaning} {' '}{tx('cleaning')}{' '}</span>
            <span className="sol-stat-line">
              <span className="sol-dot red" /> {counts.ooo} {' '}{tx('out of order')}{' '}</span>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Occupancy')} value={`${occupancy.rate}%`} icon="trend" delta="+4.2%" deltaDir="up" foot={tx('vs last week')} accent />
        <Kpi label={tx('Sellable tonight')} value={counts.available} icon="bed" foot={tx('{p1} turning over', { p1: counts.cleaning })} />
        <Kpi label={tx('Average daily rate')} value={compactMoney(occupancy.adr)} icon="wallet" delta="+2.1%" deltaDir="up" foot={tx('7-day average')} />
        <Kpi label={tx('RevPAR')} value={compactMoney(occupancy.revpar)} icon="chart" foot={tx('per available room')} />
      </div>

      <Card>
        <div className="sol-toolbar">
          <Tabs<StatusTab>
            value={tab}
            onChange={setTab}
            ariaLabel="Filter rooms by status"
            items={[
              { id: 'all', label: tx('All rooms'), count: counts.all },
              { id: 'available', label: tx('Available'), count: counts.available },
              { id: 'occupied', label: tx('Occupied'), count: counts.occupied },
              { id: 'cleaning', label: tx('Cleaning'), count: counts.cleaning },
              { id: 'ooo', label: tx('Out of order'), count: counts.ooo },
            ]}
          />
          <div className="sol-toolbar-spacer" />
          <SearchInput value={query} onChange={setQuery} placeholder={tx('Search room or guest…')} />
          <div className="sol-tabs">
            <button type="button" className="sol-tab" aria-selected={view === 'grid'} onClick={() => setView('grid')}>
              {tx('Grid')}{' '}</button>
            <button type="button" className="sol-tab" aria-selected={view === 'list'} onClick={() => setView('list')}>
              {tx('List')}{' '}</button>
          </div>
        </div>

        <div className="sol-row sol-gap-2 sol-wrap sol-mt-3">
          <Chips
            value={floor}
            onChange={setFloor}
            items={[{ id: 'all', label: tx('All floors') }, ...floors.map((f) => ({ id: f, label: f }))]}
          />
          <Chips
            value={category}
            onChange={setCategory}
            items={[{ id: 'all', label: tx('All types') }, ...roomTypeStats.map((t) => ({ id: t.category, label: t.category }))]}
          />
        </div>

        {!filtered.length ? (
          <div className="sol-mt-3">
            <EmptyState
              icon="bed"
              title={tx('No rooms match')}
              message={tx('Change the status, floor or room type filter.')}
              action={
                <button
                  type="button"
                  className="sol-btn sol-btn-subtle sol-btn-sm"
                  onClick={() => {
                    setTab('all');
                    setFloor('all');
                    setCategory('all');
                    setQuery('');
                  }}
                >
                  {tx('Reset filters')}{' '}</button>
              }
            />
          </div>
        ) : view === 'grid' ? (
          <div className="sol-room-grid sol-mt-3">
            {filtered.map((room) => (
              <button
                key={room.id}
                type="button"
                className="sol-room"
                data-status={room.status}
                onClick={() => setSelected(room)}
              >
                <div className="sol-room-top">
                  <span className="sol-room-num">{room.room_number}</span>
                  <span className={`sol-dot ${room.status === 'occupied' ? 'blue' : room.status === 'available' ? 'green' : room.status === 'cleaning' ? 'amber' : 'red'}`} />
                </div>
                <span className="sol-room-type">{tx(room.category)}</span>
                <span className="sol-room-meta">
                  {room.guest_name ? room.guest_name : STATUS_LABEL[room.status]}
                </span>
                <span className="sol-room-meta">
                  {room.guest_name
                    ? tx('Out {p1}', { p1: room.check_out_date ? fmtDate(room.check_out_date) : '—' })
                    : tx('{p1} / night', { p1: money(room.rate_amount) })}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="sol-mt-3">
            <div className="sol-card" style={{ boxShadow: 'none' }}>
              <TableWrap>
                <table className="sol-table">
                  <thead>
                    <tr>
                      <Th>{tx('Room')}</Th>
                      <Th>{tx('Type')}</Th>
                      <Th>{tx('Floor')}</Th>
                      <Th>{tx('Status')}</Th>
                      <Th>{tx('Guest')}</Th>
                      <Th align="right">{tx('Rate')}</Th>
                      <Th align="right" width={44} />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((room) => (
                      <tr key={room.id} data-clickable="true" onClick={() => setSelected(room)}>
                        <Td><span className="strong">{room.room_number}</span></Td>
                        <Td>{tx(room.category)}</Td>
                        <Td className="muted">{room.floor}</Td>
                        <Td><StatusBadge status={room.status} /></Td>
                        <Td>{room.guest_name || <span className="muted">—</span>}</Td>
                        <Td align="right"><span className="num">{money(room.rate_amount)}</span></Td>
                        <Td align="right">
                          <div onClick={(e) => e.stopPropagation()}>
                            <Menu label={tx('Room {p1} actions', { p1: room.room_number })}>
                              {(close) => (
                                <>
                                  <MenuItem onClick={() => { close(); setSelected(room); }}>{tx('View room')}</MenuItem>
                                  <MenuItem onClick={async () => { close(); const res = await mutate({ action: 'housekeeping_set_stage', roomId: room.id, roomNumber: room.room_number, stage: 'dirty' }); toast(res.ok ? `Room ${room.room_number} sent to housekeeping.` : res.error || 'Could not notify housekeeping.'); }}>
                                    {tx('Send to housekeeping')}{' '}</MenuItem>
                                  <MenuItem onClick={() => { close(); void setRoomStatus(room, 'ooo', `Room ${room.room_number} marked out of order.`); }}>
                                    {tx('Mark out of order')}{' '}</MenuItem>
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
          </div>
        )}
      </Card>

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Room type performance')} subtitle={tx('Occupancy and revenue by category')} flush>
          <TableWrap>
            <table className="sol-table">
              <thead>
                <tr>
                  <Th>{tx('Room type')}</Th>
                  <Th align="right">{tx('Rooms')}</Th>
                  <Th align="right">{tx('Occupied')}</Th>
                  <Th>{tx('Occupancy')}</Th>
                  <Th align="right">{tx('Revenue')}</Th>
                </tr>
              </thead>
              <tbody>
                {roomTypeStats.map((t) => (
                  <tr key={t.category}>
                    <Td>
                      <div className="sol-person-name">{tx(t.category)}</div>
                      <div className="sol-person-sub">{money(t.rate_amount)} {' '}{tx('/ night ·')}{' '}{t.capacity} {' '}{tx('guests')}</div>
                    </Td>
                    <Td align="right" className="num">{t.total}</Td>
                    <Td align="right" className="num">{t.occupied}</Td>
                    <Td>
                      <div className="sol-row sol-gap-2">
                        <Progress value={t.total ? (t.occupied / t.total) * 100 : 0} label={tx('{p1} occupancy', { p1: t.category })} />
                        <span className="sol-small sol-muted sol-nowrap">
                          {t.total ? Math.round((t.occupied / t.total) * 100) : 0}%
                        </span>
                      </div>
                    </Td>
                    <Td align="right" className="num strong">{compactMoney(t.revenue)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Card>

        <Card title={tx('Out of order & maintenance')} subtitle={tx('{p1} rooms blocked from sale', { p1: counts.ooo })}>
          <div className="sol-stack-3">
            {rooms
              .filter((r) => r.status === 'ooo')
              .map((r) => (
                <div key={r.id} className="sol-between">
                  <div>
                    <div className="sol-person-name">{tx('Room')}{' '}{r.room_number}</div>
                    <div className="sol-person-sub">{r.notes || tx(r.category)}</div>
                  </div>
                  <Badge tone="red" dot>{tx('Blocked')}</Badge>
                </div>
              ))}
          </div>
          <div className="sol-divider sol-mt-3" />
          <div className="sol-row sol-between sol-mt-3">
            <span className="sol-small sol-muted">{tx('Maintenance assigned to Musa Garba')}</span>
            <a className="sol-btn sol-btn-subtle sol-btn-sm" href={hrefFor('tasks')}>{tx('View tasks')}</a>
          </div>
        </Card>
      </div>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        width={480}
        title={selected ? `Room ${selected.room_number}` : ''}
        subtitle={selected ? `${selected.category} · ${selected.floor}` : ''}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            {selected?.status === 'available' ? (
              <button type="button" className="sol-btn sol-btn-primary" onClick={() => setRoomStatus(selected, 'reserved', `Room ${selected.room_number} is now reserved.`)}>
                <Icon name="calendar" size={15} /> {' '}{tx('Reserve room')}{' '}</button>
            ) : (
              <button type="button" className="sol-btn sol-btn-primary" onClick={() => setRoomStatus(selected as Room, 'available', `Room ${selected?.room_number} released.`)}>
                <Icon name="check" size={15} /> {' '}{tx('Mark ready')}{' '}</button>
            )}
          </>
        }
      >
        {selected ? (
          <>
            <div className="sol-row sol-between">
              <div className="sol-row sol-gap-2">
                <StatusBadge status={selected.status} />
                <Badge tone="gray">{selected.bed_type}</Badge>
              </div>
              <span className="sol-small sol-muted">{selected.size_sqm} m² · {selected.capacity} {' '}{tx('guests')}</span>
            </div>

            {selected.guest_name ? (
              <div className="sol-banner">
                <span className="sol-banner-icon"><Icon name="user" size={16} /></span>
                <div className="sol-banner-body">
                  <strong>{selected.guest_name}</strong>
                  <div>
                    {selectedBooking ? tx('{p1} nights · {p2} guests', { p1: selectedBooking.nights, p2: selectedBooking.adults + selectedBooking.children }) : tx('In-house guest')}
                    {selected.check_out_date ? tx('· departure {p1}', { p1: fmtDate(selected.check_out_date) }) : ''}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="sol-kv">
              <div className="sol-kv-row"><span>{tx('Nightly rate')}</span><strong>{money(selected.rate_amount)}</strong></div>
              <div className="sol-kv-row"><span>{tx('Housekeeper')}</span><strong>{selected.housekeeper || tx('Unassigned')}</strong></div>
              <div className="sol-kv-row"><span>{tx('Floor')}</span><strong>{selected.floor}</strong></div>
              <div className="sol-kv-row"><span>{tx('Notes')}</span><strong>{selected.notes || '—'}</strong></div>
            </div>

            <div>
              <div className="sol-section-title"><h2>{tx('Amenities')}</h2></div>
              <div className="sol-row sol-gap-2 sol-wrap">
                {selected.amenities.map((a) => (
                  <span key={a} className="sol-tag">{a}</span>
                ))}
              </div>
            </div>

            <div className="sol-row sol-gap-2 sol-wrap">
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={async () => { const res = await mutate({ action: 'housekeeping_set_stage', roomId: selected.id, roomNumber: selected.room_number, stage: 'dirty' }); if (!res.ok) { toast(res.error || 'Could not notify housekeeping.'); return; } toast(tx('Room {p1} sent to housekeeping.', { p1: selected.room_number })); setSelected(null); }}>
                {tx('Send to housekeeping')}{' '}</button>
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={async () => {
                const issue = window.prompt(tx('What needs fixing in room {p1}?', { p1: selected.room_number }));
                if (!issue?.trim()) return;
                const res = await mutate({
                  action: 'record_create',
                  module: 'tasks',
                  title: tx('Maintenance: room {p1} - {p2}', { p1: selected.room_number, p2: issue.trim() }),
                  status: 'open',
                  meta: { room_number: selected.room_number, type: 'maintenance', priority: 'high', group: 'today', title: tx('Maintenance: room {p1} - {p2}', { p1: selected.room_number, p2: issue.trim() }) },
                });
                if (!res.ok) { toast(res.error || 'Could not log the maintenance ticket.'); return; }
                if (window.confirm(tx('Ticket logged. Take room {p1} out of order until it is fixed?', { p1: selected.room_number }))) {
                  await setRoomStatus(selected, 'ooo', `Maintenance logged and room ${selected.room_number} marked out of order.`);
                } else {
                  toast(tx('Maintenance ticket logged for room {p1}.', { p1: selected.room_number }));
                }
              }}>
                {tx('Log maintenance')}{' '}</button>
              <button type="button" className="sol-btn sol-btn-ghost sol-btn-sm" onClick={() => toast(tx('Room {p1}: {p2}, status {p3}.', { p1: selected.room_number, p2: selected.category, p3: selected.status }))}>
                {tx('View details')}{' '}</button>
            </div>
          </>
        ) : null}
      </Sheet>

      <AddRoomSheet open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}

function AddRoomSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ number: '', floor: 'Floor 1', category: 'Deluxe King', rate: '95000', capacity: '2' });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const addRoom = async () => {
    setSaving(true);
    const res = await mutate({
      action: 'room_create',
      roomNumber: form.number.trim(),
      floor: form.floor,
      category: form.category,
      rateAmount: Number(form.rate) || 0,
      capacity: Number(form.capacity) || 2,
      status: 'available',
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not add the room.');
      return;
    }
    toast(tx('Room {p1} added as {p2}.', { p1: form.number.trim(), p2: form.category }));
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width={460}
      title={tx('Add a room')}
      subtitle={tx('New rooms become available for booking immediately')}
      footer={
        <>
          <button type="button" className="sol-btn sol-btn-ghost" onClick={onClose}>{tx('Cancel')}</button>
          <button
            type="button"
            className="sol-btn sol-btn-primary"
            disabled={!form.number.trim() || saving}
            onClick={addRoom}
          >
            {saving ? tx('Adding…') : tx('Add room')}
          </button>
        </>
      }
    >
      <div className="sol-form-grid">
        <Field label={tx('Room number')}>
          <input className="sol-input" value={form.number} onChange={set('number')} placeholder="e.g. 512" />
        </Field>
        <Field label={tx('Floor')}>
          <input className="sol-input" value={form.floor} onChange={set('floor')} placeholder={tx('Floor 5')} />
        </Field>
        <Field label={tx('Room type')} className="full">
          <select className="sol-select" value={form.category} onChange={set('category')}>
            {roomTypeStats.map((t) => (
              <option key={t.category} value={t.category}>{tx(t.category)}</option>
            ))}
          </select>
        </Field>
        <Field label={tx('Nightly rate')}>
          <input className="sol-input" value={form.rate} onChange={set('rate')} inputMode="numeric" />
        </Field>
        <Field label={tx('Capacity')}>
          <select className="sol-select" value={form.capacity} onChange={set('capacity')}>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={String(n)}>{n} {' '}{tx('guests')}</option>)}
          </select>
        </Field>
      </div>
    </Sheet>
  );
}
