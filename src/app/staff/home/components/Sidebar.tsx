'use client';

import React from 'react';
import {
  Home,
  ShoppingCart,
  Package,
  History,
  Calendar,
  MessageSquare,
  Settings,
  Users,
  CreditCard,
  Undo2,
  PackagePlus,
  Receipt,
  Calculator,
  AlertTriangle,
  Factory,
  Utensils,
  ArrowLeftRight,
  Scale,
  ScanLine,
} from 'lucide-react';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import type { PageId, Permissions } from '../types';
import { STAFF_PERMISSION_DEFS } from '@/lib/staffPermissions';
import { STAFF_BRAND_LOGO_URL, STAFF_BRAND_NAME } from '@/lib/staffBrand';

interface SidebarProps {
  page: PageId;
  onChangePage: (page: PageId) => void;
  permissions: Permissions;
  open?: boolean;
  staffName?: string;
  staffInitials?: string;
  onAskMo?: () => void;
}

const ICONS: Record<string, React.ReactNode> = {
  home: <Home size={20} aria-hidden />,
  sale: <ShoppingCart size={20} aria-hidden />,
  inv: <Package size={20} aria-hidden />,
  hist: <History size={20} aria-hidden />,
  atd: <Calendar size={20} aria-hidden />,
  msg: <MessageSquare size={20} aria-hidden />,
  customers: <Users size={20} aria-hidden />,
  credit: <CreditCard size={20} aria-hidden />,
  returns: <Undo2 size={20} aria-hidden />,
  receive: <PackagePlus size={20} aria-hidden />,
  expenses: <Receipt size={20} aria-hidden />,
  shift: <Calculator size={20} aria-hidden />,
  expiry: <AlertTriangle size={20} aria-hidden />,
  production: <Factory size={20} aria-hidden />,
  menu: <Utensils size={20} aria-hidden />,
  transfers: <ArrowLeftRight size={20} aria-hidden />,
  material: <Scale size={20} aria-hidden />,
  terminal: <ScanLine size={20} aria-hidden />,
  settings: <Settings size={20} aria-hidden />,
};

/* English source strings — translated via t() at render. */
const LABELS: Record<string, string> = {
  sale: 'Sale',
  inv: 'Inventory',
  hist: 'History',
  atd: 'Attendance',
  msg: 'Messages',
  customers: 'Customers',
  credit: 'Credit',
  returns: 'Returns',
  receive: 'Receive',
  expenses: 'Expenses',
  shift: 'Shift close',
  expiry: 'Expiry',
  production: 'Production',
  menu: 'Menu',
  transfers: 'Transfers',
  material: 'Material collection',
};

export function Sidebar({
  page,
  onChangePage,
  permissions,
  open = false,
  staffName,
  staffInitials,
  onAskMo,
}: SidebarProps) {
  const { t } = usePublicLang();

  const featureItems = STAFF_PERMISSION_DEFS.filter((d) => permissions[d.key]).map((d) => ({
    id: d.page as PageId,
    label: LABELS[d.key] || d.label,
    icon: ICONS[d.key] || <Package size={20} aria-hidden />,
    class: `ni-${d.key}`,
  }));

  const terminalItem =
    permissions.sale || permissions.terminal
      ? [
          {
            id: 'terminal' as PageId,
            label: 'Busmo One',
            icon: ICONS.terminal,
            class: 'ni-terminal',
          },
        ]
      : [];

  const navItems = [
    { id: 'home' as PageId, label: 'Home', icon: ICONS.home, class: 'ni-home' },
    ...terminalItem,
    ...featureItems,
    { id: 'settings' as PageId, label: 'Settings', icon: ICONS.settings, class: 'ni-set' },
  ];

  const seen = new Set<string>();
  const unique = navItems.filter((n) => {
    if (seen.has(n.id)) return false;
    seen.add(n.id);
    return true;
  });

  return (
    <aside className={`sb${open ? ' open' : ''}`} aria-label={t('Smart Counter')}>
      <div className="sb-top">
        <div className="logo-w">
          <div className="logo-ic">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={STAFF_BRAND_LOGO_URL}
              alt={STAFF_BRAND_NAME}
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '9px' }}
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.onerror = null;
                target.src = '/email-logo.png';
              }}
            />
          </div>
          <div className="logo-txt">
            <span>{STAFF_BRAND_NAME}</span>
            <span className="logo-sub">{t('Smart Counter')}</span>
          </div>
        </div>
      </div>
      <nav className="sb-scroll">
        <ul className="sb-nav">
          {unique.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`nl ${page === item.id ? 'act' : ''}`}
                aria-current={page === item.id ? 'page' : undefined}
                onClick={() => onChangePage(item.id)}
              >
                <span className={`nic ${item.class}`}>{item.icon}</span>
                <span className="nlbl">{item.label === 'Busmo One' ? item.label : t(item.label)}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {onAskMo ? (
        <button type="button" className="sc-askmo-card" onClick={onAskMo}>
          <MoAvatar state="idle" size={48} loop />
          <span>
            <strong>{t('Ask MO')}</strong>
            <span>{t('Your counter, powered by MO')}</span>
          </span>
        </button>
      ) : null}
      <div className="sb-user">
        <div className="sb-user-in">
          <div className="s-av">{staffInitials || 'ST'}</div>
          {staffName ? (
            <span
              style={{
                fontWeight: 700,
                fontSize: '0.85rem',
                color: 'var(--t1)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {staffName}
            </span>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
