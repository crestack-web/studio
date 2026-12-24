'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, Mail, Plus } from 'lucide-react';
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
  Td,
  Th,
  useToast,
} from '../primitives';
import { Icon } from '../icons';
import { compactMoney, fmtDate, money } from '../format';
import { clients, invoices, projects } from './mock';
import { useSolutionsLive } from '../live';
import type { Client, ClientStatus } from '../types';
import { downloadCsv } from '../action-helpers';

type Filter = 'all' | ClientStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'closed', label: 'Closed' },
];

const INDUSTRIES = [
  'Financial services',
  'Consumer goods',
  'Energy',
  'Logistics',
  'Hospitality',
  'Healthcare',
  'Mobility',
  'Education',
  'Media',
  'Technology',
];

const emptyForm = {
  company: '',
  name: '',
  email: '',
  phone: '',
  industry: INDUSTRIES[0],
  status: 'active' as ClientStatus,
  retainer: '500000',
};

function outstandingFor(clientId: string) {
  return invoices
    .filter((i) => i.client_id === clientId && (i.status === 'sent' || i.status === 'overdue'))
    .reduce((sum, i) => sum + Math.max(0, i.amount - i.paid), 0);
}

export function ProfessionalClients({ hrefFor }: { hrefFor: (s: string) => string }) {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Client | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clients
      .filter((c) => (filter === 'all' ? true : c.status === filter))
      .filter((c) =>
        q
          ? c.company.toLowerCase().includes(q) ||
            c.name.toLowerCase().includes(q) ||
            c.industry.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => b.billed - a.billed);
  }, [filter, query]);

  const active = clients.filter((c) => c.status === 'active');
  const retainerTotal = active.reduce((s, c) => s + c.retainer, 0);
  const outstanding = clients.reduce((s, c) => s + outstandingFor(c.id), 0);
  const billed = clients.reduce((s, c) => s + c.billed, 0);

  const clientProjects = selected
    ? projects.filter((p) => p.client_id === selected.id)
    : [];

  const create = async () => {
    if (!form.company.trim() || !form.name.trim()) {
      toast(tx('Add the company and a contact name to continue.'));
      return;
    }
    const res = await mutate({
      action: 'client_create',
      name: form.name.trim(),
      company: form.company.trim(),
      email: form.email.trim() || undefined,
      phone: form.phone.trim() || undefined,
      industry: form.industry,
      retainer: Number(form.retainer) || 0,
      status: form.status,
    });
    if (!res.ok) {
      toast(res.error || 'Could not add the client.');
      return;
    }
    toast(tx('{p1} added as a client.', { p1: form.company.trim() }));
    setForm(emptyForm);
    setCreateOpen(false);
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Icon name="users" size={13} /> {' '}{tx('Client relationships')}{' '}</>
        }
        title={tx('Clients')}
        subtitle={tx('Every client on the books — retainers, active engagements and what they owe.')}
        meta={
          <>
            <Badge tone="accent" dot>
              {active.length} {' '}{tx('active')}{' '}</Badge>
            <span className="sol-small sol-muted">
              {compactMoney(retainerTotal)} {' '}{tx('in monthly retainers')}{' '}</span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="sol-btn sol-btn-subtle"
              onClick={() => { downloadCsv('clients.csv', list); toast(tx('Client list exported as CSV.')); }}
            >
              <Download size={15} aria-hidden /> {' '}{tx('Export')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => setCreateOpen(true)}
            >
              <Plus size={15} aria-hidden /> {' '}{tx('Add client')}{' '}</button>
          </>
        }
      />

      <div className="sol-kpis">
        <Kpi
          label={tx('Active clients')}
          value={active.length}
          icon="users"
          foot={tx('{p1} total accounts', { p1: clients.length })}
          accent
        />
        <Kpi
          label={tx('Monthly retainers')}
          value={compactMoney(retainerTotal)}
          icon="wallet"
          foot={tx('Recurring revenue')}
        />
        <Kpi
          label={tx('Billed to date')}
          value={compactMoney(billed)}
          icon="trend"
          foot={tx('Across all engagements')}
        />
        <Kpi
          label={tx('Outstanding')}
          value={compactMoney(outstanding)}
          icon="receipt"
          delta={tx('{p1} owing', { p1: clients.filter((c) => outstandingFor(c.id) > 0).length })}
          deltaDir="down"
          foot={tx('Awaiting collection')}
        />
      </div>

      <Card flush>
        <div className="sol-card-body" style={{ paddingBottom: 0 }}>
          <div className="sol-toolbar">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={tx('Search clients, contacts or industries…')}
              ariaLabel="Search clients"
            />
            <div className="sol-toolbar-spacer" />
            <Chips
              items={FILTERS.map((f) => ({
                ...f,
                count:
                  f.id === 'all'
                    ? clients.length
                    : clients.filter((c) => c.status === f.id).length,
              }))}
              value={filter}
              onChange={setFilter}
            />
          </div>
        </div>

        <TableWrap>
          <table className="sol-table">
            <thead>
              <tr>
                <Th>{tx('Client')}</Th>
                <Th>{tx('Industry')}</Th>
                <Th align="right">{tx('Retainer')}</Th>
                <Th align="right">{tx('Projects')}</Th>
                <Th align="right">{tx('Billed')}</Th>
                <Th>{tx('Status')}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} data-clickable="true" onClick={() => setSelected(c)}>
                  <Td>
                    <div className="sol-row sol-gap-2">
                      <Avatar name={c.company} />
                      <div>
                        <div className="sol-list-title">{c.company}</div>
                        <div className="sol-list-sub">{tx(c.name)}</div>
                      </div>
                    </div>
                  </Td>
                  <Td className="muted">{c.industry}</Td>
                  <Td align="right" className={c.retainer ? 'strong' : 'muted'}>
                    {c.retainer ? tx('{p1}/mo', { p1: money(c.retainer) }) : '—'}
                  </Td>
                  <Td align="right" className="num">
                    {c.projects}
                  </Td>
                  <Td align="right" className="num">
                    {compactMoney(c.billed)}
                  </Td>
                  <Td>
                    <StatusBadge status={c.status} />
                  </Td>
                </tr>
              ))}
              {!list.length ? (
                <tr>
                  <Td colSpan={6}>
                    <div className="sol-empty">
                      <span className="sol-empty-icon">
                        <Icon name="users" size={20} />
                      </span>
                      <h4>{tx('No clients match “')}{query}”</h4>
                      <p>{tx('Try a different company, contact or industry.')}</p>
                    </div>
                  </Td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </TableWrap>
      </Card>

      <Sheet
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.company || 'Client'}
        subtitle={selected ? `${selected.name} · client since ${fmtDate(selected.since, { year: true })}` : undefined}
        width={470}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => {
                toast(tx('New project draft started for {p1}.', { p1: selected?.company ?? '' }));
                setSelected(null);
              }}
            >
              <Icon name="plus" size={15} /> {' '}{tx('New project')}{' '}</button>
          </>
        }
      >
        {selected ? (
          <div className="sol-stack-3">
            <div className="sol-row sol-between">
              <div className="sol-row sol-gap-2">
                <Avatar name={selected.company} size="lg" />
                <div>
                  <div className="sol-person-name">{selected.company}</div>
                  <div className="sol-person-sub">{selected.industry}</div>
                </div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('Primary contact')}</span>
                <strong>{tx(selected.name)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Email')}</span>
                <strong>{selected.email}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Phone')}</span>
                <strong>{selected.phone}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Monthly retainer')}</span>
                <strong>{selected.retainer ? money(selected.retainer) : tx('None')}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Billed to date')}</span>
                <strong>{money(selected.billed)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Outstanding')}</span>
                <strong>{outstandingFor(selected.id) ? money(outstandingFor(selected.id)) : tx('Settled')}</strong>
              </div>
            </div>

            {selected.notes ? (
              <div>
                <div className="sol-label">{tx('Relationship notes')}</div>
                <p className="sol-small sol-muted sol-mt-2" style={{ lineHeight: 1.6 }}>
                  {selected.notes}
                </p>
              </div>
            ) : null}

            <div>
              <div className="sol-between">
                <div className="sol-label">{tx('Engagements')}</div>
                <span className="sol-small sol-muted">{clientProjects.length} {' '}{tx('projects')}</span>
              </div>
              <div className="sol-mt-2">
                {clientProjects.length ? (
                  clientProjects.map((p) => (
                    <Link
                      key={p.id}
                      href={hrefFor('projects')}
                      className="sol-list-row"
                      style={{ paddingLeft: 0, paddingRight: 0 }}
                    >
                      <span className="sol-room-num" style={{ fontSize: 11, minWidth: 48 }}>
                        {p.code}
                      </span>
                      <div className="sol-list-main">
                        <div className="sol-list-title">{tx(p.name)}</div>
                        <div className="sol-list-sub">
                          {p.progress}{tx('% · due')}{' '}{fmtDate(p.due)}
                        </div>
                      </div>
                      <StatusBadge status={p.status} />
                    </Link>
                  ))
                ) : (
                  <div className="sol-small sol-muted">{tx('No engagements yet.')}</div>
                )}
              </div>
            </div>

            <div className="sol-row sol-gap-2 sol-wrap">
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={() => toast(tx('Invoice draft created for {p1}.', { p1: selected.company }))}
              >
                <Icon name="receipt" size={14} /> {' '}{tx('Raise invoice')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={() => toast(tx('New email to {p1} opened.', { p1: selected.email }))}
              >
                <Mail size={14} aria-hidden /> {' '}{tx('Email contact')}{' '}</button>
              <button
                type="button"
                className="sol-btn sol-btn-ghost sol-btn-sm"
                onClick={() => toast(tx('{p1} timeline opened.', { p1: selected.company }))}
              >
                {tx('View timeline')}{' '}</button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tx('Add a client')}
        subtitle={tx('Create the account and set the retainer.')}
        width={500}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setCreateOpen(false)}>
              {tx('Cancel')}{' '}</button>
            <button type="button" className="sol-btn sol-btn-primary" onClick={create}>
              <Icon name="plus" size={15} /> {' '}{tx('Add client')}{' '}</button>
          </>
        }
      >
        <div className="sol-form-grid">
          <Field label={tx('Company')} className="full">
            <input
              className="sol-input"
              value={form.company}
              onChange={(e) => setForm({ ...form, company: e.target.value })}
              placeholder={tx('e.g. Aura Financial')}
            />
          </Field>
          <Field label={tx('Primary contact')} className="full">
            <input
              className="sol-input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={tx('e.g. Adekunle Ajayi')}
            />
          </Field>
          <Field label={tx('Email')}>
            <input
              className="sol-input"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder={tx('name@company.com')}
            />
          </Field>
          <Field label={tx('Phone')}>
            <input
              className="sol-input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+234 800 000 0000"
            />
          </Field>
          <Field label={tx('Industry')}>
            <select
              className="sol-select"
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
            >
              {INDUSTRIES.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('Status')}>
            <select
              className="sol-select"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as ClientStatus })}
            >
              <option value="active">{tx('Active')}</option>
              <option value="paused">{tx('Paused')}</option>
            </select>
          </Field>
          <Field label={tx('Monthly retainer')} className="full" hint={tx('Leave empty if this is project-based.')}>
            <input
              type="number"
              min={0}
              className="sol-input"
              value={form.retainer}
              onChange={(e) => setForm({ ...form, retainer: e.target.value })}
            />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
