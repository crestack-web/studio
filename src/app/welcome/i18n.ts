// Busmo welcome page — country detection + instant translation.
//
// The visitor's country is read on the server from the CDN geo header
// (Vercel in production, Cloudflare if the domain ever moves behind it),
// mapped to one of the languages Busmo already supports in the dashboard
// (see src/app/owner/dashboard/translations.ts), and the page is rendered
// in that language on first paint — no flash of English, no click needed.
//
// Resolution order:
//   1. ?lang=xx            explicit link (sharing / testing)
//   2. busmo-lang cookie   the visitor's own earlier choice in the picker
//   3. country             CDN geo header → primary language (below)
//   4. Accept-Language     browser language, if supported
//   5. English
//
// Multilingual English-official markets (Nigeria, Ghana, Kenya, Uganda,
// South Africa) stay in English by country alone — guessing Hausa vs
// Yorùbá vs Igbo from a Nigerian IP would be wrong for most visitors.
// Their browser language (ha/yo/ig/sw/zu/af) or the nav picker switches
// instantly, and that choice is remembered in the cookie.

export type WelcomeLang =
  | 'en' | 'fr' | 'ha' | 'sw' | 'yo' | 'ig' | 'am' | 'ar' | 'zu' | 'af';

export const WELCOME_LANGUAGES: {
  code: WelcomeLang;
  name: string;
  flag: string;
  rtl?: boolean;
}[] = [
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

const SUPPORTED = new Set<string>(WELCOME_LANGUAGES.map((l) => l.code));

export function isWelcomeLang(value: string | null | undefined): value is WelcomeLang {
  return !!value && SUPPORTED.has(value.toLowerCase());
}

/**
 * Country (ISO 3166-1 alpha-2) → language the welcome page opens in.
 * Only countries where one supported language is the clear primary
 * language of commerce are listed; everywhere else falls through to
 * Accept-Language, then English.
 */
export const COUNTRY_TO_LANG: Record<string, WelcomeLang> = {
  // Francophone Africa + France/Belgium/Switzerland/Canada-fr handled by
  // Accept-Language for CA/BE/CH (bilingual), so they are not forced here.
  SN: 'fr', CI: 'fr', ML: 'fr', BF: 'fr', NE: 'fr', TG: 'fr', BJ: 'fr',
  CM: 'fr', GA: 'fr', CG: 'fr', CD: 'fr', CF: 'fr', TD: 'fr', GN: 'fr',
  MG: 'fr', DJ: 'fr', KM: 'fr', MR: 'fr', RW: 'fr', BI: 'fr', FR: 'fr',
  MC: 'fr', LU: 'fr', HT: 'fr',
  // Arabic-primary
  EG: 'ar', MA: 'ar', DZ: 'ar', TN: 'ar', LY: 'ar', SD: 'ar', SA: 'ar',
  AE: 'ar', QA: 'ar', KW: 'ar', OM: 'ar', BH: 'ar', JO: 'ar', LB: 'ar',
  IQ: 'ar', YE: 'ar', SY: 'ar', PS: 'ar',
  // Amharic
  ET: 'am',
  // Kiswahili-primary (Kenya/Uganda are English-official: browser decides)
  TZ: 'sw',
  // English-official markets — explicit so the intent is documented and
  // Accept-Language below them can still pick ha/yo/ig/sw/zu/af.
  NG: 'en', GH: 'en', KE: 'en', UG: 'en', ZA: 'en', ZM: 'en', ZW: 'en',
  BW: 'en', NA: 'en', LR: 'en', SL: 'en', GM: 'en', MW: 'en', MU: 'en',
  GB: 'en', US: 'en', IE: 'en', AU: 'en', NZ: 'en',
};

/** Countries where English is official but a local supported language is
 *  common enough that the browser language should win over the country. */
const BROWSER_WINS_COUNTRIES = new Set(['NG', 'GH', 'KE', 'UG', 'ZA', 'CM', 'RW', 'BI', 'MR', 'DJ', 'KM']);

export function langFromCountry(country: string | null | undefined): WelcomeLang | null {
  if (!country) return null;
  return COUNTRY_TO_LANG[country.trim().toUpperCase()] ?? null;
}

/** First supported language in an Accept-Language header / navigator list. */
export function langFromAcceptLanguage(header: string | null | undefined): WelcomeLang | null {
  if (!header) return null;
  const parts = header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.find((p) => p.trim().startsWith('q='));
      return { tag: tag.trim().toLowerCase(), q: q ? parseFloat(q.trim().slice(2)) : 1 };
    })
    .filter((p) => p.tag && p.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const { tag } of parts) {
    const base = tag.split('-')[0];
    if (isWelcomeLang(base)) return base;
  }
  return null;
}

export interface WelcomeLocaleInput {
  /** ?lang= override */
  queryLang?: string | null;
  /** busmo-lang cookie (visitor's saved choice) */
  cookieLang?: string | null;
  /** ISO country from the CDN geo header */
  country?: string | null;
  acceptLanguage?: string | null;
}

export function resolveWelcomeLang(input: WelcomeLocaleInput): {
  lang: WelcomeLang;
  country: string | null;
  source: 'query' | 'cookie' | 'country' | 'browser' | 'default';
} {
  const country = input.country?.trim().toUpperCase() || null;
  if (isWelcomeLang(input.queryLang)) {
    return { lang: input.queryLang.toLowerCase() as WelcomeLang, country, source: 'query' };
  }
  if (isWelcomeLang(input.cookieLang)) {
    return { lang: input.cookieLang.toLowerCase() as WelcomeLang, country, source: 'cookie' };
  }
  const browserLang = langFromAcceptLanguage(input.acceptLanguage);
  const countryLang = langFromCountry(country);
  if (country && countryLang) {
    // In multilingual markets a non-English browser language is a stronger
    // signal than the country (e.g. a Hausa phone in Nigeria, a Kiswahili
    // phone in Kenya). Everywhere else the country decides, so a visitor
    // in Dakar or Cairo gets French/Arabic even on an English-set phone.
    if (BROWSER_WINS_COUNTRIES.has(country) && browserLang && browserLang !== 'en') {
      return { lang: browserLang, country, source: 'browser' };
    }
    return { lang: countryLang, country, source: 'country' };
  }
  if (browserLang) return { lang: browserLang, country, source: 'browser' };
  return { lang: 'en', country, source: 'default' };
}

/** Geo headers, in order: Vercel (production), Cloudflare, generic proxies. */
export function countryFromHeaders(headers: { get(name: string): string | null }): string | null {
  for (const name of ['x-vercel-ip-country', 'cf-ipcountry', 'x-country-code', 'x-geo-country']) {
    const value = headers.get(name)?.trim().toUpperCase();
    // Cloudflare uses XX/T1 for unknown/Tor — not real countries.
    if (value && /^[A-Z]{2}$/.test(value) && value !== 'XX' && value !== 'T1') return value;
  }
  return null;
}

/** Client-side fallback when no geo header reached the server (local dev,
 *  non-Vercel hosting): timezone → country, for the main Busmo markets. */
export const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'Africa/Lagos': 'NG', 'Africa/Accra': 'GH', 'Africa/Nairobi': 'KE',
  'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kampala': 'UG', 'Africa/Addis_Ababa': 'ET',
  'Africa/Cairo': 'EG', 'Africa/Casablanca': 'MA', 'Africa/Algiers': 'DZ',
  'Africa/Tunis': 'TN', 'Africa/Tripoli': 'LY', 'Africa/Khartoum': 'SD',
  'Africa/Dakar': 'SN', 'Africa/Abidjan': 'CI', 'Africa/Bamako': 'ML',
  'Africa/Ouagadougou': 'BF', 'Africa/Niamey': 'NE', 'Africa/Lome': 'TG',
  'Africa/Porto-Novo': 'BJ', 'Africa/Douala': 'CM', 'Africa/Libreville': 'GA',
  'Africa/Brazzaville': 'CG', 'Africa/Kinshasa': 'CD', 'Africa/Bangui': 'CF',
  'Africa/Ndjamena': 'TD', 'Africa/Conakry': 'GN', 'Africa/Antananarivo': 'MG',
  'Africa/Johannesburg': 'ZA', 'Africa/Lusaka': 'ZM', 'Africa/Harare': 'ZW',
  'Africa/Windhoek': 'NA', 'Europe/Paris': 'FR', 'Asia/Riyadh': 'SA',
  'Asia/Dubai': 'AE', 'Asia/Qatar': 'QA',
};
