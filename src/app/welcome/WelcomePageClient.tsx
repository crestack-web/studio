"use client";

import { useEffect, useState } from 'react';
import { AskMOSupportAgent } from './components/AskMOSupportAgent';
import { BusmoOnePreorderModal } from './components/BusmoOnePreorderModal';
import { SiteNav, SiteFooter, PRICING_URL, WHATSAPP_URL } from './components/SiteChrome';
import { useWelcomeLang } from './components/WelcomeLang';
import { DashboardMotion } from './components/DashboardMotion';
import { ConfigMotion } from './components/ConfigMotion';
import { WelcomeFaq } from './components/WelcomeFaq';
import { WelcomePricing } from './components/WelcomePricing';
import { LeakageCalculator } from './components/LeakageCalculator';
import { StickyCta } from './components/StickyCta';
import { signupUrl, trackWelcomeCta } from './components/track';
import type { WelcomeKey } from './translations';
import { formatNgn, getBusmoOneChargePrice } from '@/lib/busmo-one/config';
import './welcome-new.css';

const whatYouGet: { title: WelcomeKey; body: WelcomeKey }[] = [
  { title: 'get.1t', body: 'get.1b' },
  { title: 'get.2t', body: 'get.2b' },
  { title: 'get.3t', body: 'get.3b' },
  { title: 'get.4t', body: 'get.4b' },
];

const moneyChecks: WelcomeKey[] = ['money.c1', 'money.c2', 'money.c3', 'money.c4'];

const terminalChecks: WelcomeKey[] = ['term.c1', 'term.c2', 'term.c3', 'term.c4'];

const startSteps: { title: WelcomeKey; body: WelcomeKey }[] = [
  { title: 'start.1t', body: 'start.1b' },
  { title: 'start.2t', body: 'start.2b' },
  { title: 'start.3t', body: 'start.3b' },
];

const audiences: { title: WelcomeKey; body: WelcomeKey; cta: WelcomeKey; best?: boolean }[] = [
  { title: 'aud.1t', body: 'aud.1b', cta: 'aud.1cta', best: true },
  { title: 'aud.2t', body: 'aud.2b', cta: 'aud.2cta' },
  { title: 'aud.3t', body: 'aud.3b', cta: 'aud.3cta' },
  { title: 'aud.4t', body: 'aud.4b', cta: 'aud.4cta' },
];

const terminalGallery: { src: string; alt: WelcomeKey; caption: WelcomeKey }[] = [
  { src: '/welcome/welcome-terminal-front.jpg', alt: 'term.g1alt', caption: 'term.g1cap' },
  { src: '/welcome/welcome-terminal-back.jpg', alt: 'term.g2alt', caption: 'term.g2cap' },
  { src: '/welcome/welcome-terminal-box.jpg', alt: 'term.g3alt', caption: 'term.g3cap' },
];

/** Welcome homepage — the single "Know where every naira went" design.
 *  Rendered in the visitor's detected language (see page.tsx / i18n.ts);
 *  every string goes through t() so the nav picker switches instantly. */
export default function WelcomePageClient() {
  const { t, lang, country } = useWelcomeLang();
  const [showPreorder, setShowPreorder] = useState(false);
  const [onePaidMsg, setOnePaidMsg] = useState<string | null>(null);
  const onePrice = formatNgn(getBusmoOneChargePrice().charge);

  useEffect(() => {
    document.title = t('meta.title');
    const content = t('meta.desc');
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', content);
    else {
      const m = document.createElement('meta');
      m.name = 'description';
      m.content = content;
      document.head.appendChild(m);
    }
  }, [t, lang]);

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
          setOnePaidMsg(json.message || t('paid.default'));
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <main className="bw">
        <div className="w">
          <SiteNav sectionBase="" />
        </div>

        {onePaidMsg ? (
          <div className="notice" role="status">{onePaidMsg}</div>
        ) : null}

        <div className="w">
          <section className="hero">
            <div>
              <span className="tag">{t('hero.tag')}</span>
              <h1>{t('hero.h1')}</h1>
              <p className="lead">{t('hero.lead')}</p>
              <div className="row">
                <a className="btn" href={signupUrl(lang)} onClick={() => trackWelcomeCta('hero_trial', lang, country)}>{t('hero.trial')}</a>
                <a className="btn o" href="#terminal">{t('hero.seeTerminal')}</a>
              </div>
              <p className="fine">{t('hero.fine')}</p>
              <div className="mo-hero">
                <img src="/welcome/mo-waving.svg" alt="" width={800} height={800} />
                <div>
                  <strong>{t('ask.title')}</strong>
                  <p>{t('ask.aiSub')}</p>
                </div>
              </div>
            </div>
            <div>
              <div className="stage">
                <img
                  className="ph"
                  src="/welcome/welcome-terminal.jpg"
                  alt={t('hero.imgAlt')}
                />
                <div className="float">
                  <b>{t('hero.sample')}</b>
                  <div className="r"><span>{t('hero.expected')}</span><span>₦412,000</span></div>
                  <div className="r"><span>{t('hero.confirmed')}</span><span>₦396,500</span></div>
                  <div className="r gap"><span>{t('hero.toCheck')}</span><span>₦15,500</span></div>
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="sec" id="demo" style={{ borderTop: '1px solid var(--line)' }}>
          <div className="w">
            <span className="tag">{t('demo.tag')}</span>
            <h2 style={{ marginTop: 16 }}>{t('demo.h2')}</h2>
            <p className="lead" style={{ marginTop: 16, marginBottom: 36 }}>{t('demo.lead')}</p>
            <DashboardMotion />
          </div>
        </section>

        <section className="sec" id="how-it-works" style={{ borderTop: '1px solid var(--line)' }}>
          <div className="w">
            <span className="tag">{t('cfg.tag')}</span>
            <h2 style={{ marginTop: 16 }}>{t('cfg.h2')}</h2>
            <p className="lead" style={{ marginTop: 16, marginBottom: 36 }}>{t('cfg.lead')}</p>
            <ConfigMotion />
          </div>
        </section>

        <LeakageCalculator />

        <section className="sec" style={{ borderTop: '1px solid var(--line)' }}>
          <div className="w">
            <h2>{t('get.h2')}</h2>
            <p className="lead">{t('get.lead')}</p>
            <div className="grid">
              {whatYouGet.map((item, i) => (
                <div className="card" key={item.title}>
                  <div className="num">{i + 1}</div>
                  <h3>{t(item.title)}</h3>
                  <p>{t(item.body)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="sec" id="money">
          <div className="w">
            <div className="split">
              <div>
                <h2>{t('money.h2')}</h2>
                <p className="lead">{t('money.lead')}</p>
                <ul className="chk">
                  {moneyChecks.map((key) => <li key={key}>{t(key)}</li>)}
                </ul>
                <img className="mo-pose" src="/welcome/mo-thinking.svg" alt="" width={800} height={800} loading="lazy" />
              </div>
              <div>
                <div className="tbl">
                  <div className="tr hd">
                    <span>{t('money.cashier')}</span><span>{t('money.expected')}</span><span>{t('money.confirmed')}</span><span>{t('money.status')}</span>
                  </div>
                  <div className="tr">
                    <span>{t('money.cashier')} 01</span><span>₦182,000</span><span>₦182,000</span><span>{t('money.matched')}</span>
                  </div>
                  <div className="tr">
                    <span>{t('money.cashier')} 02</span><span>₦230,000</span><span>₦214,500</span><span className="gap">{t('money.check')}</span>
                  </div>
                </div>
                <p className="cap">{t('money.cap')}</p>
              </div>
            </div>
          </div>
        </section>

        <div className="w" id="terminal">
          <div className="dark">
            <div className="split">
              <div>
                <span className="tag">{t('term.tag')}</span>
                <h2 style={{ fontSize: 42, lineHeight: 1.1, marginTop: 18 }}>{t('term.h2')}</h2>
                <p className="lead">{t('term.lead')}</p>
                <ul className="chk">
                  {terminalChecks.map((key) => <li key={key}>{t(key)}</li>)}
                </ul>
              </div>
              <div>
                <p className="sm">{t('term.offer')}</p>
                <div className="price">{onePrice}</div>
                <p className="lead" style={{ marginTop: 8 }}>{t('term.includes')}</p>
                <div className="row">
                  <button
                    className="btn"
                    style={{ background: '#fff', color: '#120a2b', borderColor: '#fff' }}
                    onClick={() => setShowPreorder(true)}
                  >
                    {t('term.buy')}
                  </button>
                  <a className="btn o" href={PRICING_URL} style={{ background: 'transparent', color: '#fff', borderColor: '#8b5cff' }}>
                    {t('term.plans')}
                  </a>
                </div>
                <p className="sm" style={{ marginTop: 16 }}>{t('term.paystack')}</p>
              </div>
            </div>
            <div className="gal">
              {terminalGallery.map((img) => (
                <figure key={img.src}>
                  <img src={img.src} alt={t(img.alt)} />
                  <figcaption>{t(img.caption)}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </div>

        <div className="w" id="start">
          <section className="sec" style={{ borderTop: 0, paddingTop: 0 }}>
            <h2>{t('start.h2')}</h2>
            <p className="lead">{t('start.lead')}</p>
            <div className="grid">
              {startSteps.map((step, i) => (
                <div className="card" key={step.title}>
                  <div className="num">{i + 1}</div>
                  <h3>{t(step.title)}</h3>
                  <p>{t(step.body)}</p>
                </div>
              ))}
            </div>
            <h3 className="d" style={{ fontSize: 30, marginTop: 72 }}>{t('aud.h3')}</h3>
            <div className="grid" style={{ marginTop: 24 }}>
              {audiences.map((item) => (
                <div className={`card${item.best ? ' best' : ''}`} key={item.title}>
                  {item.best ? <span className="mk">{t('aud.startHere')}</span> : null}
                  <h3>{t(item.title)}</h3>
                  <p>{t(item.body)}</p>
                  <a href={PRICING_URL}>{t(item.cta)}</a>
                </div>
              ))}
            </div>
          </section>
        </div>

        <WelcomePricing />

        <WelcomeFaq />

        <div className="w">
          <section className="cta">
            <img className="mo-pose mo-cta" src="/welcome/mo-celebrating.svg" alt="" width={800} height={800} loading="lazy" />
            <h2>{t('final.h2')}</h2>
            <p className="lead" style={{ margin: '16px auto 0' }}>{t('final.lead')}</p>
            <div className="row">
              <a className="btn" href={signupUrl(lang)} onClick={() => trackWelcomeCta('final_trial', lang, country)}>{t('final.trial')}</a>
              <a className="btn o" href="#terminal">{t('final.get')}</a>
              <a className="btn o" href={WHATSAPP_URL} target="_blank" rel="noreferrer" onClick={() => trackWelcomeCta('final_whatsapp', lang, country)}>{t('final.whatsapp')}</a>
            </div>
          </section>
          <SiteFooter />
        </div>
      </main>

      <StickyCta />
      <AskMOSupportAgent />
      <BusmoOnePreorderModal open={showPreorder} onClose={() => setShowPreorder(false)} />
    </>
  );
}
