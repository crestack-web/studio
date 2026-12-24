'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import {
  Avatar,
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
import { compactMoney, fmtDate, money, secondsLabel } from '../format';
import {
  housekeepingRooms,
  roomServiceOrders,
  rooms,
  staff,
  tasks,
} from './mock';
import { useSolutionsLive } from '../live';
import { toastInviteResult } from '../invite-feedback';
import { mailto } from '../action-helpers';
import type { HousekeepingRoom, HotelTask, RoomServiceOrder, StaffMember } from '../types';

/* ── Housekeeping ─────────────────────────────────────────────────── */

const STAGES: { id: HousekeepingRoom['stage']; label: string }[] = [
  { id: 'dirty', label: 'Dirty' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'inspected', label: 'Inspected' },
  { id: 'ready', label: 'Ready' },
];

export function HospitalityHousekeeping({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<HousekeepingRoom | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assign, setAssign] = useState({ room: '', assignee: '', priority: 'medium', note: '' });

  const attendants = staff.filter((s) => s.department === 'Housekeeping');

  const openAssign = () => {
    setAssign({
      room: housekeepingRooms[0]?.room_number || '',
      assignee: attendants[0]?.full_name || '',
      priority: 'medium',
      note: '',
    });
    setAssignOpen(true);
  };

  const assignTask = async () => {
    if (!assign.room || !assign.assignee) {
      toast(tx('Choose a room and an attendant.'));
      return;
    }
    const room = housekeepingRooms.find((r) => r.room_number === assign.room);
    const res = await mutate({
      action: 'record_create',
      module: 'housekeeping',
      title: tx('Room {p1}', { p1: assign.room }),
      status: 'dirty',
      meta: {
        room_number: assign.room,
        category: room?.category || '',
        assignee: assign.assignee,
        priority: assign.priority,
        note: assign.note.trim() || undefined,
      },
    });
    if (!res.ok) {
      toast(res.error || 'Could not assign the task.');
      return;
    }
    toast(tx('Room {p1} assigned to {p2}.', { p1: assign.room, p2: assign.assignee }));
    setAssignOpen(false);
  };

  const updateStage = async (room: HousekeepingRoom, stage: HousekeepingRoom['stage'], message: string) => {
    const res = await mutate({
      action: 'housekeeping_set_stage',
      id: room.id,
      roomId: room.id,
      roomNumber: room.room_number,
      stage,
      meta: {
        room_number: room.room_number,
        category: room.category,
        assignee: room.assignee,
        priority: room.priority,
        stage,
      },
    });
    if (!res.ok) {
      toast(res.error || 'Could not update the room.');
      return;
    }
    toast(message);
    setSelected(null);
  };

  const reassign = async (room: HousekeepingRoom) => {
    if (!attendants.length) return;
    const index = attendants.findIndex((s) => s.full_name === room.assignee);
    const next = attendants[(index + 1) % attendants.length];
    const res = await mutate({
      action: 'housekeeping_set_stage',
      id: room.id,
      roomId: room.id,
      roomNumber: room.room_number,
      stage: room.stage,
      assignee: next.full_name,
      meta: {
        room_number: room.room_number,
        category: room.category,
        assignee: next.full_name,
        priority: room.priority,
        stage: room.stage,
      },
    });
    if (!res.ok) {
      toast(res.error || 'Could not reassign the room.');
      return;
    }
    toast(tx('Room {p1} reassigned to {p2}.', { p1: room.room_number, p2: next.full_name }));
    setSelected(null);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return housekeepingRooms;
    return housekeepingRooms.filter((r) => `${r.room_number} ${r.assignee} ${r.category}`.toLowerCase().includes(q));
  }, [query]);

  const ready = housekeepingRooms.filter((r) => r.stage === 'ready' || r.stage === 'inspected').length;

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="sparkles" size={13} /> {' '}{tx('Operations')}</>}
        title={tx('Housekeeping')}
        subtitle={tx('Today\'s cleaning board. Drag-free flow: each room moves from dirty to ready as the team works.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={openAssign}>
            <Plus size={15} aria-hidden /> {' '}{tx('Assign task')}{' '}</button>
        }
        meta={
          <>
            <span className="sol-stat-line"><span className="sol-dot amber" /> {housekeepingRooms.filter((r) => r.stage === 'dirty').length} {' '}{tx('dirty')}</span>
            <span className="sol-stat-line"><span className="sol-dot blue" /> {housekeepingRooms.filter((r) => r.stage === 'in_progress').length} {' '}{tx('in progress')}</span>
            <span className="sol-stat-line"><span className="sol-dot green" /> {ready} {' '}{tx('ready')}</span>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Rooms to clean')} value={housekeepingRooms.length} icon="sparkles" foot={tx('today\'s list')} accent />
        <Kpi label={tx('Ready to sell')} value={ready} icon="checkCircle" delta={`${Math.round((ready / housekeepingRooms.length) * 100)}%`} deltaDir="up" foot={tx('of today\'s list')} />
        <Kpi label={tx('Attendants on shift')} value={staff.filter((s) => s.department === 'Housekeeping').length} icon="users" foot={tx('morning + evening')} />
        <Kpi label={tx('Avg turnaround')} value="38 min" icon="clock" delta={tx('−6 min')} deltaDir="down" foot={tx('vs last week')} />
      </div>

      <Card
        title={tx('Cleaning board')}
        subtitle={tx('Tap a room to reassign or update its stage')}
        action={<SearchInput value={query} onChange={setQuery} placeholder={tx('Search room or attendant…')} />}
      >
        <div className="sol-board">
          {STAGES.map((stage) => {
            const items = filtered.filter((r) => r.stage === stage.id);
            return (
              <div key={stage.id} className="sol-board-col">
                <div className="sol-board-head">
                  <span>{tx(stage.label)}</span>
                  <span className="sol-board-count">{items.length}</span>
                </div>
                {items.map((r) => (
                  <button key={r.id} type="button" className="sol-board-card" onClick={() => setSelected(r)}>
                    <div className="sol-board-card-top">
                      <strong>{tx('Room')}{' '}{r.room_number}</strong>
                      <span className={`sol-dot ${stage.id === 'ready' || stage.id === 'inspected' ? 'green' : stage.id === 'in_progress' ? 'blue' : 'amber'}`} />
                    </div>
                    <small className="sol-board-desc">{tx(r.category)}</small>
                    {r.note ? <small className="sol-board-desc">{tx(r.note)}</small> : null}
                    <div className="sol-board-foot">
                      <span className="sol-board-person">
                        <Avatar name={r.assignee} size="sm" /> {r.assignee.split(' ')[0]}
                      </span>
                      <Badge tone={r.priority === 'urgent' ? 'red' : r.priority === 'high' ? 'amber' : 'gray'}>
                        {tx(r.priority)}
                      </Badge>
                    </div>
                    <div className="sol-board-actions">
                      <small className="sol-muted">{secondsLabel(r.updated_at)}</small>
                    </div>
                  </button>
                ))}
                {!items.length ? (
                  <div className="sol-help">{tx('No rooms in this stage.')}</div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="sol-grid sol-grid-2">
        <Card title={tx('Team workload')} subtitle={tx('Rooms assigned per attendant')}>
          <div className="sol-stack-3">
            {staff
              .filter((s) => s.department === 'Housekeeping')
              .map((s) => {
                const assigned = housekeepingRooms.filter((r) => r.assignee === s.full_name).length;
                return (
                  <div key={s.id}>
                    <div className="sol-between" style={{ marginBottom: 6 }}>
                      <div className="sol-person">
                        <Avatar name={s.full_name} size="sm" />
                        <div className="sol-person-text">
                          <span className="sol-person-name">{s.full_name}</span>
                          <span className="sol-person-sub">{s.shift} {' '}{tx('shift')}</span>
                        </div>
                      </div>
                      <span className="sol-small sol-muted">{assigned} {' '}{tx('rooms')}</span>
                    </div>
                    <Progress value={Math.min(100, (assigned / 12) * 100)} tone={assigned > 9 ? 'amber' : 'green'} label={tx('{p1} workload', { p1: s.full_name })} />
                  </div>
                );
              })}
          </div>
        </Card>

        <Card title={tx('Maintenance queue')} subtitle={tx('Rooms blocked from sale')}>
          <div className="sol-stack-3">
            {rooms.filter((r) => r.status === 'ooo').map((r) => (
              <div key={r.id} className="sol-between">
                <div className="sol-row sol-gap-2">
                  <span className="sol-room-num" style={{ fontSize: 13 }}>{r.room_number}</span>
                  <div>
                    <div className="sol-person-name">{tx('Out of order')}</div>
                    <div className="sol-person-sub">{r.notes}</div>
                  </div>
                </div>
                <Badge tone="red">{tx('Blocked')}</Badge>
              </div>
            ))}
          </div>
          <div className="sol-divider sol-mt-3" />
          <a className="sol-btn sol-btn-subtle sol-btn-sm sol-mt-3 sol-full" href={hrefFor('rooms')}>
            {tx('View rooms')}{' '}</a>
        </Card>
      </div>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        width={440}
        title={selected ? `Room ${selected.room_number}` : ''}
        subtitle={selected ? `${selected.category} · ${selected.assignee}` : ''}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setSelected(null)}>{tx('Close')}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => selected && updateStage(selected, 'ready', `Room ${selected.room_number} marked ready.`)}
            >
              <Check size={15} /> {' '}{tx('Mark ready')}{' '}</button>
          </>
        }
      >
        {selected ? (
          <>
            <div className="sol-row sol-between">
              <StatusBadge status={selected.stage} />
              <Badge tone={selected.priority === 'urgent' ? 'red' : selected.priority === 'high' ? 'amber' : 'gray'}>
                {tx(selected.priority)} {' '}{tx('priority')}{' '}</Badge>
            </div>
            <div className="sol-kv">
              <div className="sol-kv-row"><span>{tx('Assigned to')}</span><strong>{selected.assignee}</strong></div>
              <div className="sol-kv-row"><span>{tx('Last update')}</span><strong>{secondsLabel(selected.updated_at)}</strong></div>
              <div className="sol-kv-row"><span>{tx('Room type')}</span><strong>{tx(selected.category)}</strong></div>
              <div className="sol-kv-row"><span>{tx('Note')}</span><strong>{selected.note || '—'}</strong></div>
            </div>
            <div className="sol-row sol-gap-2 sol-wrap">
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => reassign(selected)}>
                {tx('Reassign')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={() => updateStage(selected, 'inspected', 'Marked inspected.')}
              >
                {tx('Mark inspected')}{' '}</button>
              <button type="button" className="sol-btn sol-btn-ghost sol-btn-sm" onClick={async () => { if(!selected) return; const note = window.prompt('Issue for room '+selected.room_number, ''); if(!note) return; const res = await mutate({ action:'record_create', module:'tasks', title:tx('Maintenance: Room {p1}', { p1: selected.room_number }), status:'open', meta:{ room:selected.room_number, note, priority:'high' } }); toast(res.ok?'Maintenance task created.':(res.error||'Could not create task.')); }}>
                {tx('Report issue')}{' '}</button>
            </div>
          </>
        ) : null}
      </Sheet>

      <Sheet
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={tx('Assign a housekeeping task')}
        subtitle={tx('Put a room on the cleaning board with an owner and priority.')}
        width={440}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setAssignOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={assignTask}>
              <Plus size={15} /> {' '}{tx('Assign task')}{' '}</button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Room')}>
            <select
              className="sol-select"
              value={assign.room}
              onChange={(e) => setAssign({ ...assign, room: e.target.value })}
            >
              {housekeepingRooms.map((r) => (
                <option key={r.id} value={r.room_number}>
                  {tx('Room')}{' '}{r.room_number} · {tx(r.category)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Attendant')}>
            <select
              className="sol-select"
              value={assign.assignee}
              onChange={(e) => setAssign({ ...assign, assignee: e.target.value })}
            >
              {attendants.map((s) => (
                <option key={s.id} value={s.full_name}>
                  {s.full_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Priority')}>
            <select
              className="sol-select"
              value={assign.priority}
              onChange={(e) => setAssign({ ...assign, priority: e.target.value })}
            >
              <option value="low">{tx('Low')}</option>
              <option value="medium">{tx('Medium')}</option>
              <option value="high">{tx('High')}</option>
              <option value="urgent">{tx('Urgent')}</option>
            </select>
          </Field>
          <Field label={tx('Note')} className="full">
            <input
              className="sol-input"
              value={assign.note}
              onChange={(e) => setAssign({ ...assign, note: e.target.value })}
              placeholder={tx('e.g. Deep clean after late checkout')}
            />
          </Field>
        </div>
      </Sheet>
    </>
  );
}

/* ── Room service ─────────────────────────────────────────────────── */

const ORDER_FLOW: { id: RoomServiceOrder['status']; label: string }[] = [
  { id: 'new', label: 'New orders' },
  { id: 'preparing', label: 'Preparing' },
  { id: 'on_the_way', label: 'On the way' },
  { id: 'delivered', label: 'Delivered' },
];

export function HospitalityRoomService({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate, version } = useSolutionsLive();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<RoomServiceOrder | null>(null);

  const orders = useMemo(() => [...roomServiceOrders], [version, roomServiceOrders.length]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) => `${o.code} ${o.room_number} ${o.guest_name}`.toLowerCase().includes(q));
  }, [query]);

  const activeOrders = roomServiceOrders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled');
  const openValue = activeOrders.reduce((a, o) => a + o.total, 0);

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="bell" size={13} /> {' '}{tx('Operations')}</>}
        title={tx('Room service')}
        subtitle={tx('Every in-room order from kitchen to door. Charges post straight to the guest folio.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={async () => {
            const inHouseRoom = rooms.find((r) => String((r as any).status) === 'occupied') || rooms[0];
            const res = await mutate({
              action: 'room_service_create',
              title: tx('RS-{p1}', { p1: Date.now().toString(36).toUpperCase().slice(-6) }),
              status: 'new',
              amount: 0,
              meta: {
                code: `RS-${Date.now().toString(36).toUpperCase().slice(-6)}`,
                room_number: inHouseRoom?.room_number || '',
                guest_name: 'Guest',
                items: [{ name: 'Custom order', qty: 1, price: 0 }],
              },
            });
            if (!res.ok) { toast(res.error || 'Could not create order'); return; }
            toast(tx('Room service order created — open it from the board to edit.'));
          }}>
            <Plus size={15} aria-hidden /> {' '}{tx('New order')}{' '}</button>
        }
        meta={
          <>
            <span className="sol-stat-line"><span className="sol-dot amber" /> {roomServiceOrders.filter((o) => o.status === 'new').length} {' '}{tx('new')}</span>
            <span className="sol-stat-line"><span className="sol-dot blue" /> {roomServiceOrders.filter((o) => o.status === 'preparing').length} {' '}{tx('preparing')}</span>
            <span className="sol-stat-line"><span className="sol-dot violet" /> {roomServiceOrders.filter((o) => o.status === 'on_the_way').length} {' '}{tx('on the way')}</span>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Active orders')} value={activeOrders.length} icon="bell" foot={tx('in the kitchen')} accent />
        <Kpi label={tx('Open value')} value={compactMoney(openValue)} icon="wallet" foot={tx('not yet delivered')} />
        <Kpi label={tx('Delivered today')} value={roomServiceOrders.filter((o) => o.status === 'delivered').length} icon="checkCircle" foot={tx('orders closed')} />
        <Kpi label={tx('Avg delivery')} value="24 min" icon="clock" delta={tx('−3 min')} deltaDir="down" foot={tx('vs last week')} />
      </div>

      <Card
        title={tx('Order board')}
        subtitle={tx('Kitchen, runner and front desk see the same status')}
        action={<SearchInput value={query} onChange={setQuery} placeholder={tx('Search order, room or guest…')} />}
      >
        <div className="sol-board">
          {ORDER_FLOW.map((col) => {
            const items = filtered.filter((o) => o.status === col.id);
            return (
              <div key={col.id} className="sol-board-col">
                <div className="sol-board-head">
                  <span>{tx(col.label)}</span>
                  <span className="sol-board-count">{items.length}</span>
                </div>
                {items.map((o) => (
                  <button key={o.id} type="button" className="sol-board-card" onClick={() => setSelected(o)}>
                    <div className="sol-board-card-top">
                      <strong>{o.code}</strong>
                      <Badge tone="gray">{tx('Room')}{' '}{o.room_number}</Badge>
                    </div>
                    <small className="sol-board-desc">{o.guest_name}</small>
                    <small className="sol-board-desc">
                      {o.items.map((i) => `${i.qty}× ${i.name}`).join(' · ')}
                    </small>
                    <div className="sol-board-foot">
                      <span className="sol-board-person">{money(o.total)}</span>
                      <span className="sol-small sol-muted">{secondsLabel(o.placed_at)}</span>
                    </div>
                  </button>
                ))}
                {!items.length ? <div className="sol-help">{tx('No orders here.')}</div> : null}
              </div>
            );
          })}
        </div>
      </Card>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        width={440}
        title={selected ? `Order ${selected.code}` : ''}
        subtitle={selected ? `Room ${selected.room_number} · ${selected.guest_name}` : ''}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setSelected(null)}>{tx('Close')}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={async () => {
                if (!selected) return;
                const flow = ['new', 'preparing', 'on_the_way', 'delivered'] as const;
                const idx = Math.max(0, flow.indexOf(selected.status as any));
                const next = flow[Math.min(idx + 1, flow.length - 1)];
                const res = await mutate({
                  action: 'room_service_update',
                  id: selected.id,
                  status: next,
                  meta: { advanced_at: new Date().toISOString() },
                });
                if (!res.ok) {
                  toast(res.error || 'Could not advance order.');
                  return;
                }
                toast(tx('Order {p1} → {p2}', { p1: selected.code, p2: next.replace(/_/g, ' ') }));
                setSelected(null);
              }}
            >
              {tx('Advance status')}{' '}</button>
          </>
        }
      >
        {selected ? (
          <>
            <div className="sol-row sol-between">
              <StatusBadge status={selected.status} />
              <span className="sol-small sol-muted">{secondsLabel(selected.placed_at)}</span>
            </div>
            <TableWrap>
              <table className="sol-table">
                <thead>
                  <tr><Th>{tx('Item')}</Th><Th align="right">{tx('Qty')}</Th><Th align="right">{tx('Price')}</Th><Th align="right">{tx('Total')}</Th></tr>
                </thead>
                <tbody>
                  {selected.items.map((i) => (
                    <tr key={i.name}>
                      <Td>{tx(i.name)}</Td>
                      <Td align="right" className="num">{i.qty}</Td>
                      <Td align="right" className="num">{money(i.price)}</Td>
                      <Td align="right" className="num strong">{money(i.price * i.qty)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <div className="sol-kv">
              <div className="sol-kv-row total"><span>{tx('Order total')}</span><strong>{money(selected.total)}</strong></div>
            </div>
            {selected.note ? (
              <div className="sol-banner amber">
                <span className="sol-banner-icon"><Icon name="bell" size={16} /></span>
                <div className="sol-banner-body"><strong>{tx('Kitchen note')}</strong><div>{tx(selected.note)}</div></div>
              </div>
            ) : null}
            <button
              type="button"
              className="sol-btn sol-btn-subtle sol-btn-sm"
              onClick={async () => {
                if (!selected) return;
                const bookingId = (selected as any).booking_id;
                if (!bookingId) {
                  toast(tx('Link this order to an in-house booking to post to folio.'));
                  return;
                }
                const res = await mutate({
                  action: 'folio_add',
                  bookingId,
                  lineType: 'charge',
                  description: tx('Room service {p1}', { p1: selected.code }),
                  amount: selected.total,
                });
                if (!res.ok) {
                  toast(res.error || 'Could not post to folio.');
                  return;
                }
                toast(tx('₦{p1} posted to guest folio.', { p1: selected.total.toLocaleString() }));
              }}
            >
              {tx('Post to folio')}{' '}</button>
          </>
        ) : null}
      </Sheet>
    </>
  );
}

/* ── Staff ────────────────────────────────────────────────────────── */

export function HospitalityStaff({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('all');
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profile, setProfile] = useState({ role: 'Team member', phone: '', status: 'active' as StaffMember['status'] });
  const [form, setForm] = useState({
    name: '',
    email: '',
    department: 'Front office',
    shift: 'Morning',
  });

  const departments = Array.from(
    new Set([
      ...staff.map((s) => s.department),
      'Front office',
      'Housekeeping',
      'Food & beverage',
      'Maintenance',
    ])
  ).filter(Boolean);

  const openProfile = (s: StaffMember) => {
    setSelected(s);
    setProfile({ role: s.role || 'Team member', phone: s.phone || '', status: s.status });
  };

  const saveProfile = async () => {
    if (!selected) return;
    setProfileSaving(true);
    const res = await mutate({
      action: 'staff_update',
      id: selected.id,
      fullName: selected.full_name,
      email: selected.email,
      role: profile.role,
      phone: profile.phone,
      status: profile.status,
    });
    setProfileSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not update staff profile.');
      return;
    }
    toast(tx('{p1} updated.', { p1: selected.full_name }));
    setSelected(null);
  };

  const invite = async () => {
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    if (!name) {
      toast(tx('Enter the staff member’s name to continue.'));
      return;
    }
    if (!email || !email.includes('@')) {
      toast(tx('Enter a valid work email so we can send the invitation.'));
      return;
    }
    setSaving(true);
    const res = await mutate({
      action: 'staff_create',
      fullName: name,
      email,
      role: 'Team member',
      department: form.department,
      shift: form.shift,
      status: 'invited',
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || 'Could not invite the staff member.');
      return;
    }
    toastInviteResult(toast, { staffName: name, email, result: res });
    setForm({ name: '', email: '', department: departments[0] || 'Front office', shift: 'Morning' });
    setAddOpen(false);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter((s) => {
      if (dept !== 'all' && s.department !== dept) return false;
      if (!q) return true;
      return `${s.full_name} ${s.email} ${s.role}`.toLowerCase().includes(q);
    });
  }, [dept, query]);

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="badge" size={13} /> {' '}{tx('Team')}</>}
        title={tx('Staff')}
        subtitle={tx('Everyone who keeps the property running — roles, shifts and access in one roster.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => setAddOpen(true)}>
            <Plus size={15} aria-hidden /> {' '}{tx('Invite staff')}{' '}</button>
        }
        meta={
          <>
            <span className="sol-stat-line"><span className="sol-dot green" /> {staff.filter((s) => s.status === 'active').length} {' '}{tx('active')}</span>
            <span className="sol-stat-line"><span className="sol-dot amber" /> {staff.filter((s) => s.status === 'invited').length} {' '}{tx('invited')}</span>
            <span className="sol-stat-line">{departments.length} {' '}{tx('departments')}</span>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Team members')} value={staff.length} icon="users" foot={tx('on the roster')} accent />
        <Kpi label={tx('On shift now')} value={staff.filter((s) => s.shift !== 'Off duty').length} icon="clock" foot={tx('across all departments')} />
        <Kpi label={tx('Departments')} value={departments.length} icon="layers" foot={tx('front desk to maintenance')} />
        <Kpi label={tx('Pending invites')} value={staff.filter((s) => s.status === 'invited').length} icon="mail" foot={tx('awaiting acceptance')} />
      </div>

      <Card
        title={tx('Team directory')}
        subtitle={tx('Filter by department to see who is on the floor')}
        action={<SearchInput value={query} onChange={setQuery} placeholder={tx('Search name, role or email…')} />}
      >
        <div className="sol-mt-3">
          <Chips
            value={dept}
            onChange={setDept}
            items={[{ id: 'all', label: tx('All departments') }, ...departments.map((d) => ({ id: d, label: d }))]}
          />
        </div>
        <div className="sol-mt-3">
          {filtered.length ? (
            <div className="sol-card" style={{ boxShadow: 'none' }}>
              <TableWrap>
                <table className="sol-table">
                  <thead>
                    <tr>
                      <Th>{tx('Name')}</Th>
                      <Th>{tx('Role')}</Th>
                      <Th>{tx('Department')}</Th>
                      <Th>{tx('Shift')}</Th>
                      <Th>{tx('Status')}</Th>
                      <Th align="right" width={44} />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((s) => (
                      <tr key={s.id} data-clickable="true" onClick={() => openProfile(s)}>
                        <Td>
                          <div className="sol-person">
                            <Avatar name={s.full_name} />
                            <div className="sol-person-text">
                              <div className="sol-person-name">{s.full_name}</div>
                              <div className="sol-person-sub">{s.email}</div>
                            </div>
                          </div>
                        </Td>
                        <Td>{tx(s.role)}</Td>
                        <Td className="muted">{tx(s.department)}</Td>
                        <Td><Badge tone={s.shift === 'Night' ? 'violet' : s.shift === 'Off duty' ? 'gray' : 'blue'}>{s.shift}</Badge></Td>
                        <Td><StatusBadge status={s.status} /></Td>
                        <Td align="right">
                          <div onClick={(e) => e.stopPropagation()}>
                            <Menu label={tx('{p1} actions', { p1: s.full_name })}>
                              {(close) => (
                                <>
                                  <MenuItem onClick={() => { close(); openProfile(s); }}>{tx('View profile')}</MenuItem>
                                  <MenuItem onClick={() => { close(); mailto(s.email, 'Shift update') ? toast(tx('Email draft opened for {p1}.', { p1: s.full_name })) : toast(tx('No email address for this staff member.')); }}>{tx('Send message')}</MenuItem>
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
            <EmptyState icon="users" title={tx('No staff match')} message={tx('Try a different department or search term.')} />
          )}
        </div>
      </Card>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        width={440}
        title={selected?.full_name || ''}
        subtitle={selected ? `${selected.role} · ${selected.department}` : ''}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setSelected(null)}>{tx('Close')}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={saveProfile} disabled={profileSaving}>
              {profileSaving ? tx('Saving…') : tx('Save changes')}
            </button>
          </>
        }
      >
        {selected ? (
          <>
            <div className="sol-row sol-between">
              <div className="sol-person">
                <Avatar name={selected.full_name} size="lg" />
                <div className="sol-person-text">
                  <div className="sol-person-name">{selected.full_name}</div>
                  <div className="sol-person-sub">{selected.email}</div>
                </div>
              </div>
              <StatusBadge status={selected.status} />
            </div>
            <div className="sol-form-grid sol-mt-3">
              <Field label={tx('Role')}>
                <select className="sol-select" value={profile.role} onChange={(e) => setProfile({ ...profile, role: e.target.value })}>
                  {['Team member', 'Front desk', 'Housekeeping', 'Manager', 'Security', 'Other'].map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
              <Field label={tx('Access')}>
                <select className="sol-select" value={profile.status} onChange={(e) => setProfile({ ...profile, status: e.target.value as StaffMember['status'] })}>
                  <option value="active">{tx('Active')}</option>
                  <option value="invited">{tx('Invited')}</option>
                  <option value="inactive">{tx('Disabled')}</option>
                </select>
              </Field>
              <Field label={tx('Phone')} className="full">
                <input className="sol-input" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
              </Field>
            </div>
            <div className="sol-kv">
              <div className="sol-kv-row"><span>{tx('Department')}</span><strong>{tx(selected.department)}</strong></div>
              <div className="sol-kv-row"><span>{tx('Shift')}</span><strong>{selected.shift}</strong></div>
              {selected.rooms_assigned != null ? (
                <div className="sol-kv-row"><span>{tx('Rooms assigned')}</span><strong>{selected.rooms_assigned}</strong></div>
              ) : null}
            </div>
            <div className="sol-row sol-gap-2 sol-wrap">
              <button type="button" className="sol-btn sol-btn-subtle sol-btn-sm" onClick={() => mailto(selected.email, `Message from ${'your hotel'}`) ? toast(tx('Email draft opened for {p1}.', { p1: selected.full_name })) : toast(tx('No email address for this staff member.'))}>{tx('Send message')}</button>
            </div>
          </>
        ) : null}
      </Sheet>

      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        width={440}
        title={tx('Invite staff')}
        subtitle={tx('They\'ll get an email to join the workspace')}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setAddOpen(false)}>{tx('Cancel')}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={invite}
              disabled={saving}
            >
              {saving ? tx('Sending…') : tx('Send invite')}
            </button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Full name')} className="full">
            <input
              className="sol-input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={tx('e.g. Tolu Ade')}
            />
          </Field>
          <Field label={tx('Email')} className="full">
            <input
              type="email"
              className="sol-input"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder={tx('name@hotel.com')}
            />
          </Field>
          <Field label={tx('Department')}>
            <select
              className="sol-select"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
            >
              {departments.map((d) => <option key={d}>{d}</option>)}
            </select>
          </Field>
          <Field label={tx('Shift')}>
            <select
              className="sol-select"
              value={form.shift}
              onChange={(e) => setForm({ ...form, shift: e.target.value })}
            >
              {['Morning', 'Evening', 'Night'].map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
        </div>
      </Sheet>
    </>
  );
}

/* ── Tasks ────────────────────────────────────────────────────────── */

export function HospitalityTasks({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [tab, setTab] = useState<'today' | 'upcoming' | 'done'>('today');
  const [selected, setSelected] = useState<HotelTask | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    room: '',
    assignee: staff[0]?.full_name || '',
    priority: 'medium',
    due: 'Today · 12:00',
    group: 'today',
  });

  const rows = tasks.filter((t) => (tab === 'done' ? t.done : t.group === tab && !t.done));
  const openCount = tasks.filter((t) => !t.done).length;
  const urgent = tasks.filter((t) => t.priority === 'urgent' && !t.done).length;

  const toggle = async (task: HotelTask) => {
    const next = !task.done;
    const res = await mutate({
      action: 'record_update',
      id: task.id,
      status: next ? 'done' : 'open',
      meta: { done: next },
    });
    if (!res.ok) {
      toast(res.error || 'Could not update the task.');
      return;
    }
    toast(next ? 'Task completed.' : 'Task reopened.');
    setSelected(null);
  };

  const createTask = async () => {
    if (!form.title.trim()) {
      toast(tx('Give the task a title to continue.'));
      return;
    }
    const res = await mutate({
      action: 'record_create',
      module: 'tasks',
      title: form.title.trim(),
      status: 'open',
      meta: {
        room: form.room.trim() || undefined,
        assignee: form.assignee,
        priority: form.priority,
        due: form.due,
        group: form.group,
      },
    });
    if (!res.ok) {
      toast(res.error || 'Could not create the task.');
      return;
    }
    toast(tx('{p1} added to {p2}.', { p1: form.title.trim(), p2: form.group === 'today' ? 'today' : 'upcoming' }));
    setForm({ ...form, title: '', room: '' });
    setCreateOpen(false);
  };

  return (
    <>
      <PageHeader
        eyebrow={<><Icon name="checklist" size={13} /> {' '}{tx('Operations')}</>}
        title={tx('Tasks')}
        subtitle={tx('Everything the team needs to action today — assigned, prioritised and visible to all.')}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={15} aria-hidden /> {' '}{tx('New task')}{' '}</button>
        }
        meta={
          <>
            <span className="sol-stat-line"><span className="sol-dot amber" /> {openCount} {' '}{tx('open')}</span>
            <span className="sol-stat-line"><span className="sol-dot red" /> {urgent} {' '}{tx('urgent')}</span>
            <span className="sol-stat-line"><span className="sol-dot green" /> {tasks.filter((t) => t.done).length} {' '}{tx('completed')}</span>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Open tasks')} value={openCount} icon="checklist" foot={tx('across the property')} accent />
        <Kpi label={tx('Urgent')} value={urgent} icon="bell" foot={tx('needs attention now')} />
        <Kpi label={tx('Due today')} value={tasks.filter((t) => t.group === 'today' && !t.done).length} icon="clock" foot={tx('before close')} />
        <Kpi label={tx('Completed')} value={tasks.filter((t) => t.done).length} icon="checkCircle" delta={tx('On track')} deltaDir="up" foot={tx('today')} />
      </div>

      <Card
        title={tx('Task list')}
        subtitle={tx('Check items off as they are finished')}
        action={
          <Tabs<'today' | 'upcoming' | 'done'>
            value={tab}
            onChange={setTab}
            items={[
              { id: 'today', label: tx('Today') },
              { id: 'upcoming', label: tx('Upcoming') },
              { id: 'done', label: tx('Done') },
            ]}
          />
        }
        flush
      >
        {rows.length ? (
          <div>
            {rows.map((t) => (
              <div key={t.id} className="sol-check-row" data-done={t.done ? 'true' : 'false'}>
                <button
                  type="button"
                  className="sol-check"
                  role="checkbox"
                  aria-checked={Boolean(t.done)}
                  aria-label={tx('Mark {p1} complete', { p1: t.title })}
                  onClick={() => toggle(t)}
                >
                  <Check size={13} aria-hidden />
                </button>
                <div className="sol-grow" onClick={() => setSelected(t)} style={{ cursor: 'pointer' }}>
                  <div className="sol-check-title">{tx(t.title)}</div>
                  <div className="sol-check-sub">
                    {t.room ? tx('Room {p1} ·', { p1: t.room }) : ''}{t.assignee} · {t.due}
                  </div>
                </div>
                <Badge tone={t.priority === 'urgent' ? 'red' : t.priority === 'high' ? 'amber' : t.priority === 'medium' ? 'blue' : 'gray'}>
                  {tx(t.priority)}
                </Badge>
                <Avatar name={t.assignee} size="sm" />
              </div>
            ))}
          </div>
        ) : (
          <div className="sol-card-body">
            <EmptyState
              icon="checkCircle"
              title={tab === 'done' ? 'Nothing completed yet' : 'All clear'}
              message={tab === 'done' ? 'Finished tasks will appear here.' : 'No open tasks in this group.'}
            />
          </div>
        )}
      </Card>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        width={420}
        title={selected?.title || ''}
        subtitle={selected ? `${selected.assignee} · ${selected.due}` : ''}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-ghost" onClick={() => setSelected(null)}>{tx('Close')}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => { if (selected) toggle(selected); setSelected(null); }}>
              <Check size={15} /> {selected && selected.done ? tx('Reopen task') : tx('Complete task')}
            </button>
          </>
        }
      >
        {selected ? (
          <>
            <div className="sol-row sol-between">
              <Badge tone={selected.priority === 'urgent' ? 'red' : selected.priority === 'high' ? 'amber' : 'blue'}>
                {tx(selected.priority)} {' '}{tx('priority')}{' '}</Badge>
              <span className="sol-small sol-muted">{selected.group === 'today' ? tx('Today') : tx('Upcoming')}</span>
            </div>
            <div className="sol-kv">
              <div className="sol-kv-row"><span>{tx('Assigned to')}</span><strong>{selected.assignee}</strong></div>
              <div className="sol-kv-row"><span>{tx('Due')}</span><strong>{selected.due}</strong></div>
              {selected.room ? <div className="sol-kv-row"><span>{tx('Room')}</span><strong>{selected.room}</strong></div> : null}
              <div className="sol-kv-row"><span>{tx('Status')}</span><strong>{selected.done ? tx('Completed') : tx('Open')}</strong></div>
            </div>
            <div className="sol-row sol-gap-2 sol-wrap">
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={async () => {
                  if (!selected) return;
                  const next = staff.find((s) => s.full_name !== selected.assignee) || staff[0];
                  if (!next) { toast(tx('No staff available to reassign.')); return; }
                  const res = await mutate({ action: 'record_update', module: 'tasks', id: selected.id, meta: { assignee: next.full_name } });
                  if (!res.ok) { toast(res.error || 'Could not reassign task.'); return; }
                  toast(tx('Task reassigned to {p1}.', { p1: next.full_name }));
                  setSelected(null);
                }}
              >{tx('Reassign')}</button>
              <button
                type="button"
                className="sol-btn sol-btn-ghost sol-btn-sm"
                onClick={async () => {
                  if (!selected) return;
                  const due = window.prompt(tx('New due time/date'), selected.due || '');
                  if (!due) return;
                  const res = await mutate({ action: 'record_update', module: 'tasks', id: selected.id, meta: { due: due.trim() } });
                  if (!res.ok) { toast(res.error || 'Could not update due date.'); return; }
                  toast(tx('Due date updated.'));
                  setSelected(null);
                }}
              >{tx('Change due date')}</button>
            </div>
          </>
        ) : null}
      </Sheet>

      <Sheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tx('New task')}
        subtitle={tx('Add an operational item to today\'s or the upcoming list.')}
        width={440}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setCreateOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={createTask}>
              <Plus size={15} /> {' '}{tx('Create task')}{' '}</button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Task')} className="full">
            <input
              className="sol-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={tx('e.g. Restock minibar on floor 3')}
            />
          </Field>
          <Field label={tx('Room (optional)')}>
            <input
              className="sol-input"
              value={form.room}
              onChange={(e) => setForm({ ...form, room: e.target.value })}
              placeholder="e.g. 204"
            />
          </Field>
          <Field label={tx('Assignee')}>
            <select
              className="sol-select"
              value={form.assignee}
              onChange={(e) => setForm({ ...form, assignee: e.target.value })}
            >
              {staff.map((s) => (
                <option key={s.id} value={s.full_name}>
                  {s.full_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Priority')}>
            <select
              className="sol-select"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              <option value="low">{tx('Low')}</option>
              <option value="medium">{tx('Medium')}</option>
              <option value="high">{tx('High')}</option>
              <option value="urgent">{tx('Urgent')}</option>
            </select>
          </Field>
          <Field label={tx('Due')}>
            <input
              className="sol-input"
              value={form.due}
              onChange={(e) => setForm({ ...form, due: e.target.value })}
            />
          </Field>
          <Field label={tx('List')}>
            <select
              className="sol-select"
              value={form.group}
              onChange={(e) => setForm({ ...form, group: e.target.value })}
            >
              <option value="today">{tx('Today')}</option>
              <option value="upcoming">{tx('Upcoming')}</option>
            </select>
          </Field>
        </div>
      </Sheet>
    </>
  );
}
