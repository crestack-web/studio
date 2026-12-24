'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useId, useMemo, useState } from 'react';
import {
  Badge,
  Chips,
  EmptyState,
  Field,
  PageHeader,
  Progress,
  SearchInput,
  Sheet,
  StatusBadge,
  TableWrap,
  Td,
  Th,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { fmtDate, money } from '../format';
import { useSolutionsLive } from '../live';
import { toastInviteResult } from '../invite-feedback';
import type { AgriRecord } from './mock';

export type ResourceFieldType = 'text' | 'number' | 'date' | 'select';

export type ResourceField = {
  key: string;
  label: string;
  placeholder?: string;
  type?: ResourceFieldType;
  options?: string[];
  hint?: string;
};

export type ResourceColumn = {
  key: string;
  label: string;
  kind?: 'text' | 'money' | 'date' | 'status' | 'badge' | 'progress';
  align?: 'right';
  suffix?: string;
};

export type ResourceConfig = {
  module: string;
  singular: string;
  plural: string;
  icon: string;
  description: string;
  fields: ResourceField[];
  columns: ResourceColumn[];
  statusOptions: string[];
  statusLabels?: Record<string, string>;
  /** Meta key shown as a subtitle beneath the primary title cell. */
  primarySub?: string;
  /** Field key used for the create form's title (defaults to `title`). */
  titleKey?: string;
  /** Field key used for the create form's monetary amount (defaults to `amount`). */
  amountKey?: string;
  /** Meta key promoted to the record's `occurred_at`. */
  dateKey?: string;
  /** Extra meta keys searched by the search box. */
  searchKeys?: string[];
  /** Returns the next status for the row action, or null when it has no next step. */
  nextStatus?: (row: AgriRecord) => string | null;
  /** Sends a workspace invitation email after a record with an email meta key is created. */
  invite?: {
    emailKey: string;
    nameKey?: string;
  };
};

function nextInList(current: string, options: string[]): string {
  const index = options.indexOf(current);
  return options[(index + 1) % options.length] ?? options[0] ?? '';
}

function cellValue(row: AgriRecord, col: ResourceColumn): unknown {
  if (col.kind === 'status') return row.status;
  if (col.key === 'title') return row.title;
  if (col.key === 'amount') return row.amount;
  if (col.key === 'occurred_at') return row.occurred_at;
  return row.meta?.[col.key];
}

/**
 * Generic, config-driven table screen shared by every agriculture module.
 * It keeps the create/update flows identical while each screen supplies its
 * own domain vocabulary, fields and columns.
 */
export function ResourceScreen({ config, rows }: { config: ResourceConfig; rows: AgriRecord[] }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate, version } = useSolutionsLive();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const uid = useId().replace(/:/g, '');

  const formFields = useMemo<ResourceField[]>(() => {
    const base = config.fields.filter((field) => field.key !== 'status');
    return config.statusOptions.length
      ? [...base, { key: 'status', label: tx('Status'), type: 'select', options: config.statusOptions }]
      : base;
  }, [config]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const keys = config.searchKeys ?? [];
    return rows
      .filter((row) => (status === 'all' ? true : row.status === status))
      .filter((row) => {
        if (!q) return true;
        const haystack = [row.title, row.status, ...keys.map((key) => String(row.meta?.[key] ?? ''))]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    // `version` changes after every live reload, refreshing rows mutated in place.
  }, [rows, query, status, config, version]);

  const chips = [
    { id: 'all', label: tx('All'), count: rows.length },
    ...config.statusOptions.map((option) => ({
      id: option,
      label: config.statusLabels?.[option] ?? option.replace(/_/g, ' '),
      count: rows.filter((row) => row.status === option).length,
    })),
  ];

  const openCreate = () => {
    const initial: Record<string, string> = {};
    for (const field of formFields) {
      initial[field.key] = field.type === 'select' ? (field.options?.[0] ?? '') : '';
    }
    setValues(initial);
    setNotes('');
    setOpen(true);
  };

  const setValue = (key: string, value: string) => setValues((prev) => ({ ...prev, [key]: value }));

  const create = async () => {
    const titleKey = config.titleKey ?? 'title';
    const amountKey = config.amountKey ?? 'amount';
    const title = String(values[titleKey] ?? '').trim();
    if (!title) {
      toast(tx('Enter a {p1} name.', { p1: tx(config.singular) }));
      return;
    }
    const inviteEmail = config.invite
      ? String(values[config.invite.emailKey] ?? '').trim().toLowerCase()
      : '';
    if (config.invite && (!inviteEmail || !inviteEmail.includes('@'))) {
      toast(tx('Enter a valid email to invite this {p1}.', { p1: tx(config.singular) }));
      return;
    }
    const meta: Record<string, any> = {};
    for (const field of formFields) {
      if (field.key === titleKey || field.key === amountKey || field.key === 'status') continue;
      const raw = String(values[field.key] ?? '').trim();
      if (!raw) continue;
      meta[field.key] = field.type === 'number' ? Number(raw) || 0 : raw;
    }
    const occurredAt = config.dateKey ? String(values[config.dateKey] ?? '') : '';
    setSaving(true);
    const res = await mutate({
      action: 'record_create',
      module: config.module,
      title,
      status: String(values.status ?? config.statusOptions[0] ?? ''),
      amount: Number(values[amountKey] ?? 0) || 0,
      notes: notes.trim() || undefined,
      meta,
      ...(occurredAt ? { occurred_at: occurredAt } : {}),
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || tx('Could not add the {p1}.', { p1: tx(config.singular) }));
      return;
    }
    if (config.invite) {
      toastInviteResult(toast, {
        staffName: String(values[config.invite.nameKey || titleKey] ?? title).trim() || config.singular,
        email: inviteEmail,
        result: res,
      });
    } else {
      toast(tx('{p1} added.', { p1: tx(config.singular) }));
    }
    setOpen(false);
  };

  const advance = async (row: AgriRecord) => {
    const next = config.nextStatus?.(row) ?? nextInList(row.status, config.statusOptions);
    if (!next) {
      toast(tx('No next status available for this {p1}.', { p1: tx(config.singular) }));
      return;
    }
    const res = await mutate({ action: 'record_update', id: row.id, status: next });
    if (!res.ok) {
      // Seed ids are not live UUIDs, so the API can reject this — surface it, never crash.
      toast(res.error || tx('Could not update the {p1}.', { p1: tx(config.singular) }));
      return;
    }
    const label = config.statusLabels?.[next] ?? next.replace(/_/g, ' ');
    toast(tx('{p1} moved to {p2}.', { p1: tx(config.singular), p2: tx(label) }));
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name={config.icon} size={13} /> {tx(config.plural)}
          </>
        }
        title={config.plural}
        subtitle={config.description}
        meta={<span className="sol-small sol-muted">{rows.length} {' '}{tx('records in the current season')}</span>}
        actions={
          <button type="button" className="sol-btn sol-btn-primary" onClick={openCreate}>
            <Icon name="plus" size={15} /> {tx('Add {p1}', { p1: tx(config.singular) })}
          </button>
        }
      />

      <section className="sol-card sol-mt-3">
        <div className="sol-card-body" style={{ paddingBottom: 0 }}>
          <div className="sol-toolbar">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={tx('Search {p1}…', { p1: tx(config.plural).toLowerCase() })}
              ariaLabel={tx('Search {p1}', { p1: tx(config.plural).toLowerCase() })}
            />
            <div className="sol-toolbar-spacer" />
            <Chips items={chips} value={status} onChange={setStatus} />
          </div>
        </div>

        <TableWrap>
          <table className="sol-table">
            <thead>
              <tr>
                {config.columns.map((col) => (
                  <Th key={col.key} align={col.align}>
                    {tx(col.label)}
                  </Th>
                ))}
                <Th align="right">{tx('Action')}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((row) => (
                <tr key={row.id}>
                  {config.columns.map((col, index) => {
                    const raw = cellValue(row, col);
                    if (index === 0) {
                      return (
                        <Td key={col.key}>
                          <div className="sol-list-title">{tx(row.title)}</div>
                          {config.primarySub ? (
                            <div className="sol-list-sub">{tx(String(row.meta?.[config.primarySub] ?? ''))}</div>
                          ) : null}
                        </Td>
                      );
                    }
                    if (col.kind === 'status') {
                      return (
                        <Td key={col.key}>
                          <StatusBadge status={String(raw ?? '')} label={config.statusLabels?.[String(raw ?? '')]} />
                        </Td>
                      );
                    }
                    if (col.kind === 'money') {
                      return (
                        <Td key={col.key} align={col.align ?? 'right'} className="num">
                          {money(Number(raw) || 0)}
                        </Td>
                      );
                    }
                    if (col.kind === 'date') {
                      return (
                        <Td key={col.key}>
                          {raw ? fmtDate(String(raw)) : '—'}
                        </Td>
                      );
                    }
                    if (col.kind === 'badge') {
                      return (
                        <Td key={col.key}>
                          <Badge tone="blue">{String(raw ?? '—')}</Badge>
                        </Td>
                      );
                    }
                    if (col.kind === 'progress') {
                      const pct = Math.max(0, Math.min(100, Number(raw) || 0));
                      return (
                        <Td key={col.key}>
                          <div className="sol-meter-row">
                            <span className="sol-meter-main">
                              <Progress value={pct} label={tx('{p1} for {p2}', { p1: tx(col.label), p2: row.title })} />
                            </span>
                            <small className="sol-num">{Math.round(pct)}{col.suffix ?? '%'}</small>
                          </div>
                        </Td>
                      );
                    }
                    return (
                      <Td key={col.key} align={col.align}>
                        {raw == null || raw === '' ? '—' : `${String(raw)}${col.suffix ?? ''}`}
                      </Td>
                    );
                  })}
                  <Td align="right">
                    <button
                      type="button"
                      className="sol-btn sol-btn-ghost sol-btn-sm"
                      aria-label={tx('Advance {p1}: {p2}', { p1: tx(config.singular), p2: row.title })}
                      title={tx('Advance {p1}', { p1: tx(config.singular) })}
                      onClick={() => void advance(row)}
                    >
                      {tx('Advance')}{' '}</button>
                  </Td>
                </tr>
              ))}
              {!list.length ? (
                <tr>
                  <Td colSpan={config.columns.length + 1}>
                    <EmptyState
                      icon={config.icon}
                      title={tx('No {p1} found', { p1: tx(config.plural).toLowerCase() })}
                      message={tx('Try another search or status, or add a new record.')}
                    />
                  </Td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </TableWrap>
      </section>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={tx('Add {p1}', { p1: tx(config.singular) })}
        subtitle={tx('Record a new entry in {p1}.', { p1: tx(config.plural).toLowerCase() })}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={() => void create()} disabled={saving}>
              {saving ? tx('Saving…') : tx('Add {p1}', { p1: tx(config.singular) })}
            </button>
          </>
        }
      >
        <div className="sol-form-grid">
          {formFields.map((field) => {
            const inputId = `${uid}-${field.key}`;
            return (
              <Field key={field.key} label={field.label} htmlFor={inputId} hint={field.hint}>
                {field.type === 'select' ? (
                  <select
                    id={inputId}
                    className="sol-input"
                    value={values[field.key] ?? ''}
                    onChange={(event) => setValue(field.key, event.target.value)}
                  >
                    {(field.options ?? []).map((option) => (
                      <option key={option} value={option}>
                        {tx(config.statusLabels?.[option] ?? option.replace(/_/g, ' '))}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={inputId}
                    className="sol-input"
                    type={field.type ?? 'text'}
                    placeholder={field.placeholder ? tx(field.placeholder) : undefined}
                    value={values[field.key] ?? ''}
                    onChange={(event) => setValue(field.key, event.target.value)}
                  />
                )}
              </Field>
            );
          })}
          <Field label={tx('Notes (optional)')} htmlFor={`${uid}-notes`}>
            <textarea
              id={`${uid}-notes`}
              className="sol-textarea"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
