'use client';

// Interactive money-leakage calculator: daily sales × possible gap rate
// → monthly/yearly leakage, compared with the Growth plan price. Turns
// Money Control from a feature into a number in the visitor's own money.
// Estimate framing is explicit; 26 selling days/month.

import React, { useState } from 'react';
import { useWelcomeLang } from './WelcomeLang';
import { signupUrl, trackWelcomeCta } from './track';
import { formatLocalPrice } from '../currency';

const SELLING_DAYS = 26;

export function LeakageCalculator() {
  const { t, lang, country, fxRates } = useWelcomeLang();
  const fmt = (n: number) => formatLocalPrice(n, country, fxRates, lang);
  const [dailySales, setDailySales] = useState(150000);
  const [gapPct, setGapPct] = useState(3);

  const monthlyGap = dailySales * (gapPct / 100) * SELLING_DAYS;
  const yearlyGap = monthlyGap * 12;

  return (
    <section className="sec" id="leakage" style={{ borderTop: '1px solid var(--line)' }}>
      <div className="w">
        <span className="tag">{t('calc.tag')}</span>
        <h2 style={{ marginTop: 16 }}>{t('calc.h2')}</h2>
        <p className="lead" style={{ marginTop: 16, marginBottom: 36 }}>{t('calc.lead')}</p>

        <div className="calc-card">
          <div className="calc-controls">
            <label>
              <span>{t('calc.dailySales')} · <b>{fmt(dailySales)}</b></span>
              <input
                type="range"
                min={20000}
                max={1000000}
                step={10000}
                value={dailySales}
                onChange={(e) => setDailySales(Number(e.target.value))}
                aria-label={t('calc.dailySales')}
              />
            </label>
            <label>
              <span>{t('calc.gapRate')} · <b>{gapPct}%</b></span>
              <input
                type="range"
                min={1}
                max={10}
                step={0.5}
                value={gapPct}
                onChange={(e) => setGapPct(Number(e.target.value))}
                aria-label={t('calc.gapRate')}
              />
            </label>
          </div>

          <div className="calc-result" aria-live="polite">
            <span>{t('calc.monthlyGap')}</span>
            <strong>{fmt(monthlyGap)}</strong>
            <span>{t('calc.yearlyGap')}: <b>{fmt(yearlyGap)}</b></span>
            <span className="calc-vs">{t('calc.vsPlan', { price: fmt(15000) })}</span>
            <a
              className="btn"
              href={signupUrl(lang, { plan: 'standard' })}
              onClick={() => trackWelcomeCta('calculator_trial', lang, country)}
            >
              {t('calc.cta')}
            </a>
          </div>
        </div>
        <p className="fine" style={{ marginTop: 14 }}>{t('calc.note')}</p>
      </div>
    </section>
  );
}
