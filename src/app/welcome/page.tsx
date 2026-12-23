import { cookies, headers } from 'next/headers';
import { countryFromHeaders, resolveWelcomeLang } from './i18n';
import { WelcomeLangProvider } from './components/WelcomeLang';
import WelcomePageClient from './WelcomePageClient';

// The Busmo welcome page (also served at / via src/app/page.tsx).
// Country is detected on the server from the CDN geo header
// (x-vercel-ip-country in production) and the page is rendered in that
// country's language on first paint — instantly, with no flash of
// English. ?lang=fr overrides for sharing/testing; a visitor's own
// picker choice is remembered in the busmo-lang cookie and wins over
// detection. See ./i18n.ts for the country → language map.
export const dynamic = 'force-dynamic';

export default async function WelcomePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [headerList, cookieStore, params] = await Promise.all([
    headers(),
    cookies(),
    searchParams ??
      Promise.resolve({} as Record<string, string | string[] | undefined>),
  ]);

  const country = countryFromHeaders(headerList);
  const queryLang = typeof params.lang === 'string' ? params.lang : null;
  const cookieLang = cookieStore.get('busmo-lang')?.value ?? null;
  const { lang, source } = resolveWelcomeLang({
    queryLang,
    cookieLang,
    country,
    acceptLanguage: headerList.get('accept-language'),
  });

  return (
    <WelcomeLangProvider
      initialLang={lang}
      initialCountry={country}
      serverDetected={source !== 'default' || !!country}
    >
      <WelcomePageClient />
    </WelcomeLangProvider>
  );
}
