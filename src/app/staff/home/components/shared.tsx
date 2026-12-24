import React from 'react';
import {
  Home,
  ShoppingCart,
  Package,
  Clock,
  MessageSquare,
  UserCheck,
  Settings,
} from 'lucide-react';
import type { PageId, Permissions } from '../types';
import { usePublicLang } from '@/lib/i18n/PublicLang';

/* ═══════════════════════════════
   BOTTOM NAV
═══════════════════════════════ */
interface BottomNavProps {
  page: PageId;
  permissions: Permissions;
  onNav: (p: PageId) => void;
  onToast: (msg: string) => void;
  hasMessage?: boolean;
}

type BnItem = {
  id: PageId;
  label: string;
  icon: React.ReactNode;
  permKey?: keyof Permissions;
  dot?: boolean;
};

export const BottomNav: React.FC<BottomNavProps> = ({
  page,
  permissions,
  onNav,
  onToast,
  hasMessage = true,
}) => {
  const { t } = usePublicLang();
  const BN_ITEMS: BnItem[] = [
    {
      id: 'home',
      label: 'Home',
      icon: <Home size={26} strokeWidth={2.25} aria-hidden />,
    },
    {
      id: 'sale',
      label: 'Sale',
      permKey: 'sale',
      icon: <ShoppingCart size={26} strokeWidth={2.25} aria-hidden />,
    },
    ...(permissions.inv
      ? [
          {
            id: 'inv' as PageId,
            label: 'Stock',
            icon: <Package size={26} strokeWidth={2.25} aria-hidden />,
          },
        ]
      : []),
    {
      id: 'atd',
      label: 'Check-in',
      permKey: 'atd',
      icon: <UserCheck size={26} strokeWidth={2.25} aria-hidden />,
    },
    ...(permissions.msg
      ? [
          {
            id: 'msg' as PageId,
            label: 'Chat',
            dot: hasMessage,
            icon: <MessageSquare size={26} strokeWidth={2.25} aria-hidden />,
          },
        ]
      : [
          {
            id: 'settings' as PageId,
            label: 'More',
            icon: <Settings size={26} strokeWidth={2.25} aria-hidden />,
          },
        ]),
  ];

  const handleNav = (item: BnItem) => {
    if (item.permKey && !permissions[item.permKey]) {
      onToast(t('🔒 Access blocked by owner'));
      return;
    }
    onNav(item.id);
  };

  return (
    <nav className="bot-nav" aria-label={t('Mobile navigation')}>
      {BN_ITEMS.map((item) => {
        const locked = !!(item.permKey && !permissions[item.permKey]);
        const active = page === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`bn-item${active ? ' act' : ''}${locked ? ' locked-nav' : ''}`}
            onClick={() => handleNav(item)}
            aria-current={active ? 'page' : undefined}
            aria-label={t(item.label)}
          >
            <span className="bn-icon">{item.icon}</span>
            <span className="bn-label">{t(item.label)}</span>
            {item.dot && !locked ? <span className="bn-dot" /> : null}
          </button>
        );
      })}
    </nav>
  );
};

/* ═══════════════════════════════
   TOAST
═══════════════════════════════ */
interface ToastProps {
  message: string;
  visible: boolean;
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, visible, onClose }) => (
  <div className={`toast${visible ? ' show' : ''}`} role="status" onClick={onClose}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="20 6 9 17 4 12" />
    </svg>
    <span>{message}</span>
  </div>
);

/* ═══════════════════════════════
   LOCKED PAGE OVERLAY
═══════════════════════════════ */
export const LockedPage: React.FC<{ pageName: string }> = ({ pageName }) => {
  const { t } = usePublicLang();
  return (
  <div className="locked-pg">
    <div className="lock-circle">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0110 0v4" />
      </svg>
    </div>
    <h2>{t('Access Restricted')}</h2>
    <p>
      {t("You don't have permission to view")}{' '}
      <strong>{pageName}</strong>.{' '}
      {t('Contact your business owner to request access.')}
    </p>
  </div>
  );
};
