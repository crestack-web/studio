'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  Badge,
  Banner,
  Card,
  Chips,
  Field,
  Kpi,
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
import { supplies, supplyStats } from './mock';
import type { SupplyItem, SupplyStatus } from '../types';
import { useSolutionsLive } from '../live';

type Filter = 'all' | SupplyStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All supplies' },
  { id: 'low_stock', label: 'Low stock' },
  { id: 'out_of_stock', label: 'Out of stock' },
  { id: 'in_stock', label: 'In stock' },
];

function stockTone(item: SupplyItem): 'green' | 'amber' | 'red' {
  if (item.status === 'out_of_stock') return 'red';
  if (item.status === 'low_stock') return 'amber';
  return 'green';
}

export function HealthcareInventory() {
  const { t: tx } = usePublicLang();
  const { toast } = useToast();
  const { mutate } = useSolutionsLive();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<SupplyItem | null>(null);
  const [restock, setRestock] = useState<SupplyItem | null>(null);
  const [quantity, setQuantity] = useState('25');

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return supplies
      .filter((s) => (filter === 'all' ? true : s.status === filter))
      .filter((s) =>
        q ? s.name.toLowerCase().includes(q) || s.supplier.toLowerCase().includes(q) : true,
      );
  }, [filter, query]);

  const critical = supplies.filter((s) => s.status !== 'in_stock');

  return (
    <>
      <PageHeader
        eyebrow={tx('Operations')}
        title={tx('Supplies & inventory')}
        subtitle={tx('Pharmacy, consumables, laboratory stock and equipment levels.')}
        meta={
          <>
            <Badge tone={supplyStats.out ? 'red' : 'green'} dot>
              {supplyStats.out} {' '}{tx('out of stock')}{' '}</Badge>
            <span className="sol-small sol-muted">{supplyStats.items} {' '}{tx('tracked items')}</span>
          </>
        }
        actions={
          <button
            type="button"
            className="sol-btn sol-btn-primary"
            onClick={() => {
              setRestock(critical[0] || supplies[0]);
              setQuantity('25');
            }}
          >
            <Plus size={15} aria-hidden /> {' '}{tx('Restock item')}{' '}</button>
        }
      />

      <div className="sol-kpis">
        <Kpi label={tx('Tracked items')} value={supplyStats.items} icon="box" foot={tx('Across all categories')} accent />
        <Kpi label={tx('Low stock')} value={supplyStats.low} icon="alert" foot={tx('At or below reorder level')} />
        <Kpi label={tx('Out of stock')} value={supplyStats.out} icon="bell" foot={tx('Needs urgent restock')} />
        <Kpi label={tx('Inventory value')} value={money(supplyStats.value)} icon="wallet" foot={tx('At unit cost')} />
      </div>

      {supplyStats.out ? (
        <div className="sol-mt-3">
          <Banner
            tone="red"
            icon="alert"
            title={tx('Some items have run out')}
            action={
              <button
                type="button"
                className="sol-btn sol-btn-subtle sol-btn-sm"
                onClick={() => setRestock(critical[0] || supplies[0])}
              >
                {tx('Restock now')}{' '}</button>
            }
          >
            {supplies
              .filter((s) => s.status === 'out_of_stock')
              .map((s) => s.name)
              .join(', ')}{' '}
            {tx('need reordering before the next clinic session.')}{' '}</Banner>
        </div>
      ) : null}

      <Card className="sol-mt-4" flush>
        <div className="sol-card-body" style={{ paddingBottom: 0 }}>
          <div className="sol-toolbar">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={tx('Search supplies or supplier…')}
              ariaLabel="Search supplies"
            />
            <Chips
              items={FILTERS.map((f) => ({
                ...f,
                count:
                  f.id === 'all' ? supplies.length : supplies.filter((s) => s.status === f.id).length,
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
                <Th>{tx('Item')}</Th>
                <Th>{tx('Category')}</Th>
                <Th>{tx('Stock level')}</Th>
                <Th>{tx('Supplier')}</Th>
                <Th>{tx('Last restock')}</Th>
                <Th>{tx('Status')}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id} data-clickable="true" onClick={() => setSelected(s)}>
                  <Td>
                    <div className="sol-list-title">{tx(s.name)}</div>
                    <div className="sol-list-sub">{tx(s.unit)}</div>
                  </Td>
                  <Td className="muted">{tx(s.category)}</Td>
                  <Td>
                    <div className="sol-between">
                      <span className="sol-small">
                        <strong className="sol-num">{s.stock}</strong> {' '}{tx('/ reorder')}{' '}{s.reorder_level}
                      </span>
                      <span className="sol-small sol-muted">{tx(s.unit)}</span>
                    </div>
                    <div className="sol-mt-2">
                      <Progress
                        value={Math.min(100, (s.stock / Math.max(1, s.reorder_level * 2)) * 100)}
                        tone={stockTone(s)}
                        label={tx('{p1} stock level', { p1: s.name })}
                      />
                    </div>
                  </Td>
                  <Td className="muted">{s.supplier}</Td>
                  <Td className="muted">{fmtDate(s.last_restock)}</Td>
                  <Td>
                    <StatusBadge status={s.status} />
                  </Td>
                </tr>
              ))}
              {!list.length ? (
                <tr>
                  <Td colSpan={6}>
                    <div className="sol-empty">
                      <span className="sol-empty-icon">
                        <Icon name="box" size={20} />
                      </span>
                      <h4>{tx('No supplies match this view')}</h4>
                      <p>{tx('Try a different search term or filter.')}</p>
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
        title={selected?.name || 'Supply item'}
        subtitle={selected ? `${selected.category} · ${selected.unit}` : undefined}
        width={420}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setSelected(null)}>
              {tx('Close')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={() => {
                setRestock(selected);
                setQuantity(String(Math.max(selected?.reorder_level || 10, 25)));
                setSelected(null);
              }}
            >
              <Icon name="plus" size={15} /> {' '}{tx('Restock')}{' '}</button>
          </>
        }
      >
        {selected ? (
          <div className="sol-stack-3">
            <div className="sol-row sol-between">
              <div>
                <div className="sol-person-name">{tx(selected.name)}</div>
                <div className="sol-person-sub">{selected.supplier}</div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="sol-kv">
              <div className="sol-kv-row">
                <span>{tx('In stock')}</span>
                <strong>
                  {selected.stock} {tx(selected.unit)}
                </strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Reorder level')}</span>
                <strong>{selected.reorder_level}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Unit cost')}</span>
                <strong>{money(selected.unit_cost)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Stock value')}</span>
                <strong>{money(selected.stock * selected.unit_cost)}</strong>
              </div>
              <div className="sol-kv-row">
                <span>{tx('Last restocked')}</span>
                <strong>{fmtDate(selected.last_restock, { year: true })}</strong>
              </div>
            </div>

            <div>
              <div className="sol-between">
                <span className="sol-small sol-muted">{tx('Stock vs reorder threshold')}</span>
                <span className="sol-small">
                  {selected.stock} / {selected.reorder_level}
                </span>
              </div>
              <div className="sol-mt-2">
                <Progress
                  value={Math.min(100, (selected.stock / Math.max(1, selected.reorder_level * 2)) * 100)}
                  tone={stockTone(selected)}
                  label={tx('{p1} stock level', { p1: selected.name })}
                />
              </div>
            </div>

            <button
              type="button"
              className="sol-btn sol-btn-subtle sol-btn-sm"
              onClick={() => toast(tx('Purchase order drafted for {p1}.', { p1: selected.name }))}
            >
              <Icon name="receipt" size={14} /> {' '}{tx('Draft purchase order')}{' '}</button>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={!!restock}
        onClose={() => setRestock(null)}
        title={tx('Restock supplies')}
        subtitle={restock ? restock.name : undefined}
        width={420}
        footer={
          <>
            <button type="button" className="sol-btn sol-btn-subtle" onClick={() => setRestock(null)}>
              {tx('Cancel')}{' '}</button>
            <button
              type="button"
              className="sol-btn sol-btn-primary"
              onClick={async () => {
                if (restock) {
                  const qty = Number(quantity);
                  if (!Number.isFinite(qty) || qty <= 0) {
                    toast(tx('Enter a quantity greater than zero.'));
                    return;
                  }
                  const res = await mutate({
                    action: 'record_update',
                    id: restock.id,
                    status: 'in_stock',
                    meta: {
                      stock: Number(restock.stock || 0) + qty,
                      last_restock: new Date().toISOString().slice(0, 10),
                    },
                  });
                  if (!res.ok) {
                    toast(res.error || 'Could not update stock.');
                    return;
                  }
                  toast(tx('{p1} {p2} of {p3} added to stock.', { p1: qty, p2: restock.unit, p3: restock.name }));
                }
                setRestock(null);
              }}
            >
              <Icon name="check" size={15} /> {' '}{tx('Add to stock')}{' '}</button>
          </>
        }
      >
        {restock ? (
          <div className="sol-form-grid">
            <Field label={tx('Item')} className="full">
              <input className="sol-input" value={restock.name} readOnly />
            </Field>
            <Field label={tx('Quantity')}>
              <input
                type="number"
                min={1}
                className="sol-input"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </Field>
            <Field label={tx('Supplier')}>
              <input className="sol-input" value={restock.supplier} readOnly />
            </Field>
            <Field label={tx('Estimated cost')} className="full">
              <input
                className="sol-input"
                value={money(Number(quantity || 0) * restock.unit_cost)}
                readOnly
              />
            </Field>
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
