import { NextRequest } from 'next/server';
import { getPublishedSite } from '@/lib/crew/sites';
import { withBadge, publishProblems } from '@/lib/crew/sites-shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Serves a published Crew app. The CSP sandbox gives the page an opaque,
 * isolated origin: it can run its own scripts but cannot read busmo.io
 * cookies or storage, submit to Busmo, or navigate the top window silently.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const safe = String(slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const site = safe ? await getPublishedSite(safe).catch(() => null) : null;
  if (!site || publishProblems(site.html).length) {
    return new Response('<!doctype html><title>Not found</title><p style="font-family:system-ui;padding:24px">This app is not available.</p>', {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
  return new Response(withBadge(site.html), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "sandbox allow-scripts allow-forms allow-modals allow-popups; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex',
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
