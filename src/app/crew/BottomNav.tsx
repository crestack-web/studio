'use client';

import type { ReactNode } from 'react';
import styles from './Crew.module.css';

type NavTab = 'home' | 'chat' | 'tasks' | 'routines' | 'memory' | 'activity' | 'settings';

const ICONS: Record<string, ReactNode> = {
  home: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
    </svg>
  ),
  chat: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
    </svg>
  ),
  tasks: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3 8-8" />
      <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
    </svg>
  ),
  routines: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5M9 2h6" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
};

export default function BottomNav({
  tab,
  onTab,
  onAssign,
  waiting,
}: {
  tab: NavTab;
  onTab: (t: NavTab) => void;
  onAssign: () => void;
  waiting: number;
}) {
  const item = (id: NavTab, label: string, icon: string, badge?: number) => (
    <button
      type="button"
      className={`${styles.bnItem} ${tab === id ? styles.bnItemActive : ''}`}
      onClick={() => onTab(id)}
      aria-label={label}
      aria-current={tab === id ? 'page' : undefined}
    >
      <span className={styles.bnIcon}>
        {ICONS[icon]}
        {badge ? <span className={styles.bnBadge}>{badge > 9 ? '9+' : badge}</span> : null}
      </span>
      <span className={styles.bnLabel}>{label}</span>
    </button>
  );

  return (
    <nav className={styles.bottomNav} aria-label="Crew navigation">
      <div className={styles.bnGlass}>
        {item('home', 'Home', 'home')}
        {item('chat', 'HQ', 'chat')}
        <button type="button" className={styles.bnFab} onClick={onAssign} aria-label="Assign a job">
          {ICONS.plus}
        </button>
        {item('tasks', 'Tasks', 'tasks', waiting)}
        {item('routines', 'Routines', 'routines')}
      </div>
    </nav>
  );
}
