'use client';

import React, { useEffect, useState } from 'react';
import { Menu, LogOut } from 'lucide-react';
import { MoAvatar } from '@/components/MoAvatar';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import type { StaffUser } from '../types';

interface TopbarProps {
  staff: StaffUser;
  onLogout?: () => void;
  onToggleSidebar?: () => void;
  /** Owner business name — makes scope visible */
  businessName?: string;
}

export function Topbar({ staff, onLogout, onToggleSidebar, businessName }: TopbarProps) {
  const { t } = usePublicLang();
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  return (
    <header className="topbar">
      <button
        type="button"
        className="ham"
        aria-label={t('Toggle menu')}
        onClick={onToggleSidebar}
      >
        <Menu size={22} aria-hidden />
      </button>
      <MoAvatar state="idle" size={40} loop />
      <div className="tb-ttl" style={{ minWidth: 0, flex: 1 }}>
        <h1 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {staff.firstName || staff.name}
        </h1>
        <p style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {staff.role}
          {businessName ? ` · ${businessName}` : ''}
        </p>
      </div>
      <div className="tb-acts" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className={`sc-net${online ? '' : ' off'}`} role="status">
          <i aria-hidden />
          <span>{online ? t('Online') : t('Offline')}</span>
        </span>
        {businessName ? (
          <span
            className="sc-biz-pill"
            title={t('All data is scoped to {business}', { business: businessName })}
          >
            {businessName}
          </span>
        ) : null}
        {onLogout && (
          <button type="button" className="ib" onClick={onLogout} aria-label={t('Log Out')}>
            <LogOut size={21} aria-hidden />
          </button>
        )}
      </div>
    </header>
  );
}
