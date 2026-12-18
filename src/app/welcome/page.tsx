"use client";

import { useEffect, useState } from 'react';
import { AskMOSupportAgent } from './components/AskMOSupportAgent';
import { BusmoOnePreorderModal } from './components/BusmoOnePreorderModal';
import { formatNgn, getBusmoOneChargePrice } from '@/lib/busmo-one/config';
import './welcome-new.css';

const SIGNUP_URL = '/welcome/signup';
const LOGIN_URL = '/login';
const PRICING_URL = '/pricing';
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

const whatYouGet = [
  {
    title: 'Sell',
    body: 'Fast checkout by scan, tap or type. Cash, transfer or POS, even offline.',
  },
  {
    title: 'Count stock',
    body: 'Every sale updates stock, so you see what’s moving and what it’s worth.',
  },
  {
    title: 'Check the money',
    body: 'Money Control compares what should have come in with what was confirmed.',
  },
  {
    title: 'See profit and staff',
    body: 'Know who sold what and what you’re really making, from your phone.',
  },
];

const moneyChecks = [
  'Expected vs confirmed collections by cashier',
  'Cash, bank transfer and POS in one view',
  'Stock movement that explains what sold',
  'Credit sales and supplier balances tracked',
];

const terminalChecks = [
  'Smart checkout with built-in receipt printer',
  'Barcode and SKU lookup',
  'Cashiers use Terminal Mode, you see every sale',
  'Keeps selling when the network drops',
];

const startSteps = [
  {
    title: 'We set it up with you',
    body: 'Products, staff and permissions, configured for how your shop actually runs.',
  },
  {
    title: 'Run it for 14 days',
    body: 'Use Busmo every day, offline or online. No card needed.',
  },
  {
    title: 'See what it found',
    body: 'We review your numbers with you: stock, cash and profit, in plain language.',
  },
];

const audiences = [
  {
    title: 'Shops and supermarkets',
    body: 'Staff handle cash and stock while you’re away.',
    cta: 'See the shop plan',
    best: true,
  },
  {
    title: 'Wholesale',
    body: 'Bulk stock and credit customers are hard to track.',
    cta: 'See the wholesale plan',
  },
  {
    title: 'Restaurants',
    body: 'Sales, ingredients and daily close don’t reconcile.',
    cta: 'See the restaurant plan',
  },
  {
    title: 'Fashion and brands',
    body: 'Stock value and true profit are unclear.',
    cta: 'See the brand plan',
  },
];

const terminalGallery = [
  {
    src: '/welcome/welcome-terminal-front.jpg',
    alt: 'Top of the Busmo One terminal with receipt printer and touchscreen',
    caption: 'Built-in receipt printer and touchscreen',
  },
  {
    src: '/welcome/welcome-terminal-back.jpg',
    alt: 'Back of the Busmo One terminal with scanner and SIM slots',
    caption: 'Rear barcode scanner and SIM slots',
  },
  {
    src: '/welcome/welcome-terminal-box.jpg',
    alt: 'Busmo One box contents: terminal, user guide, paper roll, charger and cable',
    caption: 'In the box: terminal, user guide, paper roll, charger and cable',
  },
];

/** Welcome homepage — the single "Know where every naira went" design. */
export default function WelcomePage() {
  const [showPreorder, setShowPreorder] = useState(false);
  const [onePaidMsg, setOnePaidMsg] = useState<string | null>(null);
  const onePrice = formatNgn(getBusmoOneChargePrice().charge);

  useEffect(() => {
    document.title = 'Busmo — Know where every naira went';
    const content =
      'Busmo links your sales, stock and staff to the money that should have come in, so mismatches show up on your phone, not weeks later.';
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', content);
    else {
      const m = document.createElement('meta');
      m.name = 'description';
      m.content = content;
      document.head.appendChild(m);
    }
  }, []);

  // Keep Paystack return-handling for Busmo One purchases.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paid = params.get('busmo_one_paid');
    const reference = params.get('reference') || params.get('trxref');
    if (!paid && !reference) return;
    if (!reference) return;
    (async () => {
      try {
        const res = await fetch('/api/busmo-one/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          setOnePaidMsg(json.message || 'Payment confirmed. We will contact you about delivery.');
        }
      } catch (e) {
        console.error('Busmo One verify failed', e);
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('reference');
      url.searchParams.delete('trxref');
      url.searchParams.delete('busmo_one_paid');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    })();
  }, []);

  return (
    <>
      <main className="bw">
        <div className="w">
          <nav className="nav" aria-label="Main navigation">
            <a className="logo" href="/" aria-label="Busmo home">
              <img src="/welcome/welcome-logo.png" alt="Busmo" style={{ height: 40, width: 'auto', display: 'block' }} />
            </a>
            <div className="nl">
              <a className="h" href="#money">Money Control</a>
              <a className="h" href="#terminal">Busmo One</a>
              <a className="h" href="#start">How it starts</a>
              <a href={LOGIN_URL}>Sign in</a>
              <a className="btn s" href={SIGNUP_URL}>Start free trial</a>
            </div>
          </nav>
        </div>

        {onePaidMsg ? (
          <div className="notice" role="status">{onePaidMsg}</div>
        ) : null}

        <div className="w">
          <section className="hero">
            <div>
              <span className="tag">Business control for African businesses</span>
              <h1>Know where every naira went, even when you’re not in the shop.</h1>
              <p className="lead">
                Busmo links your sales, stock and staff to the money that should have come in, so mismatches show up on your phone, not weeks later.
              </p>
              <div className="row">
                <a className="btn" href={SIGNUP_URL}>Start 14-day free trial</a>
                <a className="btn o" href="#terminal">See Busmo One terminal</a>
              </div>
              <p className="fine">No card needed to start · Works offline · Cancel anytime</p>
            </div>
            <div>
              <div className="stage">
                <img
                  className="ph"
                  src="/welcome/welcome-terminal.jpg"
                  alt="Busmo One smart terminal showing the checkout screen"
                />
                <div className="float">
                  <b>Money Control · sample day</b>
                  <div className="r"><span>Expected</span><span>₦412,000</span></div>
                  <div className="r"><span>Confirmed</span><span>₦396,500</span></div>
                  <div className="r gap"><span>To check</span><span>₦15,500</span></div>
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="sec" style={{ borderTop: '1px solid var(--line)' }}>
          <div className="w">
            <h2>What you get: one system for the whole counter.</h2>
            <p className="lead">
              Busmo is a point-of-sale, stock and cash-check system for shops with staff, in an app and on the Busmo One terminal.
            </p>
            <div className="grid">
              {whatYouGet.map((item, i) => (
                <div className="card" key={item.title}>
                  <div className="num">{i + 1}</div>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="sec" id="money">
          <div className="w">
            <div className="split">
              <div>
                <h2>Money Control: the gap shows up the same day.</h2>
                <p className="lead">Built for owners whose staff handle cash while they’re away.</p>
                <ul className="chk">
                  {moneyChecks.map((text) => <li key={text}>{text}</li>)}
                </ul>
              </div>
              <div>
                <div className="tbl">
                  <div className="tr hd">
                    <span>Cashier</span><span>Expected</span><span>Confirmed</span><span>Status</span>
                  </div>
                  <div className="tr">
                    <span>Cashier 01</span><span>₦182,000</span><span>₦182,000</span><span>Matched</span>
                  </div>
                  <div className="tr">
                    <span>Cashier 02</span><span>₦230,000</span><span>₦214,500</span><span className="gap">Check</span>
                  </div>
                </div>
                <p className="cap">Sample data to show the layout. Busmo improves visibility; it does not promise zero loss.</p>
              </div>
            </div>
          </div>
        </section>

        <div className="w" id="terminal">
          <div className="dark">
            <div className="split">
              <div>
                <span className="tag">Hardware + software</span>
                <h2 style={{ fontSize: 42, lineHeight: 1.1, marginTop: 18 }}>Run your counter on Busmo One.</h2>
                <p className="lead">
                  A smart business terminal that checks out sales, tracks stock and stays connected to your Busmo account.
                </p>
                <ul className="chk">
                  {terminalChecks.map((text) => <li key={text}>{text}</li>)}
                </ul>
              </div>
              <div>
                <p className="sm">Founding offer</p>
                <div className="price">{onePrice}</div>
                <p className="lead" style={{ marginTop: 8 }}>
                  Includes 1 year of Busmo Scale free (bundle value up to ₦419,000).
                </p>
                <div className="row">
                  <button
                    className="btn"
                    style={{ background: '#fff', color: '#120a2b', borderColor: '#fff' }}
                    onClick={() => setShowPreorder(true)}
                  >
                    Buy Busmo One
                  </button>
                  <a className="btn o" href={PRICING_URL} style={{ background: 'transparent', color: '#fff', borderColor: '#8b5cff' }}>
                    View software plans
                  </a>
                </div>
                <p className="sm" style={{ marginTop: 16 }}>
                  Secure Paystack checkout. Our team coordinates delivery after payment.
                </p>
              </div>
            </div>
            <div className="gal">
              {terminalGallery.map((img) => (
                <figure key={img.src}>
                  <img src={img.src} alt={img.alt} />
                  <figcaption>{img.caption}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </div>

        <div className="w" id="start">
          <section className="sec" style={{ borderTop: 0, paddingTop: 0 }}>
            <h2>We’ll help you get started in 14 days.</h2>
            <p className="lead">You don’t have to figure it out alone.</p>
            <div className="grid">
              {startSteps.map((step, i) => (
                <div className="card" key={step.title}>
                  <div className="num">{i + 1}</div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              ))}
            </div>
            <h3 className="d" style={{ fontSize: 30, marginTop: 72 }}>Built first for shops with staff.</h3>
            <div className="grid" style={{ marginTop: 24 }}>
              {audiences.map((item) => (
                <div className={`card${item.best ? ' best' : ''}`} key={item.title}>
                  {item.best ? <span className="mk">Start here</span> : null}
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                  <a href={PRICING_URL}>{item.cta}</a>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="w">
          <section className="cta">
            <h2>Know your numbers. Control your business.</h2>
            <p className="lead" style={{ margin: '16px auto 0' }}>
              Start free, or talk to us first on WhatsApp.
            </p>
            <div className="row">
              <a className="btn" href={SIGNUP_URL}>Start 14-day free trial</a>
              <a className="btn o" href="#terminal">Get Busmo One</a>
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
      </main>

      <AskMOSupportAgent />
      <BusmoOnePreorderModal open={showPreorder} onClose={() => setShowPreorder(false)} />
    </>
  );
}
