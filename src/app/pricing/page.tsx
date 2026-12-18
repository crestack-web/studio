'use client';

import { useState, useEffect } from 'react';
import {
  trackViewContent,
  trackAddToCart,
  trackInitiateCheckout,
  trackClickButton,
} from '@/lib/tiktok/pixel';
import { AskMOSupportAgent } from '../welcome/components/AskMOSupportAgent';
import {
  BUSMO_PLANS,
  ENTERPRISE,
  formatNaira,
  BLACK_FRIDAY,
  isBlackFridayActive,
  getPlanChargePrice,
  type BusmoPlan,
} from '@/lib/pricing';
import '../welcome/welcome-new.css';
import './pricing-new.css';

/** Show a tight feature list on cards — full detail lives in product. */
const FEATURE_LIMIT = 6;

const SIGNUP_URL = '/welcome/signup';
const LOGIN_URL = '/login';
const WHATSAPP_URL =
  'https://wa.me/2349124559388?text=' +
  encodeURIComponent("Hi Busmo — I'd like to talk about using Busmo for my business.");

const SOCIALS = [
  {
    label: 'X (Twitter)',
    href: 'https://x.com/busmohq',
    path: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
  },
  {
    label: 'Instagram',
    href: 'https://instagram.com/busmodotio',
    path: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z',
  },
  {
    label: 'TikTok',
    href: 'https://tiktok.com/@busmodotio',
    path: 'M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 00-.79-.05A6.34 6.34 0 003.15 15.2a6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.34-6.34V8.87a8.28 8.28 0 004.76 1.5v-3.4a4.85 4.85 0 01-1-.08z',
  },
  {
    label: 'YouTube',
    href: 'https://youtube.com/@busmodotio',
    path: 'M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  },
] as const;

/** Software plans page — same design language as the Welcome page. */
export default function PricingPage() {
  useEffect(() => {
    try {
      trackViewContent('Pricing');
    } catch (_) {}
  }, []);

  const [mode, setMode] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<BusmoPlan | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const bfActive = isBlackFridayActive();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('reference') || params.get('trxref');
    if (!reference) return;
    (async () => {
      try {
        await fetch('/api/payments/verify-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference }),
        });
      } catch (e) {
        console.error('Payment verify failed', e);
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('reference');
      url.searchParams.delete('trxref');
      url.searchParams.delete('paid');
      window.history.replaceState({}, '', url.pathname + url.search);
    })();
  }, []);

  const handleSelectPlan = (plan: BusmoPlan) => {
    try {
      const charge = getPlanChargePrice(plan, mode).charge;
      trackAddToCart(plan.id, plan.name, charge);
      trackClickButton(`select_plan_${plan.id}`);
    } catch (_) {}
    setSelectedPlan(plan);
    setShowPaymentModal(true);
  };

  const handleEnterprise = () => {
    try {
      trackClickButton('enterprise');
    } catch (_) {}
    window.location.href = 'mailto:hello@busmo.io?subject=Busmo%20Enterprise';
  };

  const handleStartFreeTrial = () => {
    try {
      trackClickButton(`start_trial_${selectedPlan?.id || 'pricing'}`);
    } catch (_) {}
    window.location.href = SIGNUP_URL;
  };

  const handlePayment = async () => {
    if (!selectedPlan) return;
    if (!userEmail || !userEmail.includes('@')) {
      alert('Please enter a valid email address');
      return;
    }

    setIsPaying(true);
    try {
      const charge = getPlanChargePrice(selectedPlan, mode).charge;
      try {
        trackInitiateCheckout(
          selectedPlan.id || 'plan',
          selectedPlan.name || 'Subscription',
          charge
        );
      } catch (_) {}

      const response = await fetch('/api/payments/initialize-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: userEmail,
          planId: selectedPlan.id,
          billing: mode,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to initialize payment');
      }

      if (data.data && data.data.authorization_url) {
        window.location.href = data.data.authorization_url;
      } else {
        throw new Error('No checkout URL returned');
      }
    } catch (error) {
      console.error('Payment error:', error);
      alert('Payment failed. Please try again.');
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <main className="bw">
      <div className="w">
        <nav className="nav" aria-label="Main navigation">
          <a className="logo" href="/" aria-label="Busmo home">
            <img src="/welcome/welcome-logo.png" alt="Busmo" style={{ height: 40, width: 'auto', display: 'block' }} />
          </a>
          <div className="nl">
            <a className="h" href="/welcome#money">Money Control</a>
            <a className="h" href="/welcome#terminal">Busmo One</a>
            <a className="h" href="/welcome#start">How it starts</a>
            <a href={LOGIN_URL}>Sign in</a>
            <a className="btn s" href={SIGNUP_URL}>Start free trial</a>
          </div>
        </nav>
      </div>

      <div className="w">
        <header className="p-head">
          <span className="tag">Software plans</span>
          <h1>Control sales, stock, cash and staff.</h1>
          <p className="lead">
            One system for the whole counter. Clear pricing, and a 14-day free trial on every paid plan.
          </p>
          <div className="p-toggle" role="group" aria-label="Billing period">
            <button
              type="button"
              className={mode === 'monthly' ? 'active' : ''}
              aria-pressed={mode === 'monthly'}
              onClick={() => setMode('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={mode === 'yearly' ? 'active' : ''}
              aria-pressed={mode === 'yearly'}
              onClick={() => setMode('yearly')}
            >
              Yearly <span className="p-save">save 2 months</span>
            </button>
          </div>
          {bfActive ? (
            <div className="p-banner">
              <strong>{BLACK_FRIDAY.badge}</strong>
              {BLACK_FRIDAY.headline}
            </div>
          ) : null}
        </header>

        <section className="p-grid" aria-label="Busmo software plans">
          {BUSMO_PLANS.map((plan) => {
            const pricing = getPlanChargePrice(plan, mode);
            const features = plan.features.slice(0, FEATURE_LIMIT);
            const more = plan.features.length - features.length;
            return (
              <article
                key={plan.id}
                className={`card p-plan${plan.popular ? ' best' : ''}`}
              >
                {pricing.saleActive ? (
                  <span className="p-badge sale">{BLACK_FRIDAY.badge}</span>
                ) : plan.popular ? (
                  <span className="p-badge">Most popular</span>
                ) : null}

                <h3>{plan.name}</h3>
                <p className="p-tagline">{plan.tagline}</p>

                <div className="p-price">
                  {formatNaira(pricing.charge)}
                  <span className="p-per">/{mode === 'monthly' ? 'mo' : 'yr'}</span>
                </div>
                {pricing.saleActive ? (
                  <div className="p-list">
                    <s>{formatNaira(pricing.list)}</s>
                    <span className="p-off">{pricing.percentOff}% off</span>
                  </div>
                ) : (
                  <div className="p-list" aria-hidden="true">&nbsp;</div>
                )}

                <ul className="chk p-features">
                  {features.map((f) => <li key={f}>{f}</li>)}
                  {more > 0 ? <li key="more">+{more} more in product</li> : null}
                </ul>

                <button
                  type="button"
                  className={`btn p-plan-btn${plan.popular ? '' : ' o'}`}
                  onClick={() => handleSelectPlan(plan)}
                >
                  {plan.cta || 'Get started'}
                </button>
              </article>
            );
          })}
        </section>

        <p className="p-fine">No card needed to start · Works offline · Cancel anytime</p>

        <div className="dark p-ent">
          <div className="split">
            <div>
              <span className="tag">Custom</span>
              <h2 style={{ marginTop: 18 }}>{ENTERPRISE.name}</h2>
              <p className="lead">{ENTERPRISE.tagline}</p>
              <p className="sm" style={{ marginTop: 16 }}>
                Custom contracts, implementation and support for complex operations.
              </p>
            </div>
            <div>
              <div className="p-ent-price">{ENTERPRISE.priceLabel}</div>
              <button type="button" className="btn" onClick={handleEnterprise}>
                {ENTERPRISE.cta}
              </button>
              <p className="sm" style={{ marginTop: 16 }}>Talk to our team about your operations.</p>
            </div>
          </div>
        </div>

        <section className="cta">
          <h2>Know your numbers. Control your business.</h2>
          <p className="lead">Start free, or talk to us first on WhatsApp.</p>
          <div className="row">
            <a className="btn" href={SIGNUP_URL}>Start 14-day free trial</a>
            <a className="btn o" href={WHATSAPP_URL} target="_blank" rel="noreferrer">Chat on WhatsApp</a>
          </div>
        </section>

        <footer className="foot">
          <span>© 2026 Busmo</span>
          <div className="socials" aria-label="Busmo on social media">
            {SOCIALS.map((social) => (
              <a
                key={social.label}
                className="social-link"
                href={social.href}
                target="_blank"
                rel="noreferrer"
                aria-label={social.label}
              >
                <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16" aria-hidden="true">
                  <path d={social.path} />
                </svg>
              </a>
            ))}
          </div>
          <span><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></span>
        </footer>
      </div>

      {showPaymentModal && selectedPlan ? (
        <div
          className="p-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pay-modal-title"
          onClick={() => !isPaying && setShowPaymentModal(false)}
        >
          <div className="p-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="p-headrow">
              <h2 id="pay-modal-title">Subscribe</h2>
              <button
                type="button"
                className="p-close"
                aria-label="Close"
                disabled={isPaying}
                onClick={() => setShowPaymentModal(false)}
              >
                ×
              </button>
            </div>

            <div className="p-chip">
              <strong>{selectedPlan.name}</strong>
              <span>
                {formatNaira(getPlanChargePrice(selectedPlan, mode).charge)}
                <span style={{ fontWeight: 500, color: 'var(--mut)', fontSize: '0.85rem' }}>
                  /{mode === 'monthly' ? 'mo' : 'yr'}
                </span>
              </span>
            </div>

            <label className="p-label" htmlFor="payment-email">Email</label>
            <input
              id="payment-email"
              type="email"
              className="p-input"
              placeholder="you@email.com"
              autoComplete="email"
              inputMode="email"
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              disabled={isPaying}
            />
            <p className="p-hint">
              Secure checkout with Paystack
              {bfActive ? ' · Black Friday price applied' : ''}
            </p>

            <div className="p-actions">
              <button
                type="button"
                className="btn"
                onClick={handlePayment}
                disabled={isPaying}
              >
                {isPaying ? 'Redirecting…' : 'Pay with Paystack'}
              </button>
              <button
                type="button"
                className="btn o"
                onClick={handleStartFreeTrial}
                disabled={isPaying}
              >
                Start 14-day free trial
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <AskMOSupportAgent />
    </main>
  );
}
