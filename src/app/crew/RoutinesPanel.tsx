'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from './Crew.module.css';
import { CREW_AGENTS } from '@/lib/crew/agents';

type GetToken = () => Promise<string | null | undefined>;

async function crewApi(getToken: GetToken, init?: { method?: string; body?: any; query?: string }) {
  const t = await getToken();
  const res = await fetch(`/api/crew${init?.query ? `?${init.query}` : ''}`, {
    method: init?.method || 'GET',
    headers: {
      Authorization: `Bearer ${t || ''}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Request failed');
  return json;
}

type Routine = {
  id: string;
  agent_id: string;
  name: string;
  instructions: string;
  cadence: 'hourly' | 'daily' | 'weekly';
  run_hour: number;
  run_weekday: number;
  enabled: boolean;
  last_run_at: string | null;
  last_status: string | null;
  next_run_at: string | null;
  deliver_whatsapp?: boolean;
  whatsapp_to?: string | null;
  last_delivery_status?: string | null;
};

type Template = Pick<Routine, 'agent_id' | 'name' | 'instructions' | 'cadence' | 'run_hour' | 'run_weekday'>;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const AGENTS = [{ id: 'mo', name: 'Mo', role: 'Manager' }, ...CREW_AGENTS.filter((a) => a.live && a.id !== 'mo')];

function agentName(id: string) {
  return AGENTS.find((a) => a.id === id)?.name || id;
}

function hourLabel(h: number) {
  return `${String(h).padStart(2, '0')}:00`;
}

function scheduleLabel(r: Pick<Routine, 'cadence' | 'run_hour' | 'run_weekday'>) {
  if (r.cadence === 'hourly') return 'Every hour';
  if (r.cadence === 'weekly') return `Every ${DAYS[r.run_weekday] || 'Monday'} at ${hourLabel(r.run_hour)}`;
  return `Every day at ${hourLabel(r.run_hour)}`;
}

const field: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid var(--crew-border, rgba(0,0,0,0.12))',
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
};

const blank = {
  agent_id: 'mo',
  name: '',
  instructions: '',
  cadence: 'daily' as Routine['cadence'],
  run_hour: 8,
  run_weekday: 1,
  deliver_whatsapp: false,
  whatsapp_to: '',
};

export default function RoutinesPanel({
  getToken,
  onOpenThread,
}: {
  getToken: GetToken;
  onOpenThread: (threadKey: string, title: string, agentId: string) => void;
}) {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<typeof blank | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ownerPhone, setOwnerPhone] = useState('');

  const load = useCallback(async () => {
    try {
      const json = await crewApi(getToken, { query: 'view=routines' });
      setRoutines(json.routines || []);
      setTemplates(json.templates || []);
      setOwnerPhone(json.ownerPhone || '');
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load routines');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (!form) return;
    if (!form.name.trim() || !form.instructions.trim()) {
      setError('Give the routine a name and tell the crew what to do.');
      return;
    }
    setBusyId('form');
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos';
      await crewApi(getToken, {
        method: 'POST',
        body: editingId
          ? { action: 'routine_update', id: editingId, routine: { ...form, timezone } }
          : { action: 'routine_create', routine: { ...form, timezone } },
      });
      setForm(null);
      setEditingId(null);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Could not save the routine');
    } finally {
      setBusyId(null);
    }
  }

  async function act(id: string, body: Record<string, unknown>, after?: (json: any) => void) {
    setBusyId(id);
    setError(null);
    try {
      const json = await crewApi(getToken, { method: 'POST', body: { id, ...body } });
      after?.(json);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Something went wrong');
    } finally {
      setBusyId(null);
    }
  }

  const avatar = (id: string) =>
    id === 'mo' ? '/crew/mo.png' : CREW_AGENTS.find((a) => a.id === id)?.avatar || '/crew/mo.png';
  const who = (id: string) => (id.startsWith('hire:') ? 'Hired crew member' : agentName(id));

  return (
    <div className={styles.hHome}>
      <header className={styles.rtHead}>
        <div className={styles.hHead}>
          <h1 className={styles.hTitle}>Routines</h1>
          <p className={styles.hSub}>Jobs your crew runs on a schedule. Results land in their chat.</p>
        </div>
        {!form && (
          <button
            type="button"
            className={`${styles.btnSm} ${styles.btnPrimary}`}
            onClick={() => {
              setEditingId(null);
              setForm({ ...blank, whatsapp_to: ownerPhone });
            }}
          >
            New routine
          </button>
        )}
      </header>

      {error && <p className={styles.idError}>{error}</p>}

      {form && (
        <div className={styles.rtForm}>
          <strong>{editingId ? 'Edit routine' : 'New routine'}</strong>
          <input style={field} placeholder="Name, e.g. Morning brief" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <textarea
            style={{ ...field, minHeight: 90, resize: 'vertical' }}
            placeholder="What should the crew do each time?"
            value={form.instructions}
            onChange={(e) => setForm({ ...form, instructions: e.target.value })}
          />
          <div className={styles.rtGrid}>
            <label className={styles.idLabel}>
              Who runs it
              <select style={field} value={form.agent_id} onChange={(e) => setForm({ ...form, agent_id: e.target.value })}>
                {AGENTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.role})
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.idLabel}>
              How often
              <select style={field} value={form.cadence} onChange={(e) => setForm({ ...form, cadence: e.target.value as Routine['cadence'] })}>
                <option value="hourly">Every hour</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            {form.cadence === 'weekly' && (
              <label className={styles.idLabel}>
                Day
                <select style={field} value={form.run_weekday} onChange={(e) => setForm({ ...form, run_weekday: Number(e.target.value) })}>
                  {DAYS.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {form.cadence !== 'hourly' && (
              <label className={styles.idLabel}>
                Time
                <select style={field} value={form.run_hour} onChange={(e) => setForm({ ...form, run_hour: Number(e.target.value) })}>
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className={styles.rtCheck}>
            <input type="checkbox" checked={form.deliver_whatsapp} onChange={(e) => setForm({ ...form, deliver_whatsapp: e.target.checked })} />
            Also send the result to WhatsApp
          </label>
          {form.deliver_whatsapp && (
            <div style={{ display: 'grid', gap: 4 }}>
              <input
                style={field}
                inputMode="tel"
                placeholder="WhatsApp number with country code, e.g. 2348012345678"
                value={form.whatsapp_to}
                onChange={(e) => setForm({ ...form, whatsapp_to: e.target.value })}
              />
              <span className={styles.meta}>WhatsApp only delivers these if you messaged the Busmo number in the last 24 hours.</span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} disabled={busyId === 'form'} onClick={save}>
              {busyId === 'form' ? 'Saving…' : editingId ? 'Save changes' : 'Create routine'}
            </button>
            <button
              type="button"
              className={`${styles.btnSm} ${styles.btnGhost}`}
              onClick={() => {
                setForm(null);
                setEditingId(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div aria-busy="true">
          <div className={`${styles.skeleton} ${styles.skelRow}`} />
          <div className={`${styles.skeleton} ${styles.skelRow}`} style={{ width: '90%' }} />
        </div>
      ) : routines.length === 0 ? (
        <p className={styles.tkEmpty}>No routines yet. Start with one of the ideas below.</p>
      ) : (
        <div className={styles.tkList}>
          {routines.map((r) => (
            <div key={r.id} className={`${styles.tkRow} ${r.enabled ? '' : styles.rtOff}`}>
              <img src={avatar(r.agent_id)} alt="" className={styles.tAvatar} />
              <div className={styles.tBody}>
                <div className={styles.tkHead}>
                  <strong>{r.name}</strong>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={r.enabled}
                    aria-label={r.enabled ? `Pause ${r.name}` : `Turn on ${r.name}`}
                    className={`${styles.rtSwitch} ${r.enabled ? styles.rtSwitchOn : ''}`}
                    disabled={busyId === r.id}
                    onClick={() => act(r.id, { action: 'routine_update', routine: { enabled: !r.enabled } })}
                  >
                    <span />
                  </button>
                </div>
                <div className={styles.tkMeta}>
                  {who(r.agent_id)} · {scheduleLabel(r)}
                  {r.deliver_whatsapp ? ' · WhatsApp' : ''}
                  {r.last_run_at ? ` · last ran ${new Date(r.last_run_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}
                </div>
                <p className={styles.tkDetail}>{r.instructions}</p>
                <div className={styles.rtLinks}>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() =>
                      act(r.id, { action: 'routine_run' }, (json) => {
                        if (json.threadKey) onOpenThread(json.threadKey, r.name, r.agent_id);
                      })
                    }
                  >
                    {busyId === r.id ? 'Running…' : 'Run now'}
                  </button>
                  {r.last_run_at && (
                    <button type="button" onClick={() => onOpenThread(`routine-${r.id}`, r.name, r.agent_id)}>
                      Results
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(r.id);
                      setForm({
                        agent_id: r.agent_id,
                        name: r.name,
                        instructions: r.instructions,
                        cadence: r.cadence,
                        run_hour: r.run_hour,
                        run_weekday: r.run_weekday,
                        deliver_whatsapp: Boolean(r.deliver_whatsapp),
                        whatsapp_to: r.whatsapp_to || ownerPhone,
                      });
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => {
                      if (window.confirm(`Delete the "${r.name}" routine?`)) void act(r.id, { action: 'routine_delete' });
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {!form && templates.length > 0 && (
        <section>
          <div className={styles.hLabel}>Ideas</div>
          <div className={styles.rtIdeas}>
            {templates.map((t) => (
              <button
                key={t.name}
                type="button"
                className={styles.rtIdea}
                onClick={() => {
                  setEditingId(null);
                  setForm({ ...blank, ...t, whatsapp_to: ownerPhone });
                }}
              >
                <img src={avatar(t.agent_id)} alt="" />
                <strong>{t.name}</strong>
                <small>{scheduleLabel(t)}</small>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
