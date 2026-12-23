import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

/**
 * Next.js Middleware
 *
 * Custom domain rewriting — if the request host is NOT a known Busmo host,
 * look up which storeSlug owns that domain and rewrite to /store/[storeSlug].
 *
 * The domain lookup result is cached in-memory for 5 minutes per domain
 * to avoid a Firestore read on every request.
 */

const BUSMO_HOSTS = new Set([
  'busmo.io',
  'www.busmo.io',
  'localhost',
]);

function isBusmoHost(host: string): boolean {
  const bare = host.split(':')[0];
  return BUSMO_HOSTS.has(bare) || bare.endsWith('.busmo.io');
}

// ── In-memory domain cache (edge runtime compatible) ──────────────────────────
interface CacheEntry { storeSlug: string; businessId: string; expiresAt: number; }
const domainCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function getCached(domain: string): CacheEntry | null {
  const entry = domainCache.get(domain);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { domainCache.delete(domain); return null; }
  return entry;
}

function setCached(domain: string, data: { storeSlug: string; businessId: string }) {
  domainCache.set(domain, { ...data, expiresAt: Date.now() + CACHE_TTL_MS });
}


/**
 * Refresh the Supabase auth session cookie (SSR pattern).
 * Without this, server-side reads (e.g. /auth/callback, route
 * handlers using the cookie client) see an expired session once
 * the access token ages out, even though the browser client is
 * still signed in. No-op when env is missing or there is no
 * Supabase session cookie, so public pages pay nothing.
 */
async function updateSupabaseSession(request: NextRequest): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const hasSessionCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'));
  if (!url || !anon || !hasSessionCookie) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  try {
    const supabase = createServerClient(
      (url.startsWith('http') ? url : `https://${url}`).replace(/\/$/, ''),
      anon,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            );
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );
    // Validates/refreshes the token and writes rotated cookies
    // through setAll above. Result intentionally unused: route
    // protection stays in the pages/API routes themselves.
    await supabase.auth.getUser();
  } catch {
    return NextResponse.next();
  }
  return response;
}

export async function middleware(request: NextRequest) {
  const host = request.headers.get('host') ?? '';

  // Busmo-hosted requests: only refresh the Supabase session
  // (skipped for API routes and the OAuth callback, which manage
  // auth themselves), otherwise pass through untouched.
  if (isBusmoHost(host)) {
    const { pathname } = request.nextUrl;
    if (pathname.startsWith('/api/') || pathname.startsWith('/auth/callback')) {
      return NextResponse.next();
    }
    return updateSupabaseSession(request);
  }

  const domain = host.split(':')[0];
  const { pathname } = request.nextUrl;

  // Skip static assets, Next internals, and API routes
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/favicon') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  try {
    // Check cache first
    let result = getCached(domain);

    if (!result) {
      // Call the lookup API — use absolute URL from request origin
      const lookupUrl = new URL(
        `/api/store/domain/lookup?domain=${encodeURIComponent(domain)}`,
        request.nextUrl.origin
      );

      const lookupRes = await fetch(lookupUrl.toString());

      if (!lookupRes.ok) {
        // Domain not found or not verified — fall through to 404
        return NextResponse.next();
      }

      const data = await lookupRes.json() as { storeSlug: string; businessId: string };
      setCached(domain, data);
      result = data as CacheEntry;
    }

    const { storeSlug } = result;

    // Rewrite the path:
    //   /            → /store/[storeSlug]
    //   /products/x  → /store/[storeSlug]/products/x
    //   /collections → /store/[storeSlug]/collections
    const rewrittenPath = pathname === '/'
      ? `/store/${storeSlug}`
      : `/store/${storeSlug}${pathname}`;

    const url = request.nextUrl.clone();
    url.pathname = rewrittenPath;

    // Preserve the original host header so the storefront knows the custom domain
    const response = NextResponse.rewrite(url);
    response.headers.set('x-forwarded-host', host);
    return response;

  } catch (err) {
    console.error('[middleware] domain lookup error:', err);
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
