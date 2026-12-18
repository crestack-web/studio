'use client';

import { useState, useEffect } from 'react';
import {
  trackViewContent,
  trackAddToCart,
  trackInitiateCheckout,
  trackClickButton,
} from '@/lib/tiktok/pixel';
import { AskMOSupportAgent } from '../welcome/components/AskMOSupportAgent';
import { SiteNav, SiteFooter, SIGNUP_URL, WHATSAPP_URL } from '../welcome/components/SiteChrome';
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
        <SiteNav />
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

        <SiteFooter />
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
