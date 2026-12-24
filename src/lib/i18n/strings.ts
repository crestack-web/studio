// Shared source-string translations for every Busmo surface outside the
// welcome page (which has its own typed dictionary in
// src/app/welcome/translations.ts) and the dashboard key dictionary
// (src/app/owner/dashboard/translations.ts).
//
// Keys are the exact English source strings, so a call site reads as
// tx(lang, 'Record sale') and scripts/check-i18n.mjs can verify that
// every literal used in a covered file exists in all 9 dictionaries.
// Brand/plan names (Busmo, MO, Money Control, Starter, Growth,
// Business, Enterprise, Paystack, WhatsApp) and ₦ amounts stay as-is.
// Interpolation uses {name} placeholders, same as the other systems.

import fr from './fr.json';
import ha from './ha.json';
import sw from './sw.json';
import yo from './yo.json';
import ig from './ig.json';
import am from './am.json';
import ar from './ar.json';
import zu from './zu.json';
import af from './af.json';

export type BusmoLang =
  | 'en' | 'fr' | 'ha' | 'sw' | 'yo' | 'ig' | 'am' | 'ar' | 'zu' | 'af';

export const BUSMO_LANGS: { code: BusmoLang; name: string; flag: string; rtl?: boolean }[] = [
  { code: 'en', name: 'English', flag: '🌐' },
  { code: 'fr', name: 'Français', flag: '🇫🇷' },
  { code: 'ha', name: 'Hausa', flag: '🇳🇬' },
  { code: 'sw', name: 'Kiswahili', flag: '🇰🇪' },
  { code: 'yo', name: 'Yorùbá', flag: '🇳🇬' },
  { code: 'ig', name: 'Igbo', flag: '🇳🇬' },
  { code: 'am', name: 'አማርኛ', flag: '🇪🇹' },
  { code: 'ar', name: 'عربي', flag: '🇸🇦', rtl: true },
  { code: 'zu', name: 'isiZulu', flag: '🇿🇦' },
  { code: 'af', name: 'Afrikaans', flag: '🇿🇦' },
];

const DICTS: Record<Exclude<BusmoLang, 'en'>, Record<string, string>> = {
  fr, ha, sw, yo, ig, am, ar, zu, af,
};

export function isBusmoLang(value: string | null | undefined): value is BusmoLang {
  return !!value && BUSMO_LANGS.some((l) => l.code === value.toLowerCase());
}

/** Translate an English source string; falls back to English if absent. */
export function tx(
  lang: BusmoLang,
  source: string,
  params?: Record<string, string | number>,
): string {
  let text = lang === 'en' ? source : DICTS[lang][source] ?? source;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}
