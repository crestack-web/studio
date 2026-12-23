'use client';

// Language provider for public/auth pages (pricing, login, signup,
// onboarding, subscribe, help, legal…). Shares the busmo-lang cookie +
// localStorage key with the welcome page and dashboard, so a language
// picked anywhere follows the visitor everywhere. Resolution order:
// ?lang= → cookie → localStorage → browser language → timezone country
// → English (same signals as src/app/welcome/i18n.ts).

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  TIMEZONE_TO_COUNTRY,
  resolveWelcomeLang,
} from '@/app/welcome/i18n';
import { BUSMO_LANGS, isBusmoLang, tx, type BusmoLang } from './strings';

interface PublicLangValue {
  lang: BusmoLang;
  setLang: (code: BusmoLang) => void;
  t: (source: string, params?: Record<string, string | number>) => string;
}

const PublicLangContext = createContext<PublicLangValue | null>(null);

function detectInitialLang(): BusmoLang {
  try {
    const query = new URLSearchParams(window.location.search).get('lang');
    if (isBusmoLang(query)) return query.toLowerCase() as BusmoLang;
    const cookie = document.cookie
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith('busmo-lang='))
      ?.slice('busmo-lang='.length);
    if (isBusmoLang(cookie)) return cookie.toLowerCase() as BusmoLang;
    const saved = localStorage.getItem('busmo-lang');
    if (isBusmoLang(saved)) return saved.toLowerCase() as BusmoLang;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return resolveWelcomeLang({
      country: TIMEZONE_TO_COUNTRY[timezone] ?? null,
      acceptLanguage: (navigator.languages?.length
        ? navigator.languages
        : [navigator.language]
      ).join(','),
    }).lang;
  } catch {
    return 'en';
  }
}

export function PublicLangProvider({ children }: { children: React.ReactNode }) {
  const parent = useContext(PublicLangContext);
  if (parent) return <>{children}</>;
  return <PublicLangProviderInner>{children}</PublicLangProviderInner>;
}

function PublicLangProviderInner({ children }: { children: React.ReactNode }) {
  // Start in English for a stable first paint, then switch on mount —
  // these are client pages without server geo headers.
  const [lang, setLangState] = useState<BusmoLang>('en');
  const userPicked = useRef(false);

  useEffect(() => {
    if (!userPicked.current) setLangState(detectInitialLang());
  }, []);

  const setLang = useCallback((code: BusmoLang) => {
    userPicked.current = true;
    setLangState(code);
    try {
      document.cookie = `busmo-lang=${code}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      localStorage.setItem('busmo-lang', code);
    } catch {
      /* storage unavailable — language still switches for this visit */
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
  }, [lang]);

  const t = useCallback<PublicLangValue['t']>(
    (source, params) => tx(lang, source, params),
    [lang],
  );

  const rtl = BUSMO_LANGS.find((l) => l.code === lang)?.rtl;

  return (
    <PublicLangContext.Provider value={{ lang, setLang, t }}>
      <div dir={rtl ? 'rtl' : 'ltr'} lang={lang}>
        {children}
      </div>
    </PublicLangContext.Provider>
  );
}

/** Safe outside the provider: English with a no-op setter. */
export function usePublicLang(): PublicLangValue & { hasProvider: boolean } {
  const ctx = useContext(PublicLangContext);
  // Outside a provider (shared chrome on legacy pages), still follow the
  // visitor's saved language instead of forcing English.
  const [detected, setDetected] = useState<BusmoLang>('en');
  useEffect(() => {
    if (!ctx) setDetected(detectInitialLang());
  }, [ctx]);
  if (ctx) return { ...ctx, hasProvider: true };
  return {
    lang: detected,
    setLang: () => {},
    t: (source, params) => tx(detected, source, params),
    hasProvider: false,
  };
}

/** Compact language picker for public/auth pages (inline styles so it
 *  works on pages that don't load the welcome stylesheet). */
export function PublicLanguagePicker({ dark = false }: { dark?: boolean }) {
  const { lang, setLang, t, hasProvider } = usePublicLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!hasProvider) return null;
  const current = BUSMO_LANGS.find((l) => l.code === lang) ?? BUSMO_LANGS[0];

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        aria-label={t('Select language')}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 6,
          padding: '7px 12px', borderRadius: 999, cursor: 'pointer',
          fontSize: 13, fontWeight: 600,
          border: dark ? '1px solid rgba(255,255,255,.35)' : '1px solid #E8E8F0',
          background: dark ? 'transparent' : '#fff',
          color: dark ? '#fff' : '#0A0A0F',
        }}
      >
        <span aria-hidden="true">{current.flag}</span>
        <span>{current.name}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label={t('Select language')}
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', insetInlineEnd: 0,
            zIndex: 60, minWidth: 180, padding: 6, borderRadius: 14,
            background: '#fff', border: '1px solid #E8E8F0',
            boxShadow: '0 16px 40px rgba(10,10,15,.16)',
          }}
        >
          {BUSMO_LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              role="option"
              aria-selected={l.code === lang}
              onClick={() => {
                setLang(l.code);
                setOpen(false);
              }}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                padding: '8px 10px', borderRadius: 10, border: 'none',
                cursor: 'pointer', fontSize: 14, textAlign: 'start',
                background: l.code === lang ? '#F4F0FF' : 'transparent',
                color: '#0A0A0F', fontWeight: l.code === lang ? 700 : 500,
              }}
            >
              <span aria-hidden="true">{l.flag}</span>
              <span>{l.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
