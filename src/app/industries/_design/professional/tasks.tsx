'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Download, LayoutGrid, List, Plus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Card,
  Chips,
  Field,
  Kpi,
  PageHeader,
  SearchInput,
  Sheet,
  StatusBadge,
  TableWrap,
  Tag,
  Td,
  Th,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { addDays, fmtDate, todayISO } from '../format';
import { projects, tasks, team } from './mock';
import type { ProTask, ProTaskStatus, TaskPriority } from '../types';
import { useSolutionsLive } from '../live';
import { downloadCsv } from '../action-helpers';

type View = 'board' | 'list';
type Filter = 'all' | 'today' | 'week' | 'overdue' | 'urgent' | 'done';

const COLUMNS: { id: ProTaskStatus; label: string }[] = [
  { id: 'todo', label: 'To do' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'review', label: 'In review' },
  { id: 'done', label: 'Done' },
];

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All open' },
  { id: 'today', label: 'Due today' },
  { id: 'week', label: 'This week' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'done', label: 'Completed' },
];

const emptyForm = {
  title: '',
  project: projects[0]?.id || '',
  assignee: team[0]?.full_name || '',
  priority: 'medium' as TaskPriority,
  due: addDays(todayISO(), 3),
  estimate: '4',
};

export function ProfessionalTasks() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const today = todayISO();
  const weekEnd = addDays(today, 7);
  const [view, setView] = useState<View>('board');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ProTask | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const matchesFilter = (t: ProTask, f: Filter) => {
    if (f === 'all') return t.status !== 'done';
    if (f === 'done') return t.status === 'done';
    if (f === 'today') return t.status !== 'done' && t.due === today;
    if (f === 'week') return t.status !== 'done' && t.due >= today && t.due <= weekEnd;
    if (f === 'overdue') return t.status !== 'done' && t.due < today;
    if (f === 'urgent') return t.status !== 'done' && t.priority === 'urgent';
    return true;
  };

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks
      .filter((t) => matchesFilter(t, filter))
      .filter((t) =>
        q
          ? t.title.toLowerCase().includes(q) ||
            t.project_name.toLowerCase().includes(q) ||
            t.assignee.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => a.due.localeCompare(b.due));
  }, [filter, query]);

  const open = tasks.filter((t) => t.status !== 'done');
  const overdue = open.filter((t) => t.due < today);
  const create = async () => {
    if (!form.title.trim()) {
      toast(tx('Give the task a title to continue.'));
      return;
    }
    const project = projects.find((p) => p.id === form.project);
    const res = await mutate({
      action: 'task_create',
      title: form.title.trim(),
      clientName: project?.client_name,
      assignee: form.assignee,
      priority: form.priority,
      dueDate: form.due,
      status: 'todo',
    });
    if (!res.ok) {
      toast(res.error || 'Could not create the task.');
      return;
    }
    toast(tx('{p1} assigned to {p2}.', { p1: form.title.trim(), p2: form.assignee }));
    setCreateOpen(false);
    setForm({ ...emptyForm, title: '' });
  };

  const updateStatus = async (task: ProTask, status: ProTaskStatus, message: string) => {
    const res = await mutate({ action: 'task_update', id: task.id, status });
    if (!res.ok) {
      toast(res.error || 'Could not update the task.');
      return;
    }
    toast(message);
    setSelected(null);
  };

  const card = (t: ProTask) => {
    const late = t.status !== 'done' && t.due < today;
    return (
      <button
        key={t.id}
        type="button"
        className="sol-board-card"
        style={{ textAlign: 'start', cursor: 'pointer' }}
        onClick={() => setSelected(t)}
      >
        <div className="sol-board-card-top">
          <StatusBadge status={t.priority} />
          <span className="sol-small sol-muted">{t.estimate}{tx('h')}</span>
        </div>
        <strong>{tx(t.title)}</strong>
        <div className="sol-board-desc">{t.project_name}</div>
        <div className="sol-row sol-gap-2 sol-wrap">
          {t.labels.map((l) => (
            <Tag key={l}>{l}</Tag>
          ))}
        </div>
        <div className="sol-board-foot">
          <span className="sol-row sol-gap-2">
            <Avatar name={t.assignee} size="sm" />
            <span className="sol-small sol-muted">{t.assignee.split(' ')[0]}</span>
          </span>
          <span
            className="sol-small"
            style={{ color: late ? 'var(--sol-red)' : undefined, fontWeight: 700 }}
          >
            {late ? tx('Overdue') : fmtDate(t.due)}
          </span>
        </div>
      </button>
    );
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="checklist" size={13} /> {' '}{tx('Delivery')}{' '}</>
        }
        title={tx('Tasks')}
        subtitle={tx('Everything assigned across the studio, grouped by where it sits in the workflow.')}
        meta={
          <>
            <Badge tone="accent" dot>
              {open.length} {' '}{tx('open')}{' '}</Badge>
            <span className="sol-small sol-muted">
              {overdue.length} {' '}{tx('overdue ·')}{' '}{open.filter((t) => t.priority === 'urgent').length} {' '}{tx('urgent')}{' '}</span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="sol-btn sol-btn-subtle"
              onClick={() => { downloadCsv('tasks.csv', list); toast(tx('Task list exported as CSV.')); }}
            >
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => setCreateOpen(true)}
            >
              <Plus size={15} aria-hidden /> {' '}{tx('New task')}{' '}</button>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Open tasks')} value={open.length} icon="checklist" foot={tx('Across every project')} accent />
        <Kpi
          label={tx('Due today')}
          value={open.filter((t) => t.due === today).length}
          icon="calendar"
          foot={tx('{p1} more this week', { p1: open.filter((t) => t.due > today && t.due <= weekEnd).length })}
        />
        <Kpi label={tx('In review')} value={tasks.filter((t) => t.status === 'review').length} icon="checkCircle" foot={tx('Waiting on sign-off')} />
        <Kpi
          label={tx('Overdue')}
          value={overdue.length}
          icon="clock"
          delta={overdue.length ? 'Needs attention' : 'All clear'}
          deltaDir={overdue.length ? 'down' : 'flat'}
          foot={tx('Past the due date')}
        />
      </div>

      <Card flush className="sol-mt-4">
        <div className="sol-card-body" style={{ paddingBottom: 0 }}>
          <div className="sol-toolbar">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={tx('Search tasks, projects or people…')}
              ariaLabel="Search tasks"
            />
            <div className="sol-toolbar-spacer" />
            <div className="sol-seg">
              <button
                type="button"
                className={view === 'board' ? 'active' : ''}
                onClick={() => setView('board')}
                aria-pressed={view === 'board'}
              >
                <LayoutGrid size={14} aria-hidden /> {' '}{tx('Board')}{' '}</button>
              <button
                type="button"
                className={view === 'list' ? 'active' : ''}
                onClick={() => setView('list')}
                aria-pressed={view === 'list'}
              >
                <List size={14} aria-hidden /> {' '}{tx('List')}{' '}</button>
            </div>
          </div>
          <div className="sol-mt-3">
            <Chips
              items={FILTERS.map((f) => ({
                ...f,
                count: tasks.filter((t) => matchesFilter(t, f.id)).length,
              }))}
              value={filter}
              onChange={setFilter}
            />
          </div>
        </div>

        {view === 'board' ? (
          <div className="sol-card-body">
            <div className="sol-board">
              {COLUMNS.map((col) => {
                const items = list.filter((t) => t.status === col.id);
                return (
                  <div key={col.id} className="sol-board-col">
                    <div className="sol-board-head">
                      <span>{tx(col.label)}</span>
                      <span className="sol-board-count">{items.length}</span>
                    </div>
                    {items.map(card)}
                    {!items.length ? (
                      <div className="sol-small sol-muted" style={{ padding: '10px 4px' }}>
                        {tx('Nothing here right now.')}{' '}</div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <TableWrap>
            <table className="sol-table">
              <thead>
                <tr>
                  <Th>{tx('Task')}</Th>
                  <Th>{tx('Project')}</Th>
                  <Th>{tx('Assignee')}</Th>
                  <Th>{tx('Due')}</Th>
                  <Th>{tx('Priority')}</Th>
                  <Th>{tx('Status')}</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} data-clickable="true" onClick={() => setSelected(t)}>
                    <Td>
                      <div className="sol-list-title">{tx(t.title)}</div>
                      <div className="sol-list-sub">{t.labels.join(' · ')}</div>
                    </Td>
                    <Td className="muted">{t.project_name}</Td>
                    <Td>
                      <div className="sol-row sol-gap-2">
                        <Avatar name={t.assignee} size="sm" />
                        <span className="sol-small">{t.assignee}</span>
                      </div>
                    </Td>
                    <Td className={t.status !== 'done' && t.due < today ? 'strong' : 'muted'}>
                      {fmtDate(t.due)}
                    </Td>
                    <Td>
                      <StatusBadge status={t.priority} />
                    </Td>
                    <Td>
                      <StatusBadge status={t.status} />
                    </Td>
                  </tr>
                ))}
                {!list.length ? (
                  <tr>
                    <Td colSpan={6}>
                      <div className="sol-empty">
                        <span className="sol-empty-icon">
                          <Icon name="checklist" size={20} />
                        </span>
                        <h4>{tx('No tasks match this view')}</h4>
                        <p>{tx('Try a different search or filter.')}</p>
                      </div>
                    </Td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Sheet
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.title || 'Task'}
        subtitle={selected ? `${selected.project_name} · ${selected.client_name}` : undefined}
        width={480}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() =>
                selected &&
                updateStatus(selected, 'done', `${selected.title} marked complete.`)
              }
            >
              <Icon name="checkCircle" size={15} /> {' '}{tx('Mark complete')}{' '}</button>
          </>
        }
      >
        {selected ? (
          <div className="sol-stack-3">
            <div className="sol-row sol-between">
              <div className="sol-row sol-gap-2 sol-wrap">
                <StatusBadge status={selected.status} />
                <StatusBadge status={selected.priority} />
              </div>
              <span className="sol-small sol-muted">{selected.estimate}{tx('h estimate')}</span>
            </div>

            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('Project')}</span>
                <strong>{selected.project_name}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Client')}</span>
                <strong>{selected.client_name}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Assignee')}</span>
                <strong>{selected.assignee}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Due')}</span>
                <strong>{fmtDate(selected.due, { year: true })}</strong>
              </div>
            </div>

            <div>
              <div className="sol-label">{tx('Labels')}</div>
              <div className="sol-row sol-gap-2 sol-wrap sol-mt-2">
                {selected.labels.map((l) => (
                  <Tag key={l}>{l}</Tag>
                ))}
              </div>
            </div>

            <div>
              <div className="sol-label">{tx('Notes')}</div>
              <p className="sol-small sol-muted sol-mt-2" style={{ lineHeight: 1.6 }}>
                {selected.description ||
                  tx('No notes yet. Use the activity feed below to add context, link files or @mention a teammate.')}
              </p>
            </div>

            <div className="sol-row sol-gap-2 sol-wrap">
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={() =>
                  updateStatus(selected, 'in_progress', `${selected.title} moved to in progress.`)
                }
              >
                <Icon name="layers" size={14} /> {' '}{tx('Start task')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={async () => {
                  const assignee = window.prompt(tx('Reassign to'), selected.assignee || '');
                  if (!assignee) return;
                  const res = await mutate({ action: 'task_update', id: selected.id, assignee: assignee.trim() });
                  if (!res.ok) { toast(res.error || 'Could not reassign task.'); return; }
                  toast(tx('Task reassigned to {p1}.', { p1: assignee.trim() }));
                  setSelected(null);
                }}
              >
                <Icon name="user" size={14} /> {' '}{tx('Reassign')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-ghost sol-btn-sm"
                onClick={() => {
                  toast(tx('{p1} archived.', { p1: selected.title }));
                  setSelected(null);
                }}
              >
                {tx('Archive')}{' '}</button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tx('Create a task')}
        subtitle={tx('Assign the work and set a realistic due date.')}
        width={500}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setCreateOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={create}>
              <Icon name="plus" size={15} /> {' '}{tx('Create task')}{' '}</button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Task title')} className="full">
            <input
              className="sol-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={tx('e.g. Finalise packaging print files')}
            />
          </Field>
          <Field label={tx('Project')} className="full">
            <select
              className="sol-select"
              value={form.project}
              onChange={(e) => setForm({ ...form, project: e.target.value })}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {tx(p.name)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('Assignee')}>
            <select
              className="sol-select"
              value={form.assignee}
              onChange={(e) => setForm({ ...form, assignee: e.target.value })}
            >
              {team.map((m) => (
                <option key={m.id}>{m.full_name}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('Priority')}>
            <select
              className="sol-select"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
            >
              <option value="low">{tx('Low')}</option>
              <option value="medium">{tx('Medium')}</option>
              <option value="high">{tx('High')}</option>
              <option value="urgent">{tx('Urgent')}</option>
            </select>
          </Field>
          <Field label={tx('Due date')}>
            <input
              type="date"
              className="sol-input"
              value={form.due}
              onChange={(e) => setForm({ ...form, due: e.target.value })}
            />
          </Field>
          <Field label={tx('Estimate (hours)')}>
            <input
              type="number"
              min={0}
              className="sol-input"
              value={form.estimate}
              onChange={(e) => setForm({ ...form, estimate: e.target.value })}
            />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
