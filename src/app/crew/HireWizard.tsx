'use client';

import { useState } from 'react';
import styles from './Crew.module.css';
import { JOB_TEMPLATES, type JobTemplate, type CrewHire, type HireSchedule } from '@/lib/crew/hires-shared';
import { CHARACTERS, PERSONALITIES, PERSONALITY_KEYS, type PersonalityKey } from '@/lib/crew/identity-shared';

type GetToken = () => Promise<string | null | undefined>;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STEPS = ['job', 'details', 'look', 'review'] as const;

export default function HireWizard({
  getToken,
  onClose,
  onHired,
}: {
  getToken: GetToken;
  onClose: () => void;
  onHired: (hire: CrewHire, scheduled: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [template, setTemplate] = useState<JobTemplate | null>(null);
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [schedule, setSchedule] = useState<HireSchedule>({ cadence: 'none', run_hour: 8, run_weekday: 1 });
  const [name, setName] = useState('');
  const [character, setCharacter] = useState<string>('mo');
  const [personality, setPersonality] = useState<PersonalityKey | null>('warm');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function pick(t: JobTemplate | null) {
    setTemplate(t);
    setTitle(t?.title || '');
    setInstructions(t?.instructions || '');
    setSchedule(t?.schedule || { cadence: 'none', run_hour: 8, run_weekday: 1 });
    setName(t?.name || '');
    setCharacter(t?.character || 'mo');
    setPersonality(t?.personality || 'warm');
    setStep(1);
  }

  async function hire() {
    setBusy(true);
    setError(null);
    try {
      const t = await getToken();
      const res = await fetch('/api/crew', {
        method: 'POST',
        headers: { Authorization: `Bearer ${t || ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'hire_create',
          hire: { name, jobTitle: title, instructions, characterKey: character, personality, templateKey: template?.key },
          schedule,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not hire');
      onHired(json.hire, Boolean(json.routine && !json.routine.error));
    } catch (e: any) {
      setError(e?.message || 'Could not hire');
    } finally {
      setBusy(false);
    }
  }

  const id = STEPS[step];
  const power = template?.power || 'chat';
  const canNext =
    id === 'details' ? title.trim().length > 0 && instructions.trim().length >= 10 : id === 'look' ? name.trim().length > 0 : true;
  const look = CHARACTERS.find((c) => c.key === character)?.src || '/crew/mo.png';

  return (
    <div className={styles.obBackdrop} role="dialog" aria-modal="true" aria-label="Hire a crew member">
      <div className={styles.obCard}>
        <div className={styles.obTop}>
          <div className={styles.obDots} aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s} className={i <= step ? styles.obDotOn : ''} />
            ))}
          </div>
          <button type="button" className={styles.pLink} onClick={onClose}>
            Cancel
          </button>
        </div>

        {id === 'job' && (
          <div className={styles.obBody}>
            <h2 className={styles.obTitle}>Hire a crew member</h2>
            <p className={styles.obSub}>Pick a job to automate, or describe your own.</p>
            {(['business', 'personal'] as const).map((g) => (
              <div key={g} className={styles.obGroup}>
                <span className={styles.obGroupLabel}>{g === 'business' ? 'Work' : 'Life'}</span>
                <div className={styles.hireGrid}>
                  {JOB_TEMPLATES.filter((t) => t.group === g).map((t) => (
                    <button key={t.key} type="button" className={styles.hireTpl} onClick={() => pick(t)}>
                      <img src={CHARACTERS.find((c) => c.key === t.character)?.src || '/crew/mo.png'} alt="" />
                      <strong>{t.title}</strong>
                      <small>{t.power === 'data' ? 'Uses your Busmo data' : 'Works from what you tell it'}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button type="button" className={styles.obOption} onClick={() => pick(null)}>
              <strong>+ Create your own job</strong>
              <small>Describe what you want automated in your own words</small>
            </button>
          </div>
        )}

        {id === 'details' && (
          <div className={styles.obBody}>
            <h2 className={styles.obTitle}>What's the job?</h2>
            <label className={styles.idLabel}>
              Job title
              <input className={styles.renameInput} value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Morning sales reporter" />
            </label>
            <label className={styles.idLabel}>
              What should they do?
              <textarea
                className={styles.renameInput}
                style={{ minHeight: 110, resize: 'vertical' }}
                value={instructions}
                maxLength={1200}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Describe the task like you'd brief a new employee."
              />
            </label>
            <div className={styles.idLabel}>When should they work?</div>
            <div className={styles.idChips}>
              {(
                [
                  ['none', 'When I ask'],
                  ['daily', 'Every day'],
                  ['weekly', 'Every week'],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" className={`${styles.chip} ${schedule.cadence === k ? styles.idChipOn : ''}`} onClick={() => setSchedule({ ...schedule, cadence: k })}>
                  {label}
                </button>
              ))}
            </div>
            {schedule.cadence !== 'none' && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {schedule.cadence === 'weekly' && (
                  <select className={styles.renameInput} value={schedule.run_weekday} onChange={(e) => setSchedule({ ...schedule, run_weekday: Number(e.target.value) })} aria-label="Day">
                    {DAYS.map((d, i) => (
                      <option key={d} value={i}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}
                <select className={styles.renameInput} value={schedule.run_hour} onChange={(e) => setSchedule({ ...schedule, run_hour: Number(e.target.value) })} aria-label="Time">
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {id === 'look' && (
          <div className={styles.obBody}>
            <h2 className={styles.obTitle}>Make them yours</h2>
            <div className={styles.obMoRow}>
              <img src={look} alt="" />
              <input className={styles.renameInput} value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" />
            </div>
            <div className={styles.idLooks} role="radiogroup" aria-label="Choose a look">
              {CHARACTERS.map((c) => (
                <button key={c.key} type="button" role="radio" aria-checked={character === c.key} className={`${styles.idLook} ${character === c.key ? styles.idLookOn : ''}`} onClick={() => setCharacter(c.key)} title={c.label}>
                  <img src={c.src} alt={c.label} />
                </button>
              ))}
            </div>
            <div className={styles.idChips}>
              {PERSONALITY_KEYS.map((k) => (
                <button key={k} type="button" className={`${styles.chip} ${personality === k ? styles.idChipOn : ''}`} onClick={() => setPersonality(k)}>
                  {PERSONALITIES[k].label}
                </button>
              ))}
            </div>
            {personality && <p className={styles.idSample}>&ldquo;{PERSONALITIES[personality].sample}&rdquo;</p>}
          </div>
        )}

        {id === 'review' && (
          <div className={styles.obBody}>
            <div className={styles.obMoRow}>
              <img src={look} alt="" />
              <div>
                <h2 className={styles.obTitle} style={{ fontSize: 20 }}>
                  {name}
                </h2>
                <div className={styles.meta}>
                  {title} ·{' '}
                  {schedule.cadence === 'none'
                    ? 'works when you ask'
                    : schedule.cadence === 'daily'
                      ? `every day at ${String(schedule.run_hour).padStart(2, '0')}:00`
                      : `every ${DAYS[schedule.run_weekday]} at ${String(schedule.run_hour).padStart(2, '0')}:00`}
                </div>
              </div>
            </div>
            <div className={styles.hirePerms}>
              <strong>{name} can</strong>
              <ul>
                <li>Read your Busmo sales, expenses, stock and who owes you{power === 'chat' ? ' (this job mostly works from what you tell them)' : ''}</li>
                <li>Remember what you tell your crew</li>
                <li>Report back in Crew{schedule.cadence !== 'none' ? ' on schedule, and on WhatsApp if you turn it on in Routines' : ''}</li>
              </ul>
              <strong>{name} cannot</strong>
              <ul>
                <li>Message your customers, buy, pay, post on social media or see bank accounts</li>
                <li>Act without you: anything that sends, orders or pays waits for your OK</li>
              </ul>
            </div>
          </div>
        )}

        {error && <p className={styles.idError}>{error}</p>}

        {id !== 'job' && (
          <div className={styles.obNav}>
            <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => setStep(step - 1)} disabled={busy}>
              Back
            </button>
            {id === 'review' ? (
              <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={hire} disabled={busy}>
                {busy ? 'Hiring...' : `Hire ${name}`}
              </button>
            ) : (
              <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={() => setStep(step + 1)} disabled={!canNext}>
                Next
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
