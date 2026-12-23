'use client';

// Pricing preview on the welcome page, using the real plans from
// src/lib/pricing.ts (Starter ₦5,000 / Growth ₦15,000 / Business
// ₦40,000 monthly; yearly = 10 months). Translated; CTAs deep-link to
// signup with plan + language and are tracked per market.

import React, { useState } from 'react';
import { useWelcomeLang } from './WelcomeLang';
import { signupUrl, trackWelcomeCta } from './track';
import { currencyForCountry, formatLocalPrice } from '../currency';
import type { WelcomeKey } from '../translations';

interface Plan {
  id: string;
  name: string;
  tagline: WelcomeKey;
  monthly: number;
  yearly: number;
  popular?: boolean;
  features: WelcomeKey[];
}

const PLANS: Plan[] = [
  {
    id: 'starter', name: 'Starter', tagline: 'plan.s.tag',
    monthly: 5000, yearly: 50000,
    features: ['feat.salesInv', 'feat.moAssistant', 'feat.staffLimited', 'feat.mobile', 'feat.trial14'],
  },
  {
    id: 'standard', name: 'Growth', tagline: 'plan.g.tag',
    monthly: 15000, yearly: 150000, popular: true,
    features: ['feat.everyStarter', 'nav.money', 'demo.navCashflow', 'feat.bankRec', 'feat.creditSup', 'feat.menuEtc'],
  },
  {
    id: 'pro', name: 'Business', tagline: 'plan.b.tag',
    monthly: 40000, yearly: 400000,
    features: ['feat.everyGrowth', 'feat.branches', 'feat.warehouse', 'feat.payroll', 'feat.production', 'feat.priority'],
  },
];


export function WelcomePricing() {
  const { t, lang, country, fxRates } = useWelcomeLang();
  const isLocal = currencyForCountry(country) !== 'NGN';
  const [yearly, setYearly] = useState(false);

  return (
    <section className="sec" id="pricing" style={{ borderTop: '1px solid var(--line)' }}>
      <div className="w">
        <span className="tag">{t('price.tag')}</span>
        <h2 style={{ marginTop: 16 }}>{t('price.h2')}</h2>
        <p className="lead" style={{ marginTop: 16 }}>{t('price.lead')}</p>

        <div className="price-toggle" role="group" aria-label={t('price.tag')}>
          <button
            type="button"
            className={!yearly ? 'is-active' : ''}
            aria-pressed={!yearly}
            onClick={() => setYearly(false)}
          >
            {t('price.monthly')}
          </button>
          <button
            type="button"
            className={yearly ? 'is-active' : ''}
            aria-pressed={yearly}
            onClick={() => setYearly(true)}
          >
            {t('price.yearly')} · {t('price.yearlyNote')}
          </button>
        </div>

        <div className="price-grid">
          {PLANS.map((plan) => (
            <article
              key={plan.id}
              className={`price-card${plan.popular ? ' is-popular' : ''}`}
            >
              {plan.popular ? (
                <span className="price-badge">{t('price.popular')}</span>
              ) : null}
              <h3>{plan.name}</h3>
              <p className="price-tagline">{t(plan.tagline)}</p>
              <p className="price-amount">
                <strong>{formatLocalPrice(yearly ? plan.yearly : plan.monthly, country, fxRates, lang)}</strong>
                <span>{yearly ? t('price.perYear') : t('price.perMonth')}</span>
              </p>
              <ul>
                {plan.features.map((f) => (
                  <li key={f}>✓ {t(f)}</li>
                ))}
              </ul>
              <a
                className={plan.popular ? 'btn' : 'btn o'}
                href={signupUrl(lang, { plan: plan.id })}
                onClick={() =>
                  trackWelcomeCta('pricing_trial', lang, country, { plan: plan.id })
                }
              >
                {t('price.trialCta')}
              </a>
            </article>
          ))}
        </div>

        {isLocal ? <p className="fine" style={{ marginTop: 18 }}>{t('price.fxNote')}</p> : null}
        <p className="price-more">
          <a href={`/pricing?lang=${lang}`}>{t('price.allPlans')} →</a>
        </p>
      </div>
    </section>
  );
}
