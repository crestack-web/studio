'use client';

import React from 'react';
import { ShoppingCart, Home, Package, Settings } from 'lucide-react';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import type { PageId, Permissions } from '../types';

interface TerminalBottomNavProps {
  page: PageId;
  permissions: Permissions;
  onChange: (p: PageId) => void;
  cartCount?: number;
  onLocked?: (msg: string) => void;
  onAskMo?: () => void;
}

/* Terminal nav mirrors the phone Smart Counter: Sale · Home · [MO] · Stock · More. */
export function TerminalBottomNav({
  page,
  permissions,
  onChange,
  cartCount = 0,
  onLocked,
  onAskMo,
}: TerminalBottomNavProps) {
  const { t, lang } = usePublicLang();

  const item = (
    id: PageId,
    labelKey: string,
    icon: React.ReactNode,
    locked: boolean
  ) => {
    const active = page === id || (id === 'terminal' && page === 'sale');
    return (
      <button
        key={id}
        type="button"
        className={`${active ? 'active' : ''}${locked ? ' locked' : ''}`}
        onClick={() => {
          if (locked) {
            onLocked?.(t('Access blocked by owner'));
            return;
          }
          onChange(id);
        }}
        aria-label={t(labelKey)}
        aria-current={active ? 'page' : undefined}
        aria-disabled={locked}
        style={locked ? { opacity: 0.4 } : undefined}
      >
        {icon}
        <span>
          {t(labelKey)}
          {id === 'terminal' && cartCount > 0
            ? ` (${new Intl.NumberFormat(lang).format(cartCount)})`
            : ''}
        </span>
      </button>
    );
  };

  return (
    <nav className="b1-nav" aria-label={t('Smart Counter')}>
      {item(
        'terminal',
        'Sale',
        <ShoppingCart size={24} strokeWidth={2.1} aria-hidden />,
        !(permissions.sale || permissions.terminal)
      )}
      {item('home', 'Home', <Home size={24} strokeWidth={2.1} aria-hidden />, false)}
      <button
        type="button"
        className="bn-mo"
        onClick={onAskMo}
        aria-label={t('Ask MO')}
      >
        <span className="bn-mo-disc">
          <MoAvatar state="idle" size={48} loop />
        </span>
        <span>{t('Ask MO')}</span>
      </button>
      {item(
        'inv',
        'Stock',
        <Package size={24} strokeWidth={2.1} aria-hidden />,
        !permissions.inv
      )}
      {item('settings', 'More', <Settings size={24} strokeWidth={2.1} aria-hidden />, false)}
    </nav>
  );
}
