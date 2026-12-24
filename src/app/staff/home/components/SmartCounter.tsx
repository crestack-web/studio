'use client';

/**
 * Smart Counter shared pieces — MO presence, the Ask MO centre sheet,
 * the single loading design, honest empty states and the Busmo One
 * upsell. Presentation only: every action links to a real staff page
 * the member already has permission for; no new AI calls or spend.
 * The sheet is MO *suggestions* (real counter actions), not a chat —
 * staff have no Ask MO chat surface today, so we don't fake one.
 */

import React, { useEffect } from 'react';
import {
  ShoppingCart,
  Package,
  Users,
  Receipt,
  MessageSquare,
  Calculator,
  History,
  UserCheck,
  ScanLine,
  X,
} from 'lucide-react';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import type { PageId, Permissions } from '../types';

/** The one staff loading design: transparent MO loop + label. */
export function CounterLoading({ label }: { label?: string }) {
  const { t } = usePublicLang();
  return (
    <div className="sc-loading" role="status" aria-live="polite">
      <MoAvatar state="thinking" size={84} loop />
      <p>{label ?? t('Loading your counter…')}</p>
    </div>
  );
}

export function CounterEmpty({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="sc-empty">
      <MoAvatar state="idle" size={72} loop />
      <strong>{title}</strong>
      {body ? <p>{body}</p> : null}
      {actionLabel && onAction ? (
        <button type="button" className="btn bpr" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

type Suggestion = {
  page: PageId;
  labelKey: string;
  permKey?: keyof Permissions;
  icon: React.ReactNode;
};

const SUGGESTIONS: Suggestion[] = [
  { page: 'sale', labelKey: 'Record Sale', permKey: 'sale', icon: <ShoppingCart size={18} aria-hidden /> },
  { page: 'inv', labelKey: 'Check stock', permKey: 'inv', icon: <Package size={18} aria-hidden /> },
  { page: 'customers', labelKey: 'Customers and credit', permKey: 'customers', icon: <Users size={18} aria-hidden /> },
  { page: 'expenses', labelKey: 'Record expense', permKey: 'expenses', icon: <Receipt size={18} aria-hidden /> },
  { page: 'shift', labelKey: 'Close shift', permKey: 'shift', icon: <Calculator size={18} aria-hidden /> },
  { page: 'hist', labelKey: 'Sale history', permKey: 'hist', icon: <History size={18} aria-hidden /> },
  { page: 'atd', labelKey: 'Check in', permKey: 'atd', icon: <UserCheck size={18} aria-hidden /> },
  { page: 'msg', labelKey: 'Message owner', permKey: 'msg', icon: <MessageSquare size={18} aria-hidden /> },
];

/** Ask MO sheet opened from the centre MO button / sidebar card. */
export function MoSheet({
  open,
  permissions,
  onClose,
  onNav,
  onLocked,
}: {
  open: boolean;
  permissions: Permissions;
  onClose: () => void;
  onNav: (p: PageId) => void;
  onLocked: (msg: string) => void;
}) {
  const { t } = usePublicLang();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="sc-sheet-ov" onClick={onClose}>
      <div
        className="sc-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t('Ask MO')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sc-sheet-head">
          <MoAvatar state="idle" size={64} loop />
          <div style={{ minWidth: 0 }}>
            <h2>{t('Ask MO')}</h2>
            <p>{t('What do you need at the counter?')}</p>
          </div>
          <button
            type="button"
            className="sc-sheet-close"
            aria-label={t('Close')}
            onClick={onClose}
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="sc-chips">
          {SUGGESTIONS.map((s) => {
            const locked = !!(s.permKey && !permissions[s.permKey]);
            return (
              <button
                key={s.page}
                type="button"
                className="sc-chip"
                aria-disabled={locked}
                style={locked ? { opacity: 0.5 } : undefined}
                onClick={() => {
                  if (locked) {
                    onLocked(t('Access blocked by owner'));
                    return;
                  }
                  onClose();
                  onNav(s.page);
                }}
              >
                {s.icon}
                {t(s.labelKey)}
              </button>
            );
          })}
        </div>
        <p style={{ marginTop: 16, fontSize: '0.82rem', color: 'var(--t2)', fontWeight: 600 }}>
          {t('The owner sees every sale, stock change and expense instantly.')}
        </p>
      </div>
    </div>
  );
}

/** Honest hardware upsell: labelled coming-soon, phone counter is live. */
export function BusmoOneUpsell({ onTryTerminal }: { onTryTerminal?: () => void }) {
  const { t } = usePublicLang();
  return (
    <section className="sc-upsell" aria-label={t('Coming with Busmo One')}>
      <MoAvatar state="lockin" size={72} loop />
      <div style={{ minWidth: 0, flex: 1 }}>
        <span className="sc-soon">{t('Coming with Busmo One')}</span>
        <h3>{t('Smart Counter')}</h3>
        <p>
          {t(
            'Printer, scanner and customer display on one counter device. This phone counter already does the selling.'
          )}
        </p>
      </div>
      {onTryTerminal ? (
        <button type="button" className="btn bgh" onClick={onTryTerminal}>
          <ScanLine size={18} aria-hidden />
          {t('Try Busmo One mode')}
        </button>
      ) : null}
    </section>
  );
}
