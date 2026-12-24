'use client';

import React from 'react';
import { Home, ShoppingCart, Package, Settings } from 'lucide-react';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import type { PageId, Permissions } from '../types';

/* Bottom nav — Smart Counter: Home · Sale · [MO] · Stock · More.
   Centre MO opens the Ask MO suggestion sheet. */
interface BottomNavProps {
  page: PageId;
  permissions: Permissions;
  onNav: (p: PageId) => void;
  onToast: (msg: string) => void;
  onAskMo: () => void;
  hasMessage?: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  page,
  permissions,
  onNav,
  onToast,
  onAskMo,
}) => {
  const { t } = usePublicLang();

  const item = (
    id: PageId,
    labelKey: string,
    icon: React.ReactNode,
    permKey?: keyof Permissions
  ) => {
    const locked = !!(permKey && !permissions[permKey]);
    const active = page === id || (id === 'sale' && page === 'terminal');
    return (
      <button
        key={id}
        type="button"
        className={`bn-item${active ? ' act' : ''}${locked ? ' locked-nav' : ''}`}
        onClick={() => {
          if (locked) {
            onToast(t('Access blocked by owner'));
            return;
          }
          onNav(id);
        }}
        aria-current={active ? 'page' : undefined}
        aria-label={t(labelKey)}
        aria-disabled={locked}
      >
        <span className="bn-icon">{icon}</span>
        <span className="bn-label">{t(labelKey)}</span>
      </button>
    );
  };

  return (
    <nav className="bot-nav" aria-label={t('Smart Counter')}>
      {item('home', 'Home', <Home size={24} strokeWidth={2.1} aria-hidden />)}
      {item('sale', 'Sale', <ShoppingCart size={24} strokeWidth={2.1} aria-hidden />, 'sale')}
      <button type="button" className="bn-mo" onClick={onAskMo} aria-label={t('Ask MO')}>
        <span className="bn-mo-disc">
          <MoAvatar state="idle" size={52} loop />
        </span>
        <span>{t('Ask MO')}</span>
      </button>
      {item('inv', 'Stock', <Package size={24} strokeWidth={2.1} aria-hidden />, 'inv')}
      {item('settings', 'More', <Settings size={24} strokeWidth={2.1} aria-hidden />)}
    </nav>
  );
};

interface ToastProps {
  message: string;
  visible: boolean;
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, visible, onClose }) => (
  <div
    className={`toast${visible ? ' show' : ''}`}
    role="status"
    aria-live="polite"
    onClick={onClose}
  >
    <span>{message}</span>
  </div>
);

/* Locked page — honest owner-ask state with MO. */
export const LockedPage: React.FC<{ pageName: string }> = ({ pageName }) => {
  const { t } = usePublicLang();
  return (
    <div className="locked-pg">
      <MoAvatar state="idle" size={84} loop />
      <h2>{t('Access restricted')}</h2>
      <p>
        {t("You don't have permission to view {page}. Ask the owner to turn it on for you.", {
          page: pageName,
        })}
      </p>
    </div>
  );
};
