'use client';

// Welcome-page language provider. The server already resolved the
// visitor's country → language (see ../i18n.ts and ../page.tsx), so the
// first paint is in the right language. Picking another language in the
// nav re-renders the whole page instantly and is remembered in the
// busmo-lang cookie (shared with the dashboard's localStorage key).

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
  WELCOME_LANGUAGES,
  isWelcomeLang,
  resolveWelcomeLang,
  type WelcomeLang,
} from '../i18n';
import { translateWelcome, type WelcomeKey } from '../translations';
import { FALLBACK_RATES, type FxRates } from '../currency';

interface WelcomeLangValue {
  lang: WelcomeLang;
  country: string | null;
  fxRates: FxRates;
  setLang: (code: WelcomeLang) => void;
  t: (key: WelcomeKey, params?: Record<string, string | number>) => string;
}

const WelcomeLangContext = createContext<WelcomeLangValue | null>(null);

export function WelcomeLangProvider({
  initialLang,
  initialCountry,
  serverDetected,
  fxRates,
  children,
}: {
  initialLang: WelcomeLang;
  initialCountry: string | null;
  fxRates?: FxRates;
  /** True when the server had a geo header / cookie / ?lang= to go on. */
  serverDetected: boolean;
  children: React.ReactNode;
}) {
  const [lang, setLangState] = useState<WelcomeLang>(initialLang);
  const [country, setCountry] = useState<string | null>(initialCountry);
  const userPicked = useRef(false);

  const setLang = useCallback((code: WelcomeLang) => {
    userPicked.current = true;
    setLangState(code);
    try {
      document.cookie = `busmo-lang=${code}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      localStorage.setItem('busmo-lang', code);
    } catch {
      /* storage unavailable — language still switches for this visit */
    }
  }, []);

  // Fallback for hosting without a geo header (local dev, non-Vercel):
  // detect from the browser once, on mount, unless the server already
  // detected a country or the visitor has a saved choice.
  useEffect(() => {
    if (serverDetected || userPicked.current) return;
    try {
      const saved = localStorage.getItem('busmo-lang');
      if (isWelcomeLang(saved)) {
        setLangState(saved);
        return;
      }
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const detectedCountry = TIMEZONE_TO_COUNTRY[timezone] ?? null;
      const resolved = resolveWelcomeLang({
        country: detectedCountry,
        acceptLanguage: (navigator.languages?.length ? navigator.languages : [navigator.language]).join(','),
      });
      setCountry(resolved.country);
      setLangState(resolved.lang);
    } catch {
      /* keep the server-rendered language */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
  }, [lang]);

  const t = useCallback(
    (key: WelcomeKey, params?: Record<string, string | number>) =>
      translateWelcome(lang, key, params),
    [lang],
  );

  const rtl = WELCOME_LANGUAGES.find((l) => l.code === lang)?.rtl;

  return (
    <WelcomeLangContext.Provider value={{ lang, country, fxRates: fxRates ?? FALLBACK_RATES, setLang, t }}>
      <div dir={rtl ? 'rtl' : 'ltr'} lang={lang}>
        {children}
      </div>
    </WelcomeLangContext.Provider>
  );
}

/**
 * Safe outside the provider (SiteChrome/AskMO are also used on pricing,
 * seller, privacy…): falls back to English with a no-op setter, so those
 * pages keep working unchanged until they opt into detection.
 */
export function useWelcomeLang(): WelcomeLangValue & { hasProvider: boolean } {
  const ctx = useContext(WelcomeLangContext);
  if (ctx) return { ...ctx, hasProvider: true };
  return {
    lang: 'en',
    country: null,
    fxRates: FALLBACK_RATES,
    setLang: () => {},
    t: (key, params) => translateWelcome('en', key, params),
    hasProvider: false,
  };
}

/** Instant language picker for the welcome nav. */
export function WelcomeLanguagePicker() {
  const { lang, setLang, t, hasProvider } = useWelcomeLang();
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
  const current = WELCOME_LANGUAGES.find((l) => l.code === lang) ?? WELCOME_LANGUAGES[0];

  return (
    <div className="langpick" ref={ref}>
      <button
        type="button"
        className="langpick-btn"
        aria-label={t('nav.language')}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">{current.flag}</span>
        <span className="langpick-name">{current.name}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="langpick-menu" role="listbox" aria-label={t('nav.language')}>
          {WELCOME_LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              role="option"
              aria-selected={l.code === lang}
              className={l.code === lang ? 'langpick-item is-current' : 'langpick-item'}
              onClick={() => {
                setLang(l.code);
                setOpen(false);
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
