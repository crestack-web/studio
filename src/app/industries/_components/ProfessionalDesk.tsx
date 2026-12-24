'use client';

import { PublicLangProvider, usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase';
import type { IndustryConfig } from '@/lib/industries/types';
import { StaffDeskShell } from './StaffDeskShell';
import styles from './FrontDesk.module.css';

function ProfessionalDeskInner({ config }: { config: IndustryConfig }) {
  const { t: tx } = usePublicLang();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const headers = useCallback(async () => {
    // TEMP: auth optional for QA
    const { data: s } = await getSupabase().auth.getSession();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (s.session?.access_token) headers.Authorization = `Bearer ${s.session.access_token}`;
    return headers;
  }, [config.loginPath, router]);

  const load = useCallback(async () => {
    try {
      const h = await headers();
      const res = await fetch('/api/industries/professional/desk', { headers: h });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setData(json);
    } catch (e: any) {
      setError(e?.message || 'Failed to load');
    }
  }, [headers]);

  useEffect(() => {
    load();
  }, [load]);

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const h = await headers();
      await fetch('/api/industries/professional/desk', {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ action: 'task', title: title.trim() }),
      });
      setTitle('');
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(id: string, status: string) {
    setBusy(true);
    try {
      const h = await headers();
      await fetch('/api/industries/professional/desk', {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ action: 'update_task', id, status }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  const m = data?.metrics || {};
  const brand = data?.branding || {};

  return (
    <StaffDeskShell
      config={config}
      title={tx('Staff workspace')}
      subtitle={tx('Tasks and clients for the team')}
      brandName={brand.display_name || 'Firm workspace'}
      logoUrl={brand.logo_url}
      ownerHref={config.dashboardPath}
      nav={[
        { label: tx('Workspace'), href: '/industries/professional/front-desk', active: true },
        { label: tx('Clients'), href: `${config.dashboardPath}/clients` },
        { label: tx('Tasks'), href: `${config.dashboardPath}/tasks` },
      ]}
      metrics={[
        { label: tx('Clients'), value: m.clients ?? 0, hint: tx('active accounts') },
        { label: tx('Open tasks'), value: m.openTasks ?? 0, hint: tx('not started') },
        { label: tx('In progress'), value: m.inProgress ?? 0, hint: tx('being worked') },
        { label: tx('With due date'), value: m.dueSoon ?? 0, hint: tx('scheduled work') },
      ]}
      error={error}
      warning={null}
      actions={
        <form onSubmit={addTask} style={{ display: 'flex', gap: 8 }}>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tx('New task')}
            style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #e8e8f0', minWidth: 180 }}
          />
          <button type="submit" disabled={busy} className={styles.primaryBtn} style={{ border: 'none', cursor: 'pointer' }}>
            {tx('Add task')}{' '}</button>
        </form>
      }
    >
      <div className={styles.grid2}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h2>{tx('My open work')}</h2>
          </div>
          <ul className={styles.bookingList}>
            {(data?.tasks || []).length === 0 ? (
              <li className={styles.empty}>{tx('No open tasks.')}</li>
            ) : (
              (data?.tasks || []).map((t: any) => (
                <li key={t.id} className={styles.bookingRow}>
                  <div>
                    <div className={styles.guestName}>{tx(t.title)}</div>
                    <div className={styles.bookingMeta}>
                      {t.client_name || tx('Internal')}
                      {t.due_date ? tx('· due {p1}', { p1: t.due_date }) : ''}
                    </div>
                  </div>
                  <div className={styles.bookingActions}>
                    <span className={styles.statusPill}>{t.status.replace('_', ' ')}</span>
                    {t.status !== 'done' ? (
                      <button type="button" disabled={busy} onClick={() => setStatus(t.id, 'done')}>
                        {tx('Done')}{' '}</button>
                    ) : null}
                    {t.status === 'open' ? (
                      <button type="button" disabled={busy} onClick={() => setStatus(t.id, 'in_progress')}>
                        {tx('Start')}{' '}</button>
                    ) : null}
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h2>{tx('Clients')}</h2>
          </div>
          <ul className={styles.bookingList}>
            {(data?.clients || []).slice(0, 15).map((c: any) => (
              <li key={c.id} className={styles.bookingRow}>
                <div className={styles.guestName}>{tx(c.name)}</div>
              </li>
            ))}
            {(data?.clients || []).length === 0 ? (
              <li className={styles.empty}>{tx('No clients yet.')}</li>
            ) : null}
          </ul>
        </section>
      </div>
    </StaffDeskShell>
  );
}

export function ProfessionalDesk(props: React.ComponentProps<typeof ProfessionalDeskInner>) {
  return (
    <PublicLangProvider>
      <ProfessionalDeskInner {...props} />
    </PublicLangProvider>
  );
}
