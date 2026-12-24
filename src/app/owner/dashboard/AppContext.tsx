'use client';

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  useEffect,
  ReactNode,
} from 'react';
import { LangProvider } from './LangContext';
import { getSupabase } from '@/lib/supabase';
import { resolveOwnedBusinessId, backfillUserBusinessId } from '@/lib/resolve-business-scope';
import { ensureFirebaseAuth } from '@/lib/ensure-firebase-auth';
import { initializeFirebase } from '@/firebase';
import { doc, getDoc } from 'firebase/firestore';

type User = {
  initials: string;
  shortName: string;
  role: string;
  plan: string;
  id: string;
  name: string;
  email: string;
  avatarContent: string;
  avatarStyle: {
    background: string;
    color: string;
  };
  photoURL?: string;
  businessId?: string;
};

import { PageId, Theme } from '.';
import type { AppNotification } from './notificationTypes';
import { showDeviceNotification } from '@/lib/deviceNotifications';
import {
  loadStoredNotifications,
  saveStoredNotifications,
} from './notificationTypes';
import {
  loadRealNotifications,
  persistNotification,
  markNotificationReadRemote,
  markAllNotificationsReadRemote,
} from '@/lib/notifications-service';

type AvatarOption = {
  content: string;
  bg: string;
  color: string;
};

type ToastState = {
  message: string;
  visible: boolean;
};

interface AppContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  activePage: PageId;
  navigateTo: (page: PageId) => void;
  sidebarCollapsed: boolean;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  openSidebar: () => void;
  closeSidebar: () => void;
  toast: ToastState;
  showToast: (message: string) => void;
  user: User;
  openAvatarModal: () => void;
  closeAvatarModal: () => void;
  avatarModalOpen: boolean;
  saveAvatar: (option: AvatarOption) => void;
  notificationsVisible: boolean;
  toggleNotifications: () => void;
  dismissNotifications: () => void;
  notifications: AppNotification[];
  unreadNotificationCount: number;
  notificationsPanelOpen: boolean;
  openNotificationsPanel: () => void;
  closeNotificationsPanel: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
  pushNotification: (n: Omit<AppNotification, 'id' | 'createdAt' | 'read'> & { id?: string }) => void;
  aiPanelOpen: boolean;
  toggleAIPanel: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    try { return (localStorage.getItem('busmo-theme') as Theme) || 'light'; }
    catch { return 'light'; }
  });

  useEffect(() => {
    const applyTheme = (themeValue: Theme) => {
      let actualTheme: 'light' | 'dark';
      if (themeValue === 'system') {
        actualTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      } else {
        actualTheme = themeValue;
      }
      document.documentElement.setAttribute('data-theme', actualTheme);
    };
    applyTheme(theme);
    localStorage.setItem('busmo-theme', theme);
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (theme === 'system') applyTheme(theme);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev: Theme) => {
      if (prev === 'light') return 'dark';
      if (prev === 'dark') return 'system';
      return 'light';
    });
  }, []);

  const [activePage, setActivePage] = useState<PageId>('home');

  // Payment returns land on /owner/dashboard?walletFunded=1 (wallet/payroll
  // funding) or ?moCredits=1 (MO Sales credits). The verify calls live in
  // WalletPage/MoSalesPage, so open that page on arrival — otherwise the
  // payment is never verified unless the owner happens to navigate there.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('walletFunded') === '1') setActivePage('wallet');
      else if (params.get('moCredits') === '1') setActivePage('mo-sales');
    } catch { /* ignore */ }
  }, []);

  const navigateTo = useCallback((page: PageId) => {
    setActivePage(page);
    setSidebarOpen(false);
  }, []);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const toggleSidebar = useCallback(() => setSidebarCollapsed(prev => !prev), []);
  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const [toast, setToast] = useState<ToastState>({ message: '', visible: false });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, visible: true });
    toastTimer.current = setTimeout(() => {
      setToast(prev => ({ ...prev, visible: false }));
    }, 2800);
  }, []);

  const [user, setUser] = useState<User>({
    initials: '..',
    shortName: 'Loading...',
    role: 'Owner',
    plan: 'Free',
    id: '',
    name: '',
    email: '',
    avatarContent: '👤',
    avatarStyle: { background: '#6B3FE7', color: '#fff' },
    photoURL: undefined,
    businessId: undefined,
  });

  const loadUser = useCallback(async (userId: string, userEmail: string, metadata: Record<string, any> | undefined, _firestore?: any) => {
    const firestoreUid = metadata?.firebase_uid || userId;
    const emailNorm = (userEmail || '').trim().toLowerCase();
    try {
      const supabase = getSupabase();
      let sbData: any = null;
      const byId = await supabase.from('users').select('*').eq('id', userId).maybeSingle();
      if (byId.data) sbData = byId.data;
      if (!sbData && firestoreUid && firestoreUid !== userId) {
        const byFb = await supabase.from('users').select('*').eq('id', firestoreUid).maybeSingle();
        if (byFb.data) {
          const rowEmail = String(byFb.data.email || '').trim().toLowerCase();
          if (!emailNorm || !rowEmail || rowEmail === emailNorm) sbData = byFb.data;
        }
      }
      if (!sbData && emailNorm) {
        const byEmail = await supabase.from('users').select('*').ilike('email', emailNorm).limit(5);
        const match = (byEmail.data || []).find((row: any) => {
          const idOk = row.id === userId || row.id === firestoreUid;
          const emailOk = String(row.email || '').trim().toLowerCase() === emailNorm;
          return idOk && emailOk;
        });
        if (match) sbData = match;
      }
      const roleLc = String(sbData?.role || metadata?.role || 'Owner').toLowerCase();
      const looksLikeStaff =
        roleLc === 'staff' || roleLc === 'cashier' || roleLc === 'manager' ||
        Boolean(metadata?.staffId || metadata?.staff_id || sbData?.staffId || sbData?.staff_id);
      let resolvedBusinessId: string | undefined;
      try {
        const owned = await resolveOwnedBusinessId(userId, {
          firebaseUid: firestoreUid !== userId ? firestoreUid : undefined,
          email: emailNorm,
        });
        if (owned) resolvedBusinessId = owned;
      } catch (e) {
        console.warn('[loadUser] resolveOwnedBusinessId failed', e);
      }
      if (!resolvedBusinessId) {
        const candidate = (sbData?.businessId || sbData?.business_id || metadata?.businessId || metadata?.business_id || '') as string;
        if (candidate && !looksLikeStaff) resolvedBusinessId = String(candidate);
      }
      if (!resolvedBusinessId && !looksLikeStaff) resolvedBusinessId = userId;
      if (resolvedBusinessId && !looksLikeStaff) {
        backfillUserBusinessId(userId, resolvedBusinessId).catch(() => {});
      }
      const displayName =
        (metadata?.full_name || metadata?.name) ||
        sbData?.displayName || sbData?.display_name ||
        sbData?.businessName || sbData?.business_name ||
        (sbData?.firstName ? `${sbData.firstName} ${sbData.lastName || ''}`.trim() : '') ||
        (emailNorm ? emailNorm.split('@')[0] : '') || 'User';
      const firstName = String(displayName).split(' ')[0] || 'User';
      const sbMeta = sbData?.metadata && typeof sbData.metadata === 'object' ? sbData.metadata : {};
      const photoURL =
        sbData?.avatar_url || sbData?.photoURL || sbData?.photo_url ||
        sbMeta.photoURL || sbMeta.avatar_url || metadata?.photoURL || metadata?.avatar_url || null;
      const avatarContent =
        (typeof photoURL === 'string' && photoURL ? photoURL : null) ||
        sbMeta.avatarContent || metadata?.avatarContent || sbData?.avatarContent || '👤';
      const avatarBg =
        (typeof photoURL === 'string' && photoURL ? photoURL : null) ||
        sbMeta.avatarBg || metadata?.avatarBg || sbData?.avatarBg || '#6B3FE7';
      const avatarColor = sbMeta.avatarColor || metadata?.avatarColor || sbData?.avatarColor || '#fff';
      setUser({
        initials: (firstName.charAt(0) + (String(displayName).split(' ')[1]?.charAt(0) || '')).toUpperCase(),
        shortName: firstName,
        role: looksLikeStaff ? String(sbData?.role || metadata?.role || 'Staff') : String(sbData?.role || metadata?.role || 'Owner'),
        plan: sbData?.plan || 'Free',
        id: userId,
        name: displayName,
        email: userEmail || sbData?.email || '',
        avatarContent: String(avatarContent),
        avatarStyle: { background: String(avatarBg), color: String(avatarColor) },
        photoURL: photoURL ? String(photoURL) : undefined,
        businessId: resolvedBusinessId,
      });
    } catch (error) {
      console.error('Error loading user data:', error);
      setUser({
        initials: '..', shortName: 'User', role: 'Owner', plan: 'Free', id: userId,
        name: userEmail?.split('@')[0] || 'User', email: userEmail || '',
        avatarContent: '👤', avatarStyle: { background: '#6B3FE7', color: '#fff' },
        photoURL: undefined, businessId: undefined,
      });
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        ensureFirebaseAuth().catch(() => {});
        loadUser(session.user.id, session.user.email || '', session.user.user_metadata);
      } else {
        setUser({
          initials: '..', shortName: '', role: 'Owner', plan: 'Free', id: '',
          name: '', email: '', avatarContent: '👤',
          avatarStyle: { background: '#6B3FE7', color: '#fff' },
          photoURL: undefined, businessId: undefined,
        });
      }
    });

    // Never wipe a fully-loaded user on routine auth events (TOKEN_REFRESHED, USER_UPDATED, etc.)
    // Only clear state on SIGNED_OUT. For same-user events, refresh profile in the background.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setUser({
          initials: '..', shortName: '', role: 'Owner', plan: 'Free', id: '',
          name: '', email: '', avatarContent: '👤',
          avatarStyle: { background: '#6B3FE7', color: '#fff' },
          photoURL: undefined, businessId: undefined,
        });
        return;
      }
      const uid = session.user.id;
      // Keep existing user in UI; only swap to skeleton if this is a different user
      setUser((prev) => {
        if (prev.id && prev.id === uid) return prev;
        return {
          initials: '..', shortName: '…', role: 'Owner', plan: 'Free',
          id: uid, name: '', email: session.user.email || '',
          avatarContent: '👤', avatarStyle: { background: '#6B3FE7', color: '#fff' },
          photoURL: undefined, businessId: undefined,
        };
      });
      ensureFirebaseAuth().catch(() => {});
      loadUser(uid, session.user.email || '', session.user.user_metadata);
    });
    return () => subscription.unsubscribe();
  }, [loadUser]);

  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const openAvatarModal = useCallback(() => setAvatarModalOpen(true), []);
  const closeAvatarModal = useCallback(() => setAvatarModalOpen(false), []);
  const saveAvatar = useCallback((option: AvatarOption) => {
    setUser(prev => ({
      ...prev,
      avatarContent: option.content,
      avatarStyle: { background: option.bg, color: option.color },
      photoURL: option.bg.startsWith('http') ? option.bg : undefined,
    }));
    setAvatarModalOpen(false);
  }, []);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsPanelOpen, setNotificationsPanelOpen] = useState(false);
  const [notifHydrated, setNotifHydrated] = useState(false);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const toggleNotifications = useCallback(() => setNotificationsPanelOpen((prev) => !prev), []);
  const dismissNotifications = useCallback(() => {
    setNotificationsVisible(false);
    try { localStorage.setItem('busmo-notifications-dismissed', 'true'); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const cached = loadStoredNotifications().filter((n) => !String(n.id).startsWith('seed-'));
    setNotifications(cached);
    setNotifHydrated(true);
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const real = await loadRealNotifications({ userId: user.id, businessId: user.businessId || null });
        if (cancelled) return;
        setNotifications((prev) => {
          const byId = new Map<string, (typeof prev)[0]>();
          for (const n of real) byId.set(n.id, n);
          for (const n of prev) {
            if (!byId.has(n.id) && Date.now() - n.createdAt < 120_000) byId.set(n.id, n);
          }
          return Array.from(byId.values())
            .filter((n) => !String(n.id).startsWith('seed-'))
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, 50);
        });
      } catch (e) {
        console.warn('[AppContext] loadRealNotifications', e);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id, user?.businessId]);

  useEffect(() => {
    if (!notifHydrated) return;
    saveStoredNotifications(notifications.filter((n) => !String(n.id).startsWith('seed-')));
  }, [notifications, notifHydrated]);

  const unreadNotificationCount = notifications.filter((n) => !n.read).length;
  const openNotificationsPanel = useCallback(() => setNotificationsPanelOpen(true), []);
  const closeNotificationsPanel = useCallback(() => setNotificationsPanelOpen(false), []);
  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    markNotificationReadRemote(id).catch(() => {});
  }, []);
  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (user?.id) {
      markAllNotificationsReadRemote({ userId: user.id, businessId: user.businessId || null }).catch(() => {});
    }
  }, [user?.id, user?.businessId]);
  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);
  const clearNotifications = useCallback(() => setNotifications([]), []);
  const pushNotification = useCallback(
    (n: Omit<AppNotification, 'id' | 'createdAt' | 'read'> & { id?: string }) => {
      const item: AppNotification = {
        id: n.id || `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: n.type, title: n.title, body: n.body, createdAt: Date.now(), read: false,
        href: n.href, category: n.category,
      };
      setNotifications((prev) => [item, ...prev.filter((x) => x.id !== item.id)].slice(0, 50));
      showDeviceNotification({ title: item.title, body: item.body, tag: item.id, url: '/owner/dashboard' }).catch(() => {});
      if (user?.id) {
        persistNotification({ userId: user.id, businessId: user.businessId || null, notification: item }).catch(() => {});
      }
    },
    [user?.id, user?.businessId]
  );

  const [aiPanelOpen, setAIPanelOpen] = useState(false);
  const toggleAIPanel = useCallback(() => setAIPanelOpen(prev => !prev), []);

  return (
    <LangProvider>
      <AppContext.Provider value={{
        theme, setTheme, toggleTheme, activePage, navigateTo,
        sidebarCollapsed, sidebarOpen, toggleSidebar, openSidebar, closeSidebar,
        toast, showToast, user, openAvatarModal, closeAvatarModal, avatarModalOpen, saveAvatar,
        notificationsVisible, toggleNotifications, dismissNotifications,
        notifications, unreadNotificationCount, notificationsPanelOpen,
        openNotificationsPanel, closeNotificationsPanel,
        markNotificationRead, markAllNotificationsRead, dismissNotification, clearNotifications,
        pushNotification, aiPanelOpen, toggleAIPanel,
      }}>
        {children}
      </AppContext.Provider>
    </LangProvider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

export default AppContext;
