'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Bell,
  ChevronDown,
  Command,
  HelpCircle,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
} from 'lucide-react';
import { Avatar, Badge, Kbd, Sheet, useToast } from './primitives';
import { Icon } from './icons';
import { AIDrawer } from './ai';
import { MoIcon } from './MoIcon';
import { SOLUTIONS_SECTION_LABELS } from './suites';
import type { SolutionsSuite } from './types';
import { QUICK_ACTIONS, MO_SUMMARY, SECTION_ORDER } from './shell-data';

export type ShellNotification = {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
};

type MenuKey = 'sideUser' | 'topUser' | 'notif' | 'quick' | null;

export function SolutionsShell({
  suite,
  section,
  hrefFor,
  notifications = [],
  user,
  signOut,
  children,
}: {
  suite: SolutionsSuite;
  section: string;
  hrefFor: (sectionId: string) => string;
  notifications?: ShellNotification[];
  user?: { name: string; email?: string } | null;
  signOut?: () => void;
  children: React.ReactNode;
}) {
  const { t: tx } = usePublicLang();
  const router = useRouter();
  const { toast } = useToast();
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [themeReady, setThemeReady] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const collapsedPreference = useRef(false);
  const [menu, setMenu] = useState<MenuKey>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);

  // Lock document scroll on mobile so only the in-page content scrolls
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('sol-lock-scroll');
    document.body.classList.add('sol-lock-scroll');
    return () => {
      root.classList.remove('sol-lock-scroll');
      document.body.classList.remove('sol-lock-scroll');
    };
  }, []);


  const activeNav = suite.nav.find((n) => n.id === section) || suite.nav[0];
  const unread = notifications.filter((n) => n.unread).length;
  const quickActions = QUICK_ACTIONS[suite.id];
  const settingsSection =
    suite.nav.find((n) => n.section === 'settings' && n.id !== 'account')?.id || 'account';
  const moSummary = MO_SUMMARY[suite.id];
  const userName = user?.name || suite.workspace.ownerName;
  const userEmail = user?.email || suite.workspace.ownerEmail;

  useEffect(() => {
    try {
      const stored = localStorage.getItem('busmo-solutions-theme');
      if (stored === 'dark' || stored === 'light') setTheme(stored);
      else if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) setTheme('dark');
    } catch {
      /* ignore */
    }
    setThemeReady(true);
  }, []);

  useEffect(() => {
    if (!themeReady) return;
    try {
      localStorage.setItem('busmo-solutions-theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme, themeReady]);

  // Desktop breakpoints: full sidebar above 1024px, icon rail at 1024–821px.
  // The rail is the default in the compact range, but the toggle stays available.
  useEffect(() => {
    try {
      collapsedPreference.current =
        localStorage.getItem('busmo-solutions-sidebar-collapsed') === 'true';
    } catch {
      collapsedPreference.current = false;
    }

    const mq = window.matchMedia('(max-width: 1024px)');
    let wasCompact: boolean | null = null;
    const applyBreakpoint = () => {
      if (wasCompact === mq.matches) return;
      wasCompact = mq.matches;
      setCollapsed(mq.matches ? true : collapsedPreference.current);
    };
    applyBreakpoint();
    mq.addEventListener?.('change', applyBreakpoint);
    return () => mq.removeEventListener?.('change', applyBreakpoint);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (shellRef.current && !shellRef.current.contains(e.target as Node)) setMenu(null);
      const target = e.target as HTMLElement;
      if (!target.closest('[data-menu-root]')) setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pages = suite.nav.map((n) => ({ ...n, kind: 'Page' as const }));
    const actions = quickActions.map((a) => ({
      id: a.id,
      label: a.label,
      icon: a.icon,
      kind: 'Action' as const,
    }));
    const all = [...actions, ...pages];
    return q ? all.filter((r) => r.label.toLowerCase().includes(q)) : all;
  }, [query, suite.nav, quickActions]);

  const go = (id: string) => {
    setPaletteOpen(false);
    setMobileNavOpen(false);
    router.push(hrefFor(id));
  };

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  const toggleCollapsed = () => {
    const next = !collapsed;
    collapsedPreference.current = next;
    try {
      localStorage.setItem('busmo-solutions-sidebar-collapsed', String(next));
    } catch {
      /* ignore */
    }
    setCollapsed(next);
  };
  const mobilePrimary = suite.nav.filter((n) => n.section === 'main').slice(0, 4);

  return (
    <div className="solutions" data-suite={suite.id} data-theme={theme} ref={shellRef}>
      <div className="sol">
        <aside className="sol-sidebar" data-collapsed={collapsed}>
          <div className="sol-brand">
            <div className="sol-brand-info">
              {suite.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={suite.logo} alt="" className="sol-brand-logo" />
              ) : (
                <span className="sol-brand-mark">{suite.shortName.slice(0, 1)}</span>
              )}
              <span className="sol-brand-text">
                <span className="sol-brand-name">{tx(suite.workspace.name)}</span>
                <span className="sol-brand-meta">
                  <span className="sol-suite-chip">{tx(suite.edition)}</span>
                </span>
              </span>
            </div>
            <button
              type="button"
              className="sol-collapse"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <ChevronDown size={15} aria-hidden />
            </button>
          </div>

          <div className="sol-sidebar-scroll">
            <button type="button" className="sol-ask-mo" onClick={() => setAiOpen(true)}>
              <span className="sol-ask-mo-mark">
                <MoIcon size={12} />
              </span>
              <span className="sol-ask-mo-text">
                <strong>{tx('Ask MO')}</strong>
                <small>{tx('Your')}{' '}{tx(suite.greetingNoun)} {' '}{tx('assistant')}</small>
              </span>
            </button>

            {SECTION_ORDER.map((sec) => {
              const items = suite.nav.filter((n) => n.section === sec);
              if (!items.length) return null;
              return (
                <div key={sec} className="sol-nav-group">
                  <div className="sol-nav-label">{SOLUTIONS_SECTION_LABELS[sec]}</div>
                  {items.map((item) => {
                    const active = item.id === section;
                    return (
                      <Link
                        key={item.id}
                        href={hrefFor(item.id)}
                        className="sol-nav-link"
                        aria-current={active ? 'page' : undefined}
                        title={item.label}
                      >
                        <Icon name={item.icon} size={18} className="sol-nav-icon" />
                        <span className="sol-nav-text">{tx(item.label)}</span>
                        {item.count != null ? <span className="sol-nav-count">{item.count}</span> : null}
                        {item.badge ? <span className="sol-nav-badge" aria-label={tx('Needs attention')} /> : null}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <div className="sol-sidebar-foot">
            <button
              type="button"
              className="sol-theme-toggle"
              onClick={toggleTheme}
              aria-label={tx('Switch to {p1} theme', { p1: theme === 'dark' ? 'light' : 'dark' })}
            >
              {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
              <span>{theme === 'dark' ? tx('Light mode') : tx('Dark mode')}</span>
            </button>

            <div className="sol-user" data-menu-root>
              <button
                type="button"
                className="sol-user-btn"
                onClick={() => setMenu((m) => (m === 'sideUser' ? null : 'sideUser'))}
                aria-haspopup="menu"
                aria-expanded={menu === 'sideUser'}
              >
                <Avatar name={userName} />
                <span className="sol-person-text">
                  <span className="sol-person-name">{userName}</span>
                  <span className="sol-person-sub">{tx('Owner ·')}{' '}{tx(suite.workspace.plan)}</span>
                </span>
                <ChevronDown size={13} aria-hidden />
              </button>
              {menu === 'sideUser' ? (
                <div className="sol-menu-pop left" role="menu">
                  <div className="sol-menu-head">
                    <strong>{userName}</strong>
                    <small>{userEmail}</small>
                  </div>
                  <Link className="sol-menu-item" role="menuitem" href={hrefFor('account')}>
                    <Icon name="user" size={15} /> {' '}{tx('Account settings')}{' '}</Link>
                  <Link className="sol-menu-item" role="menuitem" href={hrefFor(settingsSection)}>
                    <Icon name="settings" size={15} /> {tx(suite.shortName)} {' '}{tx('settings')}{' '}</Link>
                  <Link className="sol-menu-item" role="menuitem" href={hrefFor('reports')}>
                    <Icon name="chart" size={15} /> {' '}{tx('Reports')}{' '}</Link>
                  <div className="sol-menu-sep" />
                  <button
                    type="button"
                    className="sol-menu-item destructive"
                    role="menuitem"
                    onClick={() => {
                      setMenu(null);
                      signOut?.();
                    }}
                  >
                    {tx('Sign out')}{' '}</button>
                </div>
              ) : null}
            </div>
          </div>
        </aside>

        <div className="sol-main">
          <header className="sol-topbar">
            <div className="sol-crumbs">
              <span className="sol-crumb-suite">{tx(suite.shortName)}</span>
              <span className="sol-crumb-sep">/</span>
              <strong>{activeNav?.label || tx('Overview')}</strong>
            </div>
            <div className="sol-topbar-spacer" />
            <div className="sol-topbar-actions">
              <button type="button" className="sol-search" onClick={() => setPaletteOpen(true)}>
                <Search size={15} aria-hidden />
                <span>{tx('Search or jump to…')}</span>
                <Kbd>⌘K</Kbd>
              </button>

              <div className="sol-notif" data-menu-root>
                <button
                  type="button"
                  className="sol-icon-btn"
                  onClick={() => setMenu((m) => (m === 'notif' ? null : 'notif'))}
                  aria-label={tx('Notifications{p1}', { p1: unread ? `, ${unread} unread` : '' })}
                  aria-haspopup="menu"
                  aria-expanded={menu === 'notif'}
                >
                  <Bell size={18} aria-hidden />
                  {unread ? <span className="sol-notif-dot" /> : null}
                </button>
                {menu === 'notif' ? (
                  <div className="sol-pop sol-notif-pop" role="menu">
                    <div className="sol-pop-head">
                      <strong>{tx('Notifications')}</strong>
                      <Badge tone="accent">{unread} {' '}{tx('new')}</Badge>
                    </div>
                    <div className="sol-notif-list">
                      {notifications.map((n) => (
                        <div key={n.id} className="sol-notif-item" data-unread={n.unread}>
                          <span className="sol-notif-bullet" />
                          <div>
                            <strong>{tx(n.title)}</strong>
                            <p>{tx(n.detail)}</p>
                          </div>
                          <small>{n.time}</small>
                        </div>
                      ))}
                    </div>
                    <button type="button" className="sol-pop-foot" onClick={() => setMenu(null)}>
                      {tx('Mark all as read')}{' '}</button>
                  </div>
                ) : null}
              </div>

              <div className="sol-quick-create" data-menu-root>
                <button
                  type="button"
                  className="sol-btn sol-btn-primary sol-btn-sm"
                  onClick={() => setMenu((m) => (m === 'quick' ? null : 'quick'))}
                  aria-haspopup="menu"
                  aria-expanded={menu === 'quick'}
                >
                  <Plus size={15} aria-hidden /> {' '}{tx('New')}{' '}<ChevronDown size={13} aria-hidden />
                </button>
                {menu === 'quick' ? (
                  <div className="sol-menu-pop" role="menu">
                    <div className="sol-menu-head">
                      <strong>{tx('Quick create')}</strong>
                      <small>{tx('Jump straight into the task')}</small>
                    </div>
                    {quickActions.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        className="sol-menu-item"
                        role="menuitem"
                        onClick={() => {
                          setMenu(null);
                          go(a.section);
                        }}
                      >
                        <Icon name={a.icon} size={15} /> {tx(a.label)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div data-menu-root>
                <button
                  type="button"
                  className="sol-avatar-btn"
                  onClick={() => setMenu((m) => (m === 'topUser' ? null : 'topUser'))}
                  aria-label={tx('Open account menu')}
                  aria-haspopup="menu"
                  aria-expanded={menu === 'topUser'}
                >
                  <Avatar name={userName} />
                </button>
                {menu === 'topUser' ? (
                  <div className="sol-menu-pop" role="menu">
                    <div className="sol-menu-head">
                      <strong>{userName}</strong>
                      <small>{userEmail}</small>
                    </div>
                    <Link className="sol-menu-item" role="menuitem" href={hrefFor('account')}>
                      <Icon name="user" size={15} /> {' '}{tx('Account settings')}{' '}</Link>
                    <button type="button" className="sol-menu-item" role="menuitem" onClick={toggleTheme}>
                      {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                      {theme === 'dark' ? tx('Light mode') : tx('Dark mode')}
                    </button>
                    <div className="sol-menu-sep" />
                    <button
                      type="button"
                      className="sol-menu-item destructive"
                      role="menuitem"
                      onClick={() => {
                        setMenu(null);
                        signOut?.();
                      }}
                    >
                      {tx('Sign out')}{' '}</button>
                  </div>
                ) : null}
              </div>
            </div>
          </header>

          <main className="sol-content">
            <div className="sol-content-inner">{children}</div>
          </main>

          <div className="sol-mobile-top">
            <button
              type="button"
              className="sol-icon-btn"
              onClick={() => setMobileNavOpen(true)}
              aria-label={tx('Open menu')}
            >
              <Menu size={19} aria-hidden />
            </button>
            {suite.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={suite.logo} alt={suite.name} className="sol-mobile-logo" />
            ) : (
              <span className="sol-brand-mark small">{suite.shortName.slice(0, 1)}</span>
            )}
            <div className="sol-mobile-title">
              <strong>{tx(suite.workspace.name)}</strong>
              <small>{tx(activeNav?.label)}</small>
            </div>
            <button
              type="button"
              className="sol-icon-btn"
              onClick={() => setPaletteOpen(true)}
              aria-label={tx('Search')}
            >
              <Search size={18} aria-hidden />
            </button>
          </div>

          <nav className="sol-mobile-nav" aria-label={tx('Primary')}>
            <div className="sol-mobile-nav-inner">
              {mobilePrimary.map((item) => (
                <Link
                  key={item.id}
                  href={hrefFor(item.id)}
                  className="sol-mobile-tab"
                  aria-current={item.id === section ? 'page' : undefined}
                >
                  <Icon name={item.icon} size={19} />
                  <span>{item.label.split(' ')[0]}</span>
                </Link>
              ))}
              <button
                type="button"
                className="sol-mobile-tab"
                onClick={() => setMobileNavOpen(true)}
                aria-label={tx('More pages')}
              >
                <Menu size={19} aria-hidden />
                <span>{tx('More')}</span>
              </button>
            </div>
          </nav>
        </div>

        <button type="button" className="sol-mo" onClick={() => setAiOpen(true)}>
          <span className="sol-mo-mark">
            <MoIcon size={12} />
          </span>
          {tx('Ask MO')}{' '}</button>

        <Sheet open={aiOpen} onClose={() => setAiOpen(false)} title="MO" width={440}>
          <AIDrawer open={aiOpen} onClose={() => setAiOpen(false)} suiteId={suite.id} />
        </Sheet>

        {paletteOpen ? (
          <div className="sol-command-wrap" onMouseDown={() => setPaletteOpen(false)}>
            <div className="sol-command" onMouseDown={(e) => e.stopPropagation()}>
              <div className="sol-command-head">
                <Search size={16} aria-hidden />
                <input
                  autoFocus
                  className="sol-command-input"
                  placeholder={tx('Search {p1} pages and actions…', { p1: suite.shortName.toLowerCase() })}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && results[0]) go(results[0].id);
                  }}
                />
                <Kbd>{tx('esc')}</Kbd>
              </div>
              <div className="sol-command-list">
                {results.length ? (
                  results.map((r, i) => (
                    <button
                      key={`${r.kind}-${r.id}-${i}`}
                      type="button"
                      className="sol-command-item"
                      data-active={i === 0}
                      onClick={() => go(r.id)}
                    >
                      <Icon name={r.icon} size={16} />
                      <span className="sol-grow">{tx(r.label)}</span>
                      <small>{tx(r.kind)}</small>
                      <ArrowRight size={13} aria-hidden />
                    </button>
                  ))
                ) : (
                  <div className="sol-command-empty">{tx('No matches for “')}{query}”</div>
                )}
              </div>
              <div className="sol-command-foot">
                <span>
                  <Command size={11} aria-hidden /> {' '}{tx('K to open')}{' '}</span>
                <span>{tx('↵ open')}</span>
                <span>{tx('esc close')}</span>
              </div>
            </div>
          </div>
        ) : null}

        <Sheet open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title={tx('All pages')} subtitle={suite.workspace.name}>
          {SECTION_ORDER.map((sec) => {
            const items = suite.nav.filter((n) => n.section === sec);
            if (!items.length) return null;
            return (
              <div key={sec}>
                <div className="sol-nav-label">{SOLUTIONS_SECTION_LABELS[sec]}</div>
                <div className="sol-mobile-nav-list">
                  {items.map((item) => (
                    <Link
                      key={item.id}
                      href={hrefFor(item.id)}
                      className="sol-nav-link"
                      aria-current={item.id === section ? 'page' : undefined}
                      onClick={() => setMobileNavOpen(false)}
                    >
                      <Icon name={item.icon} size={18} className="sol-nav-icon" />
                      <span className="sol-nav-text">{tx(item.label)}</span>
                      {item.count != null ? <span className="sol-nav-count">{item.count}</span> : null}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
          <button type="button" className="sol-theme-toggle" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
            <span>{theme === 'dark' ? tx('Light mode') : tx('Dark mode')}</span>
          </button>
          <span className="sol-mo-summary" style={{ display: 'block', marginTop: 12, fontSize: 12, color: 'var(--sol-text-3)' }}>
            {moSummary}
          </span>
        </Sheet>
      </div>
    </div>
  );
}
