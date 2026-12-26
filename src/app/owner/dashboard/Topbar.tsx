'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from './AppContext';
import { useTranslation } from './LangContext';
import { MoIcon } from './NavIcons';
import { BranchSwitcher } from '@/components/BranchSwitcher';
import { useTrialInfo } from './TrialGuard';
import { useCurrency } from './CurrencyContext';
import { getSupabase } from '@/lib/supabase';
import styles from './Topbar.module.css';

export function Topbar() {
  const {
    openSidebar,
    toggleTheme,
    theme,
    user,
    openAvatarModal,
    toggleNotifications,
    toggleAIPanel,
    unreadNotificationCount,
    notificationsPanelOpen,
    aiPanelOpen,
    activePage,
    navigateTo,
  } = useApp();
  const { t, tx } = useTranslation();
  const { formatMoney } = useCurrency();
  const trialInfo = useTrialInfo();
  const [timeLeft, setTimeLeft] = useState(trialInfo);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);

  useEffect(() => {
    if (!trialInfo) return;

    const tick = () => {
      const now = new Date();
      const end =
        trialInfo.isGrace && trialInfo.graceEndDate
          ? trialInfo.graceEndDate
          : trialInfo.trialEndDate;
      const timeDiff = end.getTime() - now.getTime();

      if (timeDiff <= 0) {
        window.location.reload();
        return;
      }

      setTimeLeft({
        daysRemaining: Math.floor(timeDiff / (1000 * 60 * 60 * 24)),
        hoursRemaining: Math.floor(
          (timeDiff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)
        ),
        minutesRemaining: Math.floor((timeDiff % (1000 * 60 * 60)) / (1000 * 60)),
        isExpired: false,
        isGrace: trialInfo.isGrace,
        trialEndDate: trialInfo.trialEndDate,
        graceEndDate: trialInfo.graceEndDate,
      });
    };

    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, [trialInfo]);

  useEffect(() => {
    const businessId = user?.businessId;
    if (!businessId) {
      setWalletBalance(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const supabase = getSupabase();
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const res = await fetch(
          `/api/wallet?businessId=${encodeURIComponent(businessId)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok) {
          setWalletBalance(Number(json.balance) || 0);
        }
      } catch {
        if (!cancelled) setWalletBalance(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.businessId, activePage]);

  const urgency =
    !timeLeft
      ? 'normal'
      : timeLeft.daysRemaining === 0 && timeLeft.hoursRemaining < 24
        ? 'critical'
        : timeLeft.daysRemaining <= 1
          ? 'warn'
          : 'normal';

  const shortLabel = !timeLeft
    ? ''
    : timeLeft.daysRemaining === 0
      ? `${timeLeft.hoursRemaining}h`
      : timeLeft.daysRemaining === 1
        ? '1d'
        : `${timeLeft.daysRemaining}d`;

  const fullLabel = !timeLeft
    ? ''
    : timeLeft.daysRemaining === 0
      ? tx('{hours}h {minutes}m left', { hours: timeLeft.hoursRemaining, minutes: timeLeft.minutesRemaining })
      : tx('{days}d {hours}h left', { days: timeLeft.daysRemaining, hours: timeLeft.hoursRemaining });

  const isGrace = !!timeLeft?.isGrace;
  const chipPrefix = isGrace ? tx('Extension') : tx('Trial');
  const chipTitle = isGrace
    ? tx('Free extension ends in {time} — subscribe to keep access', { time: fullLabel })
    : tx('Trial ends in {time}', { time: fullLabel });

  return (
    <header className={`${styles.topbar} ${timeLeft ? styles.topbarWithTrial : ''}`}>
      <button
        type="button"
        className={styles.hamburger}
        onClick={openSidebar}
        aria-label={tx('Open navigation')}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>

      <div className={styles.brand} aria-label="Busmo">
        <img
          src="/email-logo.png"
          alt="Busmo Logo"
          className={styles.brandLogo}
        />
        <span className={styles.brandName}>Busmo</span>
      </div>

      {activePage === 'home' && (
        <div className={styles.titleBlock}>
          <div className={styles.title}>
            {t('topbar.greeting')}, {user.shortName || tx('there')} 👋
          </div>
          <div className={styles.subtitle}>
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </div>
        </div>
      )}

      <div className={styles.spacer} aria-hidden />

      <div className={styles.actions}>
        {timeLeft && (
          <div
            className={`${styles.trialChip} ${styles[`trial_${urgency}`]}`}
            title={chipTitle}
            aria-label={chipTitle}
          >
            <svg
              className={styles.trialIcon}
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span className={styles.trialShort}>{shortLabel}</span>
            <span className={styles.trialFull}>
              {chipPrefix} · {fullLabel}
            </span>
          </div>
        )}

        {user.plan === 'pro' && (
          <div className={styles.branchWrap}>
            <BranchSwitcher />
          </div>
        )}

        <button
          type="button"
          className={styles.walletChip}
          onClick={() => navigateTo('wallet')}
          title={tx('Busmo Wallet')}
          aria-label={
            walletBalance == null
              ? tx('Open wallet')
              : tx('Wallet balance {amount}', { amount: formatMoney(walletBalance) })
          }
        >
          <svg
            className={styles.walletIcon}
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9Z" />
            <path d="M3 10h18" />
            <path d="M16 14h.01" />
          </svg>
          <span className={styles.walletAmount}>
            {walletBalance == null ? tx('Wallet') : formatMoney(walletBalance)}
          </span>
        </button>

        <button
          type="button"
          className={`${styles.iconBtn} ${styles.aiBtn} ${aiPanelOpen ? styles.aiBtnActive : ''}`}
          onClick={toggleAIPanel}
          aria-pressed={aiPanelOpen}
          aria-label={tx('Ask MO AI Assistant')}
          title={tx('Ask MO AI Assistant')}
        >
          <MoIcon size={18} />
        </button>

        <button
          type="button"
          className={`${styles.iconBtn} ${styles.themeBtn}`}
          onClick={toggleTheme}
          title={t('topbar.toggleTheme')}
        >
          {theme === 'light' ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="5" />
              <line x1="12" y1="1" x2="12" y2="3" />
              <line x1="12" y1="21" x2="12" y2="23" />
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
              <line x1="1" y1="12" x2="3" y2="12" />
              <line x1="21" y1="12" x2="23" y2="12" />
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
            </svg>
          )}
        </button>

        <button
          type="button"
          className={`${styles.iconBtn} ${notificationsPanelOpen ? styles.iconBtnActive : ''}`}
          onClick={toggleNotifications}
          title={t('topbar.notifications')}
          aria-label={
            unreadNotificationCount > 0
              ? tx('Notifications, {count} unread', { count: unreadNotificationCount })
              : tx('Notifications')
          }
          aria-expanded={notificationsPanelOpen}
          data-notif-bell
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 01-3.46 0" />
          </svg>
          {unreadNotificationCount > 0 && (
            <span className={styles.notifBadge} aria-hidden>
              {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
            </span>
          )}
        </button>

        <div className={styles.divider} />

        <button type="button" className={styles.userBtn} onClick={openAvatarModal}>
          <div
            className={styles.avatar}
            style={{
              background: user.photoURL
                ? `url(${user.photoURL}) center/cover`
                : user.avatarStyle?.background,
              color: user.photoURL ? 'transparent' : user.avatarStyle?.color,
            }}
          >
            {!user.photoURL && <span>{user.avatarContent}</span>}
          </div>
          <div className={styles.userText}>
            <div className={styles.userName}>{user.shortName}</div>
            <div className={styles.userRole}>{user.role}</div>
          </div>
        </button>
      </div>
    </header>
  );
}
