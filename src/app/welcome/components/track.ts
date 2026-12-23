'use client';

// Welcome-page conversion tracking via the TikTok pixel (already loaded
// site-wide via TikTokPixelProvider; pricing clicks use the same helper).
// Event names encode language + country so conversion can be read per
// market, e.g. welcome_hero_trial_fr_SN. Fire-and-forget: tracking must
// never block a click. (PostHog is no longer used — do not re-add.)

import { trackClickButton } from '@/lib/tiktok/pixel';

export function trackWelcomeCta(
  name: string,
  lang: string,
  country: string | null,
  extra?: Record<string, string | number>,
) {
  try {
    const suffix = [lang, country ?? 'XX', extra?.category, extra?.plan]
      .filter(Boolean)
      .join('_');
    trackClickButton(`welcome_${name}_${suffix}`);
  } catch {
    /* pixel blocked — ignore */
  }
}

/** Signup deep-link carrying language (+ category/plan when chosen). */
export function signupUrl(
  lang: string,
  opts?: { category?: string; plan?: string },
): string {
  const params = new URLSearchParams({ lang });
  if (opts?.category) params.set('category', opts.category);
  if (opts?.plan) params.set('plan', opts.plan);
  return `/welcome/signup?${params.toString()}`;
}
