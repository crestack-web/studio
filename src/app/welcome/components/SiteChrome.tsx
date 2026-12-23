'use client';

import React from 'react';
import { useWelcomeLang, WelcomeLanguagePicker } from './WelcomeLang';
import { translateWelcome, type WelcomeKey } from '../translations';
import { PublicLanguagePicker, usePublicLang } from '@/lib/i18n/PublicLang';

/** Chrome copy follows the welcome provider on /welcome, and the public
 *  provider on pricing/privacy/etc. (same cookie, same languages). */
function useChromeT(): (key: WelcomeKey) => string {
  const welcome = useWelcomeLang();
  const pub = usePublicLang();
  if (welcome.hasProvider) return welcome.t;
  return (key) => translateWelcome(pub.lang, key);
}

/** Shared links for all public marketing pages. */
export const SIGNUP_URL = '/welcome/signup';
export const LOGIN_URL = '/login';
export const PRICING_URL = '/pricing';
export const HOME_URL = '/welcome';
export const WHATSAPP_URL =
  'https://wa.me/2349124559388?text=' +
  encodeURIComponent("Hi Busmo — I'd like to talk about using Busmo for my business.");

export const SOCIALS = [
  {
    label: 'X (Twitter)',
    href: 'https://x.com/busmohq',
    path: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
  },
  {
    label: 'Instagram',
    href: 'https://instagram.com/busmodotio',
    path: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z',
  },
  {
    label: 'TikTok',
    href: 'https://tiktok.com/@busmodotio',
    path: 'M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 00-.79-.05A6.34 6.34 0 003.15 15.2a6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.34-6.34V8.87a8.28 8.28 0 004.76 1.5v-3.4a4.85 4.85 0 01-1-.08z',
  },
  {
    label: 'YouTube',
    href: 'https://youtube.com/@busmodotio',
    path: 'M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  },
] as const;

/** The welcome-page nav. `sectionBase` keeps anchors working off the welcome page. */
export function SiteNav({ sectionBase = '/welcome' }: { sectionBase?: string }) {
  const t = useChromeT();
  const { hasProvider } = useWelcomeLang();
  return (
    <nav className="nav" aria-label={t('nav.main')}>
      <a className="logo" href="/" aria-label={t('nav.home')}>
        <img src="/welcome/welcome-logo.png" alt="Busmo" />
      </a>
      <div className="nl">
        <a className="h" href={`${sectionBase}#money`}>{t('nav.money')}</a>
        <a className="h" href={`${sectionBase}#terminal`}>{t('nav.terminal')}</a>
        <a className="h" href={`${sectionBase}#start`}>{t('nav.how')}</a>
        <a href={LOGIN_URL}>{t('nav.signin')}</a>
        <a className="btn s" href={SIGNUP_URL}>
          <span className="cta-long">{t('nav.trialLong')}</span>
          <span className="cta-short">{t('nav.trialShort')}</span>
        </a>
        {hasProvider ? <WelcomeLanguagePicker /> : <PublicLanguagePicker />}
      </div>
    </nav>
  );
}

/** The welcome-page footer, including social icons. */
export function SiteFooter() {
  const t = useChromeT();
  return (
    <footer className="foot">
      <span>© 2026 Busmo</span>
      <div className="socials" aria-label={t('footer.social')}>
        {SOCIALS.map((social) => (
          <a
            key={social.label}
            className="social-link"
            href={social.href}
            target="_blank"
            rel="noreferrer"
            aria-label={social.label}
          >
            <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16" aria-hidden="true">
              <path d={social.path} />
            </svg>
          </a>
        ))}
      </div>
      <span><a href="/privacy">{t('footer.privacy')}</a> · <a href="/terms">{t('footer.terms')}</a></span>
    </footer>
  );
}

/** Centered closing panel used on secondary public pages. */
export function SiteCta({
  title,
  text,
}: {
  title?: string;
  text?: string;
}) {
  const t = useChromeT();
  return (
    <section className="cta">
      <h2>{title ?? t('cta.title')}</h2>
      <p className="lead">{text ?? t('cta.text')}</p>
      <div className="row">
        <a className="btn" href={SIGNUP_URL}>{t('cta.trial')}</a>
        <a className="btn o" href={WHATSAPP_URL} target="_blank" rel="noreferrer">{t('cta.whatsapp')}</a>
      </div>
    </section>
  );
}
