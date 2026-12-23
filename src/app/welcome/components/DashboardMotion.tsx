'use client';

// Animated motion graphic of the real Busmo dashboard, rebuilt from the
// owner dashboard's own design (src/app/owner/dashboard: tokens.css
// colours/fonts, Sidebar nav, HomePage Business Health metrics + Daily
// Business Check, MoneyControl expected/confirmed). It loops a 4-step
// story: sale recorded → stock updates → Money Control flags the gap →
// owner sees it on their phone. Pauses off-screen, on hover/focus, via
// the pause button, and for prefers-reduced-motion (shows the end state).

import React, { useEffect, useState } from 'react';
import { useMotionCycle } from './useMotionCycle';
import { useWelcomeLang } from './WelcomeLang';
import type { WelcomeKey } from '../translations';

const STEP_MS = 3000;
const STEPS: WelcomeKey[] = ['demo.step1', 'demo.step2', 'demo.step3', 'demo.step4'];
/** Revenue shown per step (₦) — ends at the Money Control sample figures. */
const REVENUE_BY_STEP = [412000, 412000, 412000, 412000];

function useCountUp(target: number, active: boolean) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const from = 358000;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1400);
      setValue(Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active]);
  return value;
}

const fmt = (n: number) => `₦${n.toLocaleString('en-NG')}`;

function NavIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} width="15" height="15" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function DashboardMotion() {
  const { t } = useWelcomeLang();
  const { step, playing, setPlaying, reduced, animating, rootRef, jumpTo } =
    useMotionCycle(STEPS.length, STEP_MS);

  const revenue = useCountUp(REVENUE_BY_STEP[step], animating && step === 0);

  // Mirrors Sidebar.tsx: Main / Growth / Account sections, nav filtered
  // by category+features+plan in the real app.
  const navSections: {
    section: WelcomeKey;
    items: { label: WelcomeKey; icon: string; activeWhen?: number }[];
  }[] = [
    {
      section: 'demo.main',
      items: [
        { label: 'demo.navHome', icon: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z', activeWhen: 0 },
        { label: 'demo.navSale', icon: 'M4 7h16M4 12h16M4 17h10' },
        { label: 'demo.navInventory', icon: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8' },
        { label: 'demo.navCashflow', icon: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
        { label: 'nav.money', icon: 'M12 3v18M7 7.5c0-1.7 2.2-3 5-3s5 1.3 5 3-2 2.6-5 3.2-5 1.5-5 3.3 2.2 3 5 3 5-1.3 5-3', activeWhen: 2 },
      ],
    },
    {
      section: 'demo.account',
      items: [
        { label: 'demo.navAskMo', icon: 'M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z' },
        { label: 'demo.staff', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8' },
      ],
    },
  ];

  return (
    <div className="dm" ref={rootRef}>
      <div
        className={`dm-frame dm-step-${step}${animating ? ' is-playing' : ''}`}
        role="img"
        aria-label={t('demo.sample')}
      >
        <div className="dm-windowbar" aria-hidden="true">
          <span /><span /><span />
          <em>busmo.io</em>
        </div>
        <div className="dm-app" aria-hidden="true">
          {/* Sidebar — real dashboard nav */}
          <aside className="dm-side">
            <div className="dm-logo">
              <img src="/email-logo.png" alt="" />
              <strong>Busmo</strong>
            </div>
            {navSections.map(({ section, items }) => (
              <React.Fragment key={section}>
                <div className="dm-section">{t(section)}</div>
                {items.map((item) => (
                  <div
                    key={item.label}
                    className={`dm-nav${item.activeWhen === step || (item.label === 'demo.navHome' && step !== 2) ? ' is-active' : ''}`}
                  >
                    <NavIcon d={item.icon} />
                    <span>{t(item.label)}</span>
                  </div>
                ))}
              </React.Fragment>
            ))}
            <div className="dm-side-mo">
              <span className="dm-mo-dot">MO</span>
              <span>{t('demo.navAskMo')}</span>
            </div>
          </aside>

          {/* Main — HomePage: greeting, Business Health, Daily Check */}
          <div className="dm-main">
            <div className="dm-topbar">
              <div className="dm-greet">
                <strong>{t('demo.greeting')} 👋</strong>
                <span className="dm-date">{t('demo.dailyCheck')} · {t('demo.todayOnly')}</span>
              </div>
              <span className="dm-live"><i />LIVE</span>
              <span className="dm-wallet">◈ {t('demo.wallet')} · ₦396,500</span>
              <span className="dm-askmo">{t('demo.navAskMo')}</span>
              <span className="dm-bell">🔔<i>2</i></span>
              <span className="dm-avatar">A</span>
              <span className="dm-user"><b>Ada</b><small>{t('demo.owner')}</small></span>
            </div>

            <div className="dm-cols">
              <div className="dm-left">
                <div className="dm-card">
                  <div className="dm-card-head">
                    <span className="dm-card-ico dm-ico-blue">
                      <NavIcon d="M22 12h-4l-3 9L9 3l-3 9H2" />
                    </span>
                    {t('demo.health')}
                    <span className="dm-chips"><b>Daily</b><span>Weekly</span><span>Monthly</span></span>
                  </div>
                  <div className="dm-metrics">
                    <div className="dm-metric">
                      <label>{t('demo.totalSales')}</label>
                      <strong>{fmt(step === 0 ? revenue : REVENUE_BY_STEP[step])}</strong>
                      <small className="dm-up">+128 txns</small>
                    </div>
                    <div className="dm-metric">
                      <label>{t('demo.netProfit')}</label>
                      <strong className="dm-green">₦98,400</strong>
                      <small className="dm-up">24% margin</small>
                    </div>
                    <div className="dm-metric">
                      <label>{t('demo.expenses')}</label>
                      <strong>₦41,200</strong>
                      <small>₦1,373/day</small>
                    </div>
                    <div className="dm-metric">
                      <label>{t('demo.cashBalance')}</label>
                      <strong>₦396,500</strong>
                      <small className="dm-up">42 days runway</small>
                    </div>
                  </div>
                </div>

                <div className={`dm-card dm-sale${step >= 0 ? ' is-in' : ''}`}>
                  <span className="dm-card-ico dm-ico-amber">
                    <NavIcon d="M13 2 3 14h7l-1 8 10-12h-7z" />
                  </span>
                  <div className="dm-sale-text">
                    <strong>{t('demo.recentSale')}</strong>
                    <span className="dm-stock">
                      {t('demo.stockLeft')}
                      <span className="dm-stock-bar"><i style={{ width: step >= 1 ? '38%' : '44%' }} /></span>
                    </span>
                  </div>
                  <strong className="dm-sale-amt">+₦54,000</strong>
                </div>

                <div className="dm-card dm-qa-card">
                  <div className="dm-card-head">
                    <span className="dm-card-ico dm-ico-amber">
                      <NavIcon d="M13 2 3 14h7l-1 8 10-12h-7z" />
                    </span>
                    {t('demo.quickActions')}
                  </div>
                  <div className="dm-qa">
                    <span className="dm-qa-btn is-primary">{t('demo.navSale')}</span>
                    <span className="dm-qa-btn">{t('demo.addProduct')}</span>
                    <span className="dm-qa-btn">{t('demo.navCashflow')}</span>
                    <span className="dm-qa-btn">{t('demo.addExpense')}</span>
                    <span className="dm-qa-btn">{t('demo.reports')}</span>
                  </div>
                </div>
              </div>

              <div className="dm-right">
                <div className="dm-card">
                  <div className="dm-card-head">
                    <span className="dm-card-ico dm-ico-purple">
                      <NavIcon d="M22 12h-4l-3 9L9 3l-3 9H2" />
                    </span>
                    {t('demo.dailyCheck')}
                    <span className="dm-badge">{t('demo.todayOnly')}</span>
                  </div>
                  <div className="dm-daily">
                    <label>{t('demo.revenueToday')}</label>
                    <strong>{fmt(step === 0 ? revenue : REVENUE_BY_STEP[step])}</strong>
                    <span className="dm-progress"><i style={{ width: step >= 1 ? '96%' : '72%' }} /></span>
                    <small><b className="dm-up">↑ 18%</b> {t('demo.vsYesterday')}</small>
                  </div>
                  <div className="dm-daily-grid">
                    <div><label>{t('demo.netProfit')}</label><b className="dm-green">₦98,400</b></div>
                    <div><label>{t('demo.dailyCash')}</label><b>₦252,500</b></div>
                    <div><label>{t('demo.dailySales')}</label><b>128</b></div>
                    <div><label>{t('demo.alerts')}</label><b className={step >= 2 ? 'dm-red' : ''}>{step >= 2 ? '1' : '0'}</b></div>
                  </div>
                </div>

                <div className={`dm-card dm-money${step >= 2 ? ' is-flagged' : ''}`}>
                  <div className="dm-card-head">
                    <span className="dm-card-ico dm-ico-green">
                      <NavIcon d="M12 3v18M7 7.5c0-1.7 2.2-3 5-3s5 1.3 5 3-2 2.6-5 3.2-5 1.5-5 3.3 2.2 3 5 3 5-1.3 5-3" />
                    </span>
                    {t('nav.money')}
                  </div>
                  <div className="dm-collections">{t('demo.collections')}</div>
                  <div className="dm-money-row"><span>{t('demo.expectedCash')}</span><b>₦268,000</b></div>
                  <div className="dm-money-row"><span>{t('demo.expectedBank')}</span><b>₦144,000</b></div>
                  <div className="dm-money-row"><span>{t('demo.confirmedCash')}</span><b>₦252,500</b></div>
                  <div className="dm-money-row"><span>{t('demo.confirmedBank')}</span><b>₦144,000</b></div>
                  <div className="dm-money-row dm-gap">
                    <span>{t('demo.outstanding')} · {t('hero.toCheck')}</span><b>₦15,500</b>
                  </div>
                </div>
              </div>
            </div>

            {/* Phone / Ask MO alert — step 4 */}
            <div className={`dm-phone${step >= 3 ? ' is-in' : ''}`}>
              <span className="dm-mo-dot">MO</span>
              <div>
                <strong>₦15,500 {t('hero.toCheck').toLowerCase()}</strong>
                <span>{t('money.cashier')} 02 · {t('nav.money')}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile bottom nav — mirrors MobileBottomNav.tsx (home, sale,
            cashflow, MO, staff); only shown at the mobile breakpoint,
            where the sidebar disappears like the real app. */}
        <div className="dm-mobile-nav" aria-hidden="true">
          <span className={step < 2 ? 'is-active' : ''}>
            <NavIcon d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" />
            <small>{t('demo.navHome')}</small>
          </span>
          <span>
            <NavIcon d="M4 7h16M4 12h16M4 17h10" />
            <small>{t('demo.navSale')}</small>
          </span>
          <span className="dm-mobile-mo">
            <i>MO</i>
            <small>{t('demo.navAskMo')}</small>
          </span>
          <span className={step >= 2 ? 'is-active' : ''}>
            <NavIcon d="M3 17l6-6 4 4 8-8M15 7h6v6" />
            <small>{t('demo.navCashflow')}</small>
          </span>
          <span>
            <NavIcon d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
            <small>{t('demo.staff')}</small>
          </span>
        </div>
      </div>

      <div className="dm-controls">
        <ol className="dm-steps">
          {STEPS.map((key, i) => (
            <li key={key}>
              <button
                type="button"
                className={i === step ? 'is-active' : ''}
                aria-current={i === step ? 'step' : undefined}
                onClick={() => jumpTo(i)}
              >
                {t(key)}
                {i === step && animating ? <span className="dm-step-bar" key={`bar-${step}`} /> : null}
              </button>
            </li>
          ))}
        </ol>
        {!reduced ? (
          <button
            type="button"
            className="dm-pause"
            aria-label={playing ? t('demo.pause') : t('demo.play')}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? '❚❚' : '▶'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
