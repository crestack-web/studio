'use client';

/**
 * StaffDashboard — Busmo staff portal shell.
 * All feature pages receive businessId from StaffContext / props so data
 * is always scoped to the owner business that invited this staff member.
 */

import React, { useState, useEffect } from 'react';
import type { PageId, Permissions, StaffUser } from './types';
import { Sidebar } from './components/Sidebar';
import { TerminalBottomNav } from './components/TerminalBottomNav';
import { Topbar } from './components/Topbar';
import { Toast, BottomNav, LockedPage } from './components/shared';
import { HomePage } from './HomePage';
import { CompactStaffHome } from './CompactStaffHome';
import { SalePage } from './pages/SalePage';
import {
  InventoryPage,
  HistoryPage,
  AttendancePage,
  MessagesPage,
  SettingsPage,
} from './OtherPages';
import {
  CustomersPage,
  CreditPage,
  ReturnsPage,
  ReceiveStockPage,
  ExpensesPage,
  ShiftClosePage,
  ExpiryPage,
  ProductionPage,
  MenuAssistPage,
  TransfersPage,
} from './pages/ExtraFeaturePages';
import MaterialCollectionPage from './pages/MaterialCollectionPage';
import { TerminalModePage } from './pages/TerminalModePage';
import { useStaffWorkspaceOptional } from './StaffContext';
import './busmo.css';
import './sidebar-nav.css';
import { NetworkStatus, NetworkStatusStyles } from '@/components/app/NetworkStatus';
import { resolveStaffExperienceMode, type StaffExperienceMode } from '@/lib/terminal/terminal-session';
import {
  PublicLangProvider,
  PublicLanguagePicker,
  usePublicLang,
} from '@/lib/i18n/PublicLang';
import './busmo-one-theme.css';
import './smart-counter.css';
import { MoSheet, CounterLoading } from './components/SmartCounter';

interface StaffDashboardProps {
  staff?: StaffUser;
  permissions?: Permissions;
  businessId?: string;
  businessName?: string;
  currency?: string;
  onLogout?: () => void;
}

const StaffDashboardInner: React.FC<StaffDashboardProps> = ({
  staff: staffProp,
  permissions: permissionsProp,
  businessId: businessIdProp,
  businessName: businessNameProp,
  currency: currencyProp,
  onLogout,
}) => {
  const { t } = usePublicLang();
  const [moOpen, setMoOpen] = useState(false);
  const workspace = useStaffWorkspaceOptional();
  const staff = staffProp || workspace?.staff;
  const permissions = permissionsProp || workspace?.permissions;
  const businessId = businessIdProp || workspace?.businessId || staff?.businessId || '';
  const businessName = businessNameProp || workspace?.businessName || 'Business';
  const currency = currencyProp || workspace?.currency || '₦';

  const [page, setPage] = useState<PageId>('home');
  // terminal default applied after mode resolve
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; visible: boolean }>({
    message: '',
    visible: false,
  });
  const [shiftStart] = useState(() => Date.now());
  const [shiftElapsed, setShiftElapsed] = useState('0h 0m');
  const [experienceMode, setExperienceMode] = useState<StaffExperienceMode>('standard');
  const isTerminal = experienceMode === 'terminal' || experienceMode === 'demo';

  useEffect(() => {
    const tick = () => {
      const mins = Math.floor((Date.now() - shiftStart) / 60000);
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      setShiftElapsed(`${h}h ${m}m`);
    };
    tick();
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, [shiftStart]);

  useEffect(() => {
    const mode = resolveStaffExperienceMode();
    setExperienceMode(mode);
    if (mode === 'terminal' || mode === 'demo') {
      const root = document.documentElement;
      root.setAttribute('data-staff-theme', 'busmo-one');
      document.body.setAttribute('data-staff-theme', 'busmo-one');
      setPage((p) => (p === 'home' ? 'terminal' : p));
    }
    // Standard portal: theme applied by the staff-theme effect below (supports light/dark)
    return () => {
      document.documentElement.removeAttribute('data-staff-theme');
      document.body.removeAttribute('data-staff-theme');
    };
  }, []);



  const showToast = (message: string) => {
    setToast({ message, visible: true });
    setTimeout(() => setToast({ message: '', visible: false }), 3000);
  };

  const navigate = (newPage: PageId) => {
    setPage(newPage);
    setSidebarOpen(false);
  };

  const toggleSidebar = () => setSidebarOpen((prev) => !prev);

  const getGreeting = () => {
    const hour = new Date().getHours();
    const name = staff?.firstName || staff?.name?.split(' ')[0] || t('there');
    if (hour < 12) return t('Good morning, {name}', { name });
    if (hour < 17) return t('Good afternoon, {name}', { name });
    return t('Good evening, {name}', { name });
  };

  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>(() => {
    if (typeof window !== 'undefined') {
      return (
        (localStorage.getItem('staff-theme') as 'light' | 'dark' | 'system') ||
        'light'
      );
    }
    return 'light';
  });

  // Resolved light/dark actually on screen (system → OS preference)
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

  // Two-state switch: flips what the user currently sees. The old
  // light → dark → system cycle left phones in OS dark mode stuck dark
  // with the switch showing "off".
  const toggleTheme = () => {
    const next: 'light' | 'dark' = resolvedTheme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('staff-theme', next);
    } catch {
      /* ignore */
    }
    setTheme(next);
  };

  useEffect(() => {
    const applyTheme = (themeValue: 'light' | 'dark' | 'system') => {
      let actualTheme: 'light' | 'dark';
      if (themeValue === 'system') {
        actualTheme = window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
      } else {
        actualTheme = themeValue;
      }
      const root = document.documentElement;
      const isDark = actualTheme === 'dark';
      for (const el of [root, document.body]) {
        el.setAttribute('data-theme', actualTheme);
        el.classList.toggle('dark', isDark);
      }
      // Terminal / demo use the Busmo One touch layout; its colours follow
      // the same light/dark tokens as the standard portal.
      const mode = resolveStaffExperienceMode();
      const staffTheme = mode === 'terminal' || mode === 'demo' ? 'busmo-one' : actualTheme;
      root.setAttribute('data-staff-theme', staffTheme);
      document.body.setAttribute('data-staff-theme', staffTheme);
      setResolvedTheme(actualTheme);
      try {
        root.style.colorScheme = actualTheme;
      } catch {
        /* ignore */
      }
    };

    applyTheme(theme);
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (theme === 'system') applyTheme(theme);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [theme]);

  if (!staff || !permissions || !businessId) {
    return (
      <div className="sc-auth-shell">
        <div className="sc-auth-card">
          <CounterLoading label={t('Session expired or incomplete. Please sign in again.')} />
        </div>
      </div>
    );
  }

  return (
    <div className={isTerminal ? "app b1-shell" : "app"}>
      <div
        className={`mob-ov${sidebarOpen ? ' show' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {!isTerminal && (
        <Sidebar
          page={page}
          onChangePage={navigate}
          permissions={permissions}
          open={sidebarOpen}
          staffName={staff.name}
          staffInitials={staff.initials}
          onAskMo={() => setMoOpen(true)}
        />
      )}

      <div className="main">
        {!isTerminal && (
          <Topbar
            staff={staff}
            onToggleSidebar={toggleSidebar}
            onLogout={onLogout}
            businessName={businessName}
          />
        )}

        {!isTerminal && (
          <div className="sc-owner-strip">
            <span>
              {t('Linked business')}: <strong>{businessName}</strong>
            </span>
            <span className="sc-owner-note">
              {t('The owner sees every sale, stock change and expense instantly.')}
            </span>
            <PublicLanguagePicker />
          </div>
        )}

        {isTerminal && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              padding: '6px 12px 0',
            }}
          >
            <PublicLanguagePicker dark />
          </div>
        )}

        <div className={isTerminal ? 'main-scroll b1-body' : 'main-scroll'}>
          {page === 'home' &&
            (isTerminal ? (
              <CompactStaffHome
                staffName={staff.name}
                businessName={businessName}
                businessId={businessId}
                staffId={staff.id}
                currency={currency}
                shiftElapsed={shiftElapsed}
                permissions={permissions}
                onNav={(p) => navigate(p === 'sale' ? 'terminal' : p)}
              />
            ) : (
              <HomePage
                greeting={getGreeting()}
                salesTotal={0}
                transactions={0}
                itemsSold={0}
                permissions={permissions}
                shiftElapsed={shiftElapsed}
                onNav={navigate}
                onToast={showToast}
                staffId={staff.id}
                businessId={businessId}
                currency={currency}
              />
            ))}
          {page === 'terminal' &&
            (permissions.sale || permissions.terminal ? (
              <TerminalModePage
                businessId={businessId}
                staffId={staff.id}
                staffName={staff.name}
                staffRole={staff.role}
                businessName={businessName}
                currency={currency}
                onExit={() => navigate('home')}
                canCreateProducts={Boolean(permissions.receive || permissions.inv)}
              />
            ) : (
              <LockedPage pageName={t('Busmo One')} />
            ))}
          {page === 'sale' &&
            (permissions.sale ? (
              <SalePage
                businessId={businessId}
                staffId={staff.id}
                staffName={staff.name}
                staffRole={staff.role}
                currency={currency}
                onComplete={() => showToast(t('Sale recorded for {business}', { business: businessName }))}
              />
            ) : (
              <LockedPage pageName={t('Record Sale')} />
            ))}
          {page === 'inv' && (
            <InventoryPage hasAccess={permissions.inv} businessId={businessId} currency={currency} staffId={staff?.id} staffName={staff?.name} />
          )}
          {page === 'hist' && (
            <HistoryPage
              hasAccess={permissions.hist}
              sessionSales={[]}
              businessId={businessId}
              staffId={staff.id}
              currency={currency}
            />
          )}
          {page === 'atd' && (
            <AttendancePage
              hasAccess={permissions.atd}
              businessId={businessId}
              staffId={staff.id}
              staffName={staff.name}
            />
          )}
          {page === 'msg' && (
            <MessagesPage
              hasAccess={permissions.msg}
              businessId={businessId}
              staffId={staff.id}
            />
          )}

          {page === 'customers' && (
            <CustomersPage hasAccess={!!permissions.customers} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'credit' && (
            <CreditPage hasAccess={!!permissions.credit} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'returns' && (
            <ReturnsPage hasAccess={!!permissions.returns} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'receive' && (
            <ReceiveStockPage hasAccess={!!permissions.receive} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'expenses' && (
            <ExpensesPage hasAccess={!!permissions.expenses} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'shift' && (
            <ShiftClosePage hasAccess={!!permissions.shift} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'expiry' && (
            <ExpiryPage hasAccess={!!permissions.expiry} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'production' && (
            <ProductionPage hasAccess={!!permissions.production} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'menu' && (
            <MenuAssistPage hasAccess={!!permissions.menu} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'material' && (
            <MaterialCollectionPage
              hasAccess={!!permissions.material}
              businessId={businessId}
              staffId={staff.id}
              staffName={staff.name}
              currency={currency}
            />
          )}
          {page === 'transfers' && (
            <TransfersPage hasAccess={!!permissions.transfers} businessId={businessId} staffId={staff.id} staffName={staff.name} />
          )}
          {page === 'settings' && (
            <SettingsPage
              staff={staff}
              theme={resolvedTheme}
              onToggleTheme={toggleTheme}
              onLogout={onLogout}
              onToast={showToast}
              businessName={businessName}
            />
          )}
        </div>
      </div>

      {!isTerminal && (
      <BottomNav
        page={page}
        permissions={permissions}
        onNav={navigate}
        onToast={showToast}
        onAskMo={() => setMoOpen(true)}
      />
      )}

      <Toast
        message={toast.message}
        visible={toast.visible}
        onClose={() => setToast({ ...toast, visible: false })}
      />
      <NetworkStatusStyles />
      {isTerminal && (
        <TerminalBottomNav
          page={page}
          permissions={permissions}
          onChange={navigate}
          onLocked={showToast}
          onAskMo={() => setMoOpen(true)}
        />
      )}
      <NetworkStatus />
      <MoSheet
        open={moOpen}
        permissions={permissions}
        onClose={() => setMoOpen(false)}
        onNav={navigate}
        onLocked={showToast}
      />
    </div>
  );
};

export const StaffDashboard: React.FC<StaffDashboardProps> = (props) => (
  <PublicLangProvider>
    <StaffDashboardInner {...props} />
  </PublicLangProvider>
);

export default StaffDashboard;
