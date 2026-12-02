'use client';

/** Brand kit editor: details the crew reuses in posts, documents and invoices. */
import { useEffect, useState } from 'react';
import styles from './Crew.module.css';
import { BRAND_FIELDS, type BrandKit as Brand } from '@/lib/crew/brand-shared';

async function shrinkLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function BrandKit({ getToken }: { getToken: () => Promise<string> }) {
  const [brand, setBrand] = useState<Brand>({});
  const [open, setOpen] = useState(false);
  const [logo, setLogo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    (async () => {
      const t = await getToken();
      const res = await fetch('/api/crew?view=brand', { headers: { Authorization: `Bearer ${t}` } });
      const j: any = await res.json().catch(() => ({}));
      if (j.brand) setBrand(j.brand);
      if (typeof j.available === 'boolean') setAvailable(j.available);
    })().catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filled = BRAND_FIELDS.filter((f) => brand[f.key]).length + (brand.logoUrl ? 1 : 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const t = await getToken();
      const res = await fetch('/api/crew', {
        method: 'POST',
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'brand_save', brand, logo }),
      });
      const j: any = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not save');
      setBrand(j.brand || brand);
      setLogo(null);
      setMsg('Saved. Your crew will use this from now on.');
    } catch (err: any) {
      setMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.connSection}>
      <div className={styles.brandHead}>
        <div>
          <h2 className={styles.connH}>Brand kit</h2>
          <p className={styles.connMuted}>
            Your crew uses these in posts, documents and invoices, so they never have to ask again. {filled > 0 ? `${filled} saved.` : ''}
          </p>
        </div>
        <button type="button" className={`${styles.btnSm} ${open ? styles.btnGhost : styles.btnPrimary}`} onClick={() => setOpen((o) => !o)}>
          {open ? 'Close' : filled ? 'Edit' : 'Set up'}
        </button>
      </div>
      {!available && <p className={styles.connWarn}>The brand kit needs database update 0046.</p>}
      {open && (
        <form className={styles.brandForm} onSubmit={save}>
          <div className={styles.brandLogo}>
            {logo || brand.logoUrl ? <img src={logo || brand.logoUrl} alt="Logo" /> : <span>Logo</span>}
            <label className={`${styles.btnSm} ${styles.btnGhost}`}>
              {brand.logoUrl || logo ? 'Change logo' : 'Upload logo'}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setLogo(await shrinkLogo(f).catch(() => null));
                }}
              />
            </label>
          </div>
          <div className={styles.brandGrid}>
            {BRAND_FIELDS.map((f) => (
              <label key={f.key} className={`${styles.connField} ${f.long ? styles.brandWide : ''}`}>
                <span>{f.label}</span>
                {f.long ? (
                  <textarea rows={3} value={brand[f.key] || ''} placeholder={f.placeholder} onChange={(e) => setBrand((b) => ({ ...b, [f.key]: e.target.value }))} />
                ) : (
                  <input value={brand[f.key] || ''} placeholder={f.placeholder} onChange={(e) => setBrand((b) => ({ ...b, [f.key]: e.target.value }))} />
                )}
              </label>
            ))}
          </div>
          {msg && <p className={styles.connMuted}>{msg}</p>}
          <button type="submit" className={`${styles.btnSm} ${styles.btnPrimary} ${styles.connSubmit}`} disabled={saving || !available}>
            {saving ? 'Saving…' : 'Save brand kit'}
          </button>
        </form>
      )}
    </section>
  );
}
