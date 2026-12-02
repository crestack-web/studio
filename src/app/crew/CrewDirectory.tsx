'use client';

import { useState } from 'react';
import styles from './Crew.module.css';
import { CREW_AGENTS } from '@/lib/crew/agents';
import { feeFor, formatFee, totalFee, BILLING_LIVE } from '@/lib/crew/pricing';

const LIFE = new Set(['kobo', 'sage', 'nest', 'nib']);

export default function CrewDirectory({
  team,
  avatarFor,
  nameFor,
  onChat,
  onHire,
  onRelease,
}: {
  team: string[];
  avatarFor: (id: string) => string;
  nameFor: (id: string) => string;
  onChat: (id: string) => void;
  onHire: (id: string) => Promise<void>;
  onRelease: (id: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'work' | 'life'>('all');
  const list = CREW_AGENTS.filter((a) => (filter === 'all' ? true : filter === 'life' ? LIFE.has(a.id) : !LIFE.has(a.id)));
  const monthly = totalFee(team);

  async function act(id: string, hire: boolean) {
    setBusy(id);
    try {
      await (hire ? onHire(id) : onRelease(id));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.hHome}>
      <header className={styles.hHead}>
        <h1 className={styles.hTitle}>Crew</h1>
        <p className={styles.hSub}>Specialists for almost everything. Hire the ones you need; Mo leads them and hands out the work.</p>
      </header>

      <div className={styles.dirSummary}>
        <span>
          <strong>{team.length + 1}</strong> on your crew · {monthly ? formatFee(monthly) : '\u20a60/mo'}
        </span>
        {!BILLING_LIVE && <small>Prices are shown for planning. You won&apos;t be charged yet.</small>}
      </div>

      <div className={styles.seg} role="tablist" aria-label="Filter crew">
        {(
          [
            ['all', 'All'],
            ['work', 'Work'],
            ['life', 'Life'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} className={`${styles.segBtn} ${filter === k ? styles.segOn : ''}`} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      <div className={styles.dirGrid}>
        <div className={`${styles.dirCard} ${styles.dirHired}`}>
          <div className={styles.dirTop}>
            <img src={avatarFor('mo')} alt="" />
            <div>
              <strong>{nameFor('mo')}</strong>
              <span>Crew lead</span>
            </div>
          </div>
          <p className={styles.dirBlurb}>Leads your crew and helps with anything.</p>
          <ul className={styles.dirBest}>
            <li>Answering anything, any time</li>
            <li>Handing work to the right teammate</li>
            <li>Plans, writing and ideas</li>
          </ul>
          <div className={styles.dirFoot}>
            <span className={styles.dirFee}>Included</span>
            <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => onChat('mo')}>
              Chat
            </button>
          </div>
        </div>
        {list.map((a) => {
          const hired = team.includes(a.id);
          return (
            <div key={a.id} className={`${styles.dirCard} ${hired ? styles.dirHired : ''}`}>
              <div className={styles.dirTop}>
                <img src={avatarFor(a.id)} alt="" />
                <div>
                  <strong>{nameFor(a.id)}</strong>
                  <span>{a.role}</span>
                </div>
              </div>
              <p className={styles.dirBlurb}>{a.blurb}</p>
              <ul className={styles.dirBest}>
                {a.bestAt.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <div className={styles.dirFoot}>
                <span className={styles.dirFee}>{formatFee(feeFor(a.id))}</span>
                {hired ? (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => onChat(a.id)}>
                      Chat
                    </button>
                    <button type="button" className={styles.dirRelease} disabled={busy === a.id} onClick={() => act(a.id, false)}>
                      {busy === a.id ? '…' : 'Release'}
                    </button>
                  </div>
                ) : (
                  <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} disabled={busy === a.id} onClick={() => act(a.id, true)}>
                    {busy === a.id ? 'Hiring…' : 'Hire'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
