'use client';

/**
 * Crew first-run onboarding (flag-free; shown only when the crew_profiles table
 * exists and this business has no profile yet).
 * Steps: welcome -> about you -> meet your crew -> make Mo yours -> privacy -> done.
 */
import { useMemo, useState } from 'react';
import styles from './Crew.module.css';
import {
  USE_TYPES,
  FOCUS_AREAS,
  FOCUS_KEYS,
  CONCEPT_CHARACTERS,
  recommendCrew,
  relevantConcepts,
  suggestedJobs,
  type FocusKey,
  type UseType,
  type CrewProfile,
} from '@/lib/crew/profile-shared';
import { PERSONALITIES, PERSONALITY_KEYS, type PersonalityKey } from '@/lib/crew/identity-shared';
import { CREW_AGENTS, getAgent } from '@/lib/crew/agents';
import { feeFor, formatFee, totalFee, BILLING_LIVE } from '@/lib/crew/pricing';

type GetToken = () => Promise<string | null | undefined>;
const STEPS = ['welcome', 'you', 'crew', 'mo', 'privacy', 'done'] as const;

export default function Onboarding({
  getToken,
  avatarFor,
  nameFor,
  roleFor,
  onIdentitySaved,
  onTeamSaved,
  onDone,
  onSkip,
}: {
  getToken: GetToken;
  avatarFor: (id: string) => string;
  nameFor: (id: string) => string;
  roleFor: (id: string) => string;
  onIdentitySaved: (identity: any) => void;
  onTeamSaved?: (agentIds: string[]) => void;
  onDone: (profile: CrewProfile, firstJob?: string) => void;
  onSkip: () => void;
}) {
  const [step, setStep] = useState(0);
  const [useType, setUseType] = useState<UseType | null>(null);
  const [focus, setFocus] = useState<FocusKey[]>([]);
  const [wanted, setWanted] = useState<string[]>([]);
  const [moName, setMoName] = useState('Mo');
  const [moPersonality, setMoPersonality] = useState<PersonalityKey | null>(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<CrewProfile | null>(null);

  const crew = useMemo(() => recommendCrew(focus, useType), [focus, useType]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const chosen = picked ?? crew;
  const concepts = useMemo(() => relevantConcepts(focus), [focus]);
  const jobs = useMemo(() => suggestedJobs(focus), [focus]);

  async function post(body: Record<string, unknown>) {
    const t = await getToken();
    const res = await fetch('/api/crew', {
      method: 'POST',
      headers: { Authorization: `Bearer ${t || ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Something went wrong');
    return json;
  }

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      if ((moName.trim() && moName.trim() !== 'Mo') || moPersonality) {
        const r = await post({ action: 'identity_save', agentId: 'mo', displayName: moName, personality: moPersonality });
        onIdentitySaved(r.identity);
      }
      if (chosen.length) {
        try {
          const t = await post({ action: 'team_hire', agentIds: chosen });
          if (Array.isArray(t.agentIds)) onTeamSaved?.(t.agentIds);
        } catch {
          /* hiring needs database update 0043; setup still completes */
        }
      }
      const r = await post({ action: 'profile_save', useType, focusAreas: focus, wantedCharacters: wanted, privacyAck: ack });
      setSaved(r.profile);
      setStep(STEPS.indexOf('done'));
    } catch (e: any) {
      setError(e?.message || 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  const id = STEPS[step];
  const canNext =
    id === 'welcome' || (id === 'you' && useType && focus.length > 0) || id === 'crew' || id === 'mo' || (id === 'privacy' && ack);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className={styles.obBackdrop} role="dialog" aria-modal="true" aria-label="Set up your crew">
      <div className={styles.obCard}>
        <div className={styles.obTop}>
          <div className={styles.obDots} aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s} className={i <= step ? styles.obDotOn : ''} />
            ))}
          </div>
          {id !== 'done' && (
            <button type="button" className={styles.pLink} onClick={onSkip}>
              Skip for now
            </button>
          )}
        </div>

        {id === 'welcome' && (
          <div className={styles.obBody}>
            <div className={styles.obAvatars}>
              {['tally', 'mo', 'ledger'].map((a, i) => (
                <img key={a} src={avatarFor(a)} alt="" style={{ width: i === 1 ? 72 : 52, height: i === 1 ? 72 : 52 }} />
              ))}
            </div>
            <h2 className={styles.obTitle}>Build your crew</h2>
            <p className={styles.obSub}>
              A small team of AI helpers you name and shape. Tell them what you want help with, and they get to work.
              Anything that sends, orders or pays always waits for your OK.
            </p>
          </div>
        )}

        {id === 'you' && (
          <div className={styles.obBody}>
            <h2 className={styles.obTitle}>How will you use your crew?</h2>
            <div className={styles.obOptions}>
              {(Object.keys(USE_TYPES) as UseType[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  className={`${styles.obOption} ${useType === u ? styles.obOptionOn : ''}`}
                  onClick={() => setUseType(u)}
                >
                  <strong>{USE_TYPES[u].label}</strong>
                  <small>{USE_TYPES[u].hint}</small>
                </button>
              ))}
            </div>
            <h3 className={styles.obH3}>What should they help with?</h3>
            {(['business', 'personal'] as const).map((g) => (
              <div key={g} className={styles.obGroup}>
                <span className={styles.obGroupLabel}>{g === 'business' ? 'Work' : 'Life'}</span>
                <div className={styles.idChips}>
                  {FOCUS_KEYS.filter((k) => FOCUS_AREAS[k].group === g).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`${styles.chip} ${focus.includes(k) ? styles.idChipOn : ''}`}
                      onClick={() => setFocus(toggle(focus, k))}
                      aria-pressed={focus.includes(k)}
                    >
                      {FOCUS_AREAS[k].label}
                      {FOCUS_AREAS[k].status === 'chat' ? ' · chat only' : ''}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <p className={styles.obNote}>
              "Chat only" means your crew can talk it through with you and remember what you say, but has no connected
              data or tools for it yet.
            </p>
          </div>
        )}

        {id === 'crew' && (
          <div className={styles.obBody}>
            <h2 className={styles.obTitle}>Suggested crew for you</h2>
            <p className={styles.obSub}>Based on what you told us. Mo leads them and is included. Tap to add or remove.</p>
            <div className={styles.obPicks}>
              {[...crew, ...CREW_AGENTS.map((a) => a.id).filter((x) => !crew.includes(x))].map((aid) => {
                const ag = getAgent(aid);
                if (!ag) return null;
                const on = chosen.includes(aid);
                return (
                  <button
                    key={aid}
                    type="button"
                    className={`${styles.obPick} ${on ? styles.obPickOn : ''}`}
                    onClick={() => setPicked(on ? chosen.filter((x) => x !== aid) : [...chosen, aid])}
                    aria-pressed={on}
                  >
                    <img src={avatarFor(aid)} alt="" />
                    <span className={styles.obPickText}>
                      <strong>
                        {ag.name} · {ag.role}
                        {crew.includes(aid) && <em>Suggested</em>}
                      </strong>
                      <small>Best at: {ag.bestAt.join(', ').toLowerCase()}</small>
                    </span>
                    <span className={styles.obPickFee}>{formatFee(feeFor(aid))}</span>
                  </button>
                );
              })}
            </div>
            <div className={styles.obTotal}>
              <span>
                {chosen.length} crew member{chosen.length === 1 ? '' : 's'} + Mo
              </span>
              <strong>{totalFee(chosen) ? formatFee(totalFee(chosen)) : '\u20a60/mo'}</strong>
            </div>
            {!BILLING_LIVE && <p className={styles.obNote}>Prices are shown for planning. You won&apos;t be charged yet.</p>}
          </div>
        )}

        {id === 'mo' && (
          <div className={styles.obBody}>
            <h2 className={styles.obTitle}>Make your lead yours</h2>
            <p className={styles.obSub}>Mo runs your crew and hands jobs to the right teammate. Rename and shape them, or keep Mo.</p>
            <div className={styles.obMoRow}>
              <img src={avatarFor('mo')} alt="" />
              <input
                className={styles.renameInput}
                value={moName}
                maxLength={24}
                onChange={(e) => setMoName(e.target.value)}
                aria-label="Lead crew member name"
              />
            </div>
            <div className={styles.idChips}>
              {PERSONALITY_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`${styles.chip} ${moPersonality === k ? styles.idChipOn : ''}`}
                  onClick={() => setMoPersonality(moPersonality === k ? null : k)}
                >
                  {PERSONALITIES[k].label}
                </button>
              ))}
            </div>
            {moPersonality && <p className={styles.idSample}>&ldquo;{PERSONALITIES[moPersonality].sample}&rdquo;</p>}
          </div>
        )}

        {id === 'privacy' && (
          <div className={styles.obBody}>
            <h2 className={styles.obTitle}>What happens to what you share</h2>
            <ul className={styles.obList}>
              <li>Your answers, chats and saved memory are stored in Busmo's database, linked to your account.</li>
              <li>They are not end-to-end encrypted. Busmo staff with database access could see them.</li>
              <li>To answer you, your messages, memory and these answers are processed by our secure AI service. They are never sold or used for ads.</li>
              <li>You can see and delete saved memory any time in Memory.</li>
              <li>Never share passwords, bank PINs, card numbers or one-time codes with your crew.</li>
            </ul>
            <label className={styles.obAck}>
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              I understand how my information is handled.
            </label>
          </div>
        )}

        {id === 'done' && saved && (
          <div className={styles.obBody}>
            <h2 className={styles.obTitle}>Your crew is ready</h2>
            <p className={styles.obSub}>Give them their first job:</p>
            <div className={styles.obJobs}>
              {jobs.map((j) => (
                <button key={j} type="button" className={styles.obOption} onClick={() => onDone(saved, j)}>
                  <strong>{j}</strong>
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <p className={styles.idError}>{error}</p>}

        <div className={styles.obNav}>
          {step > 0 && id !== 'done' && (
            <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => setStep(step - 1)} disabled={busy}>
              Back
            </button>
          )}
          {id === 'done' ? (
            <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={() => saved && onDone(saved)}>
              Go to my crew
            </button>
          ) : id === 'privacy' ? (
            <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={finish} disabled={!canNext || busy}>
              {busy ? 'Saving...' : 'Finish setup'}
            </button>
          ) : (
            <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} onClick={() => setStep(step + 1)} disabled={!canNext}>
              {id === 'welcome' ? 'Get started' : 'Next'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
