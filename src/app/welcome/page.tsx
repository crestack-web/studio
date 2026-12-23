import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { countryFromHeaders, resolveWelcomeLang } from './i18n';
import { translateWelcome } from './translations';
import { WelcomeLangProvider } from './components/WelcomeLang';
import { FALLBACK_RATES, type FxRates } from './currency';
import WelcomePageClient from './WelcomePageClient';

// The Busmo welcome page (also served at / via src/app/page.tsx).
// Country is detected on the server from the CDN geo header
// (x-vercel-ip-country in production) and the page is rendered in that
// country's language on first paint — instantly, with no flash of
// English. ?lang=fr overrides for sharing/testing; a visitor's own
// picker choice is remembered in the busmo-lang cookie and wins over
// detection. See ./i18n.ts for the country → language map.
export const dynamic = 'force-dynamic';

type SearchParams = Record<string, string | string[] | undefined>;

async function resolveLocale(searchParams?: Promise<SearchParams>) {
  const [headerList, cookieStore, params] = await Promise.all([
    headers(),
    cookies(),
    searchParams ?? Promise.resolve({} as SearchParams),
  ]);
  const queryCountry =
    typeof params.country === 'string' && /^[a-z]{2}$/i.test(params.country)
      ? params.country.toUpperCase()
      : null;
  const country = queryCountry ?? countryFromHeaders(headerList);
  const resolved = resolveWelcomeLang({
    queryLang: typeof params.lang === 'string' ? params.lang : null,
    cookieLang: cookieStore.get('busmo-lang')?.value ?? null,
    country,
    acceptLanguage: headerList.get('accept-language'),
  });
  return { ...resolved, country };
}

/** Share previews (WhatsApp/X/etc.) in the visitor's detected language. */
export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}): Promise<Metadata> {
  const { lang } = await resolveLocale(searchParams);
  const title = translateWelcome(lang, 'meta.title');
  const description = translateWelcome(lang, 'meta.desc');
  return {
    title,
    description,
    alternates: { canonical: 'https://www.busmo.io/' },
    openGraph: {
      title,
      description,
      url: 'https://www.busmo.io/',
      siteName: 'Busmo',
      type: 'website',
      locale: lang,
      images: [{ url: '/welcome/welcome-terminal.jpg', alt: 'Busmo One' }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['/welcome/welcome-terminal.jpg'],
    },
  };
}

/** Daily-cached NGN exchange rates for local-currency plan prices. */
async function fetchFxRates(): Promise<FxRates> {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/NGN', {
      next: { revalidate: 86400 },
    });
    if (!res.ok) return FALLBACK_RATES;
    const data = (await res.json()) as { rates?: FxRates };
    return data.rates ? { ...FALLBACK_RATES, ...data.rates } : FALLBACK_RATES;
  } catch {
    return FALLBACK_RATES;
  }
}

export default async function WelcomePage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const [{ lang, source, country }, fxRates] = await Promise.all([
    resolveLocale(searchParams),
    fetchFxRates(),
  ]);

  return (
    <WelcomeLangProvider
      initialLang={lang}
      initialCountry={country}
      serverDetected={source !== 'default' || !!country}
      fxRates={fxRates}
    >
      <WelcomePageClient />
    </WelcomeLangProvider>
  );
}
