import { BRAND_ICONS } from '@/lib/crew/connector-icons';
import type { CatalogEntry } from '@/lib/crew/connector-catalog';
import styles from './Crew.module.css';

function isLight(hex: string) {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.7;
}

/** Brand tile: logo on its brand colour, or a monogram tile. */
export default function ConnectorIcon({ entry, size = 36 }: { entry?: CatalogEntry; size?: number }) {
  if (entry?.image) {
    return (
      <span className={styles.ciTile} style={{ width: size, height: size, background: '#fff', borderRadius: Math.round(size * 0.28), overflow: 'hidden' }} aria-hidden>
        <img src={entry.image} alt="" width={size} height={size} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      </span>
    );
  }
  const brand = entry?.icon ? BRAND_ICONS[entry.icon] : undefined;
  const bg = brand?.hex || entry?.color || '#64748B';
  const fg = isLight(bg) ? '#111827' : '#FFFFFF';
  const label = entry?.monogram || entry?.name?.slice(0, 1) || '?';
  return (
    <span className={styles.ciTile} style={{ width: size, height: size, background: bg, color: fg, borderRadius: Math.round(size * 0.28) }} aria-hidden>
      {brand ? (
        <svg viewBox="0 0 24 24" width={Math.round(size * 0.56)} height={Math.round(size * 0.56)} fill={fg}>
          <path d={brand.path} />
        </svg>
      ) : (
        <span style={{ fontSize: Math.round(size * (label.length > 2 ? 0.3 : label.length > 1 ? 0.36 : 0.46)) }}>{label}</span>
      )}
    </span>
  );
}
