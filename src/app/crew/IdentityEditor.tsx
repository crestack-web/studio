'use client';

import { useState } from 'react';
import styles from './Crew.module.css';
import {
  CHARACTERS,
  PERSONALITIES,
  PERSONALITY_KEYS,
  DEFAULT_NAMES,
  resolveIdentity,
  type CrewIdentity,
  type PersonalityKey,
} from '@/lib/crew/identity-shared';

type GetToken = () => Promise<string | null | undefined>;

export default function IdentityEditor({
  agents,
  identities,
  getToken,
  defaultAvatar,
  onChange,
}: {
  agents: Array<{ id: string; role: string }>;
  identities: CrewIdentity[];
  getToken: GetToken;
  defaultAvatar: (id: string) => string;
  onChange: (next: CrewIdentity[]) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; character: string | null; personality: PersonalityKey | null; focus: string }>({
    name: '',
    character: null,
    personality: null,
    focus: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open(id: string) {
    const r = identities.find((i) => i.agent_id === id);
    setDraft({
      name: r?.display_name || DEFAULT_NAMES[id] || id,
      character: r?.character_key || null,
      personality: (r?.personality as PersonalityKey) || null,
      focus: r?.focus || '',
    });
    setError(null);
    setOpenId(id);
  }

  async function call(body: Record<string, unknown>) {
    const t = await getToken();
    const res = await fetch('/api/crew', {
      method: 'POST',
      headers: { Authorization: `Bearer ${t || ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Could not save');
    return json;
  }

  async function save(id: string) {
    setBusy(true);
    setError(null);
    try {
      const json = await call({
        action: 'identity_save',
        agentId: id,
        displayName: draft.name,
        characterKey: draft.character,
        personality: draft.personality,
        focus: draft.focus,
      });
      onChange([...identities.filter((i) => i.agent_id !== id), json.identity]);
      setOpenId(null);
    } catch (e: any) {
      setError(e?.message || 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  async function reset(id: string) {
    setBusy(true);
    setError(null);
    try {
      await call({ action: 'identity_reset', agentId: id });
      onChange(identities.filter((i) => i.agent_id !== id));
      setOpenId(null);
    } catch (e: any) {
      setError(e?.message || 'Could not reset');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {agents.map((a) => {
        const r = resolveIdentity(a.id, identities);
        const isOpen = openId === a.id;
        const previewAvatar = isOpen
          ? CHARACTERS.find((c) => c.key === draft.character)?.src || defaultAvatar(a.id)
          : r.avatar || defaultAvatar(a.id);
        return (
          <div key={a.id} className={styles.taskCard} style={{ marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src={previewAvatar} alt="" style={{ width: 40, height: 40, objectFit: 'contain' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{isOpen ? draft.name || DEFAULT_NAMES[a.id] : r.name}</strong>
                <div className={styles.meta}>
                  {a.role}
                  {r.personality ? ` · ${PERSONALITIES[r.personality as PersonalityKey].label}` : ''}
                </div>
              </div>
              {!isOpen && (
                <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} onClick={() => open(a.id)}>
                  Customise
                </button>
              )}
            </div>

            {isOpen && (
              <div className={styles.idEditor}>
                <label className={styles.idLabel}>
                  Name
                  <input
                    className={styles.renameInput}
                    value={draft.name}
                    maxLength={24}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder={DEFAULT_NAMES[a.id]}
                    autoFocus
                  />
                </label>

                <label className={styles.idLabel}>
                  What should {draft.name || DEFAULT_NAMES[a.id]} do for you?
                  <textarea
                    className={styles.renameInput}
                    style={{ minHeight: 72, resize: 'vertical' }}
                    value={draft.focus}
                    maxLength={400}
                    onChange={(e) => setDraft({ ...draft, focus: e.target.value })}
                    placeholder={
                      a.id === 'mo'
                        ? 'e.g. Keep me on top of my day and my shop. Be short and direct.'
                        : 'e.g. Focus on my provisions shop. Flag anything under 10 units.'
                    }
                  />
                </label>

                <div className={styles.idLabel}>Look</div>
                <div className={styles.idLooks} role="radiogroup" aria-label="Choose a look">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!draft.character}
                    className={`${styles.idLook} ${!draft.character ? styles.idLookOn : ''}`}
                    onClick={() => setDraft({ ...draft, character: null })}
                    title="Default look"
                  >
                    <img src={defaultAvatar(a.id)} alt="Default look" />
                  </button>
                  {CHARACTERS.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      role="radio"
                      aria-checked={draft.character === c.key}
                      className={`${styles.idLook} ${draft.character === c.key ? styles.idLookOn : ''}`}
                      onClick={() => setDraft({ ...draft, character: c.key })}
                      title={c.label}
                    >
                      <img src={c.src} alt={c.label} />
                    </button>
                  ))}
                </div>

                <div className={styles.idLabel}>Personality</div>
                <div className={styles.idChips}>
                  <button
                    type="button"
                    className={`${styles.chip} ${!draft.personality ? styles.idChipOn : ''}`}
                    onClick={() => setDraft({ ...draft, personality: null })}
                  >
                    Default
                  </button>
                  {PERSONALITY_KEYS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`${styles.chip} ${draft.personality === k ? styles.idChipOn : ''}`}
                      onClick={() => setDraft({ ...draft, personality: k })}
                    >
                      {PERSONALITIES[k].label}
                    </button>
                  ))}
                </div>
                {draft.personality && (
                  <p className={styles.idSample}>
                    &ldquo;{PERSONALITIES[draft.personality].sample}&rdquo;
                  </p>
                )}

                {error && <p className={styles.idError}>{error}</p>}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className={`${styles.btnSm} ${styles.btnPrimary}`} disabled={busy} onClick={() => save(a.id)}>
                    {busy ? 'Saving...' : 'Save'}
                  </button>
                  <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} disabled={busy} onClick={() => setOpenId(null)}>
                    Cancel
                  </button>
                  <button type="button" className={`${styles.btnSm} ${styles.btnGhost}`} disabled={busy} onClick={() => reset(a.id)} style={{ marginLeft: 'auto' }}>
                    Reset to default
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
