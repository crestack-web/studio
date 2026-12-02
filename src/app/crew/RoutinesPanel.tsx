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

  return (
    <>
      <div className={styles.hero} style={{ paddingTop: 8 }}>
        <h1 className={styles.heroTitle} style={{ fontSize: 20 }}>
          Routines
        </h1>
        <p className={styles.heroSub}>
          Jobs your crew runs on a schedule from your live books. Results land in their own chat, and anything that sends,
          orders or pays still waits for your approval.
        </p>
      </div>

      {error && <p className={styles.empty} style={{ color: '#E11D48' }}>{error}</p>}

      {!form && (
        <>
          <div className={styles.sectionLabel}>Start from a template</div>
          <div className={styles.chips} style={{ justifyContent: 'flex-start', marginBottom: 8 }}>
            {templates.map((t) => (
              <button
                key={t.name}
                type="button"
                className={styles.chip}
                onClick={() => {
                  setEditingId(null);
                  setForm({ ...blank, ...t, whatsapp_to: ownerPhone });
                }}
              >
                {t.name}
              </button>
            ))}
            <button
              type="button"
              className={styles.chip}
              onClick={() => {
                setEditingId(null);
                setForm({ ...blank, whatsapp_to: ownerPhone });
              }}
            >
              + Custom routine
            </button>
          </div>
        </>
      )}

      {form && (
        <div className={styles.actCard} style={{ display: 'grid', gap: 10 }}>
          <strong>{editingId ? 'Edit routine' : 'New routine'}</strong>
          <input
            style={field}
            placeholder="Name, e.g. Morning brief"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <textarea
            style={{ ...field, minHeight: 90, resize: 'vertical' }}
            placeholder="What should the crew do each time?"
            value={form.instructions}
            onChange={(e) => setForm({ ...form, instructions: e.target.value })}
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
              Who runs it
              <select style={field} value={form.agent_id} onChange={(e) => setForm({ ...form, agent_id: e.target.value })}>
                {AGENTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.role})
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
              How often
              <select
                style={field}
                value={form.cadence}
                onChange={(e) => setForm({ ...form, cadence: e.target.value as Routine['cadence'] })}
              >
                <option value="hourly">Every hour</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            {form.cadence === 'weekly' && (
              <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                Day
                <select
                  style={field}
                  value={form.run_weekday}
                  onChange={(e) => setForm({ ...form, run_weekday: Number(e.target.value) })}
                >
                  {DAYS.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {form.cadence !== 'hourly' && (
              <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                Time
                <select
                  style={field}
                  value={form.run_hour}
                  onChange={(e) => setForm({ ...form, run_hour: Number(e.target.value) })}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <input
              type="checkbox"
              checked={form.deliver_whatsapp}
              onChange={(e) => setForm({ ...form, deliver_whatsapp: e.target.checked })}
            />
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
              <span className={styles.meta}>
                WhatsApp only delivers these if you have messaged the Busmo number in the last 24 hours.
              </span>
            </div>
          )}
          <div className={styles.chips} style={{ justifyContent: 'flex-start' }}>
            <button type="button" className={styles.chip} disabled={busyId === 'form'} onClick={save}>
              {busyId === 'form' ? 'Saving...' : editingId ? 'Save changes' : 'Create routine'}
            </button>
            <button
              type="button"
              className={styles.chip}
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

      <div className={styles.sectionLabel}>Your routines</div>
      {loading ? (
        <div aria-busy="true">
          <div className={`${styles.skeleton} ${styles.skelRow}`} />
          <div className={`${styles.skeleton} ${styles.skelRow}`} style={{ width: '90%' }} />
          <div className={`${styles.skeleton} ${styles.skelRow}`} style={{ width: '75%' }} />
        </div>
      ) : routines.length === 0 ? (
        <p className={styles.empty}>No routines yet. Pick a template above to give your crew its first job.</p>
      ) : (
        routines.map((r) => (
          <div key={r.id} className={styles.actCard} style={{ opacity: r.enabled ? 1 : 0.6 }}>
            <strong>{r.name}</strong>
            <div className={styles.meta}>
              {agentName(r.agent_id)} · {scheduleLabel(r)} · {r.enabled ? 'On' : 'Paused'}
              {r.last_run_at ? ` · Last run ${new Date(r.last_run_at).toLocaleString()}` : ' · Not run yet'}
              {r.enabled && r.next_run_at ? ` · Next ${new Date(r.next_run_at).toLocaleString()}` : ''}
              {r.deliver_whatsapp ? ` · WhatsApp ${r.last_delivery_status === 'sent' ? 'delivered' : r.last_delivery_status ? 'failed' : 'on'}` : ''}
            </div>
            <p style={{ margin: '8px 0', fontSize: 14 }}>{r.instructions}</p>
            <div className={styles.chips} style={{ justifyContent: 'flex-start' }}>
              <button
                type="button"
                className={styles.chip}
                disabled={busyId === r.id}
                onClick={() =>
                  act(r.id, { action: 'routine_run' }, (json) => {
                    if (json.threadKey) onOpenThread(json.threadKey, r.name, r.agent_id);
                  })
                }
              >
                {busyId === r.id ? 'Running...' : 'Run now'}
              </button>
              {r.last_run_at && (
                <button type="button" className={styles.chip} onClick={() => onOpenThread(`routine-${r.id}`, r.name, r.agent_id)}>
                  View results
                </button>
              )}
              <button
                type="button"
                className={styles.chip}
                disabled={busyId === r.id}
                onClick={() => act(r.id, { action: 'routine_update', routine: { enabled: !r.enabled } })}
              >
                {r.enabled ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                className={styles.chip}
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
                className={styles.chip}
                disabled={busyId === r.id}
                onClick={() => {
                  if (window.confirm(`Delete the "${r.name}" routine?`)) void act(r.id, { action: 'routine_delete' });
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ))
      )}
    </>
  );
}
