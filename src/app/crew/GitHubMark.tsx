import { BRAND_ICONS } from '@/lib/crew/connector-icons';

/** GitHub logo, drawn in the current text colour. */
export default function GitHubMark({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden style={{ flexShrink: 0, verticalAlign: '-0.15em' }}>
      <path d={BRAND_ICONS.github.path} />
    </svg>
  );
}
