'use client';

// Motion graphic: how Busmo works and how it configures itself per
// business type. Data is the product's real configuration, not invented:
// - categories + icons from signup/onboarding-constants.ts (17 types;
//   six shown, the six depth models)
// - tools switched on per category from CATEGORY_FEATURES there +
//   NAV_ITEM_REQUIREMENTS (specialty modules only for their category)
// - promise + margin target from src/lib/categoryDepth.ts profiles
// The picker auto-cycles; tapping a category selects it and pauses.
// Pauses off-screen; prefers-reduced-motion freezes on Retail.

import React from 'react';
import { useWelcomeLang } from './WelcomeLang';
import { useMotionCycle } from './useMotionCycle';
import { signupUrl, trackWelcomeCta } from './track';
import type { WelcomeKey } from '../translations';

interface CategoryConfig {
  id: string;
  icon: string;
  label: WelcomeKey;
  promise: WelcomeKey;
  /** categoryDepth targetMarginPct */
  marginTarget: number;
  /** Tools Busmo switches on for this category (real feature names). */
  tools: WelcomeKey[];
}

const CATEGORIES: CategoryConfig[] = [
  {
    id: 'retail', icon: '🏪', label: 'cat.retail', promise: 'cfg.p.retail', marginTarget: 30,
    tools: ['demo.navSale', 'demo.navInventory', 'feat.credit', 'demo.navCashflow', 'demo.staff', 'feat.suppliers', 'feat.margins', 'demo.navAskMo'],
  },
  {
    id: 'restaurant', icon: '🍽️', label: 'cat.restaurant', promise: 'cfg.p.restaurant', marginTarget: 65,
    tools: ['demo.navSale', 'feat.menu', 'feat.ingredients', 'feat.expiry', 'demo.navCashflow', 'demo.staff', 'feat.margins', 'demo.navAskMo'],
  },
  {
    id: 'pharmacy', icon: '💊', label: 'cat.pharmacy', promise: 'cfg.p.pharmacy', marginTarget: 25,
    tools: ['demo.navSale', 'demo.navInventory', 'feat.expiry', 'demo.navCashflow', 'demo.staff', 'feat.suppliers', 'feat.margins', 'demo.navAskMo'],
  },
  {
    id: 'wholesale', icon: '📦', label: 'cat.wholesale', promise: 'cfg.p.wholesale', marginTarget: 12,
    tools: ['demo.navSale', 'demo.navInventory', 'feat.credit', 'feat.warehouse', 'demo.navCashflow', 'feat.customers', 'feat.suppliers', 'demo.navAskMo'],
  },
  {
    id: 'services', icon: '🛠️', label: 'cat.services', promise: 'cfg.p.services', marginTarget: 50,
    tools: ['demo.navSale', 'feat.customers', 'demo.navCashflow', 'demo.addExpense', 'demo.staff', 'feat.margins', 'demo.reports', 'demo.navAskMo'],
  },
  {
    id: 'manufacturing', icon: '🏭', label: 'cat.manufacturing', promise: 'cfg.p.manufacturing', marginTarget: 25,
    tools: ['demo.navSale', 'feat.production', 'demo.navInventory', 'demo.navCashflow', 'demo.staff', 'feat.suppliers', 'feat.margins', 'demo.navAskMo'],
  },
];

const FLOW: WelcomeKey[] = ['cfg.flow1', 'cfg.flow2', 'cfg.flow3', 'cfg.flow4'];

export function ConfigMotion() {
  const { t, lang, country } = useWelcomeLang();
  const { step, playing, setPlaying, reduced, rootRef, jumpTo } =
    useMotionCycle(CATEGORIES.length, 3400);
  const active = CATEGORIES[step];

  return (
    <div ref={rootRef}>
      <div className="cfg">
        {/* Onboarding step 2, as in signup: "Build your workspace" */}
        <div className="cfg-card">
          <h3>{t('cfg.pick')}</h3>
          <p className="cfg-sub">{t('cfg.pickSub')}</p>
          <div className="cfg-grid" role="listbox" aria-label={t('cfg.pick')}>
            {CATEGORIES.map((cat, i) => (
              <button
                key={cat.id}
                type="button"
                role="option"
                aria-selected={i === step}
                className={`cfg-cat${i === step ? ' is-active' : ''}`}
                onClick={() => jumpTo(i)}
              >
                <span aria-hidden="true">{cat.icon}</span>
                <span>{t(cat.label)}</span>
              </button>
            ))}
          </div>
          <p className="cfg-more">{t('cfg.more')}</p>
          <a
            className="btn"
            style={{ marginTop: 18, display: 'inline-block' }}
            href={signupUrl(lang, { category: active.id })}
            onClick={() =>
              trackWelcomeCta('category_trial', lang, country, { category: active.id })
            }
          >
            {t('cfg.cta').replace('{category}', t(active.label))}
          </a>
        </div>

        {/* The dashboard reconfiguring for that business */}
        <div className="cfg-dash" aria-live="polite">
          <div className="cfg-dash-head">
            <img src="/welcome/welcome-logo.png" alt="" />
            <strong>{t(active.label)}</strong>
            <span className="cfg-margin">
              {t('cfg.marginTarget')} · {active.marginTarget}%
            </span>
          </div>
          <p className="cfg-promise" key={`promise-${active.id}`}>{t(active.promise)}</p>
          <div className="cfg-tools-label">{t('cfg.toolsOn')}</div>
          <div className="cfg-tools" key={`tools-${active.id}`}>
            {active.tools.map((tool, i) => (
              <span
                className="cfg-tool"
                key={tool}
                style={{ animationDelay: `${i * 90}ms` }}
              >
                <i aria-hidden="true">✓</i>
                {t(tool)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <ol className="cfg-flow">
        {FLOW.map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ol>

      {!reduced ? (
        <div className="cfg-controls">
          <button
            type="button"
            className="cfg-pause"
            aria-label={playing ? t('demo.pause') : t('demo.play')}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? '❚❚' : '▶'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
