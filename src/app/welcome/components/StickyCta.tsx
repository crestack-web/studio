'use client';

// Sticky mobile conversion bar: appears after the hero, hides again
// when the final CTA section is on screen (no double CTA). Mobile only
// via CSS. Translated; clicks tracked per market.

import React, { useEffect, useState } from 'react';
import { useWelcomeLang } from './WelcomeLang';
import { WHATSAPP_URL } from './SiteChrome';
import { signupUrl, trackWelcomeCta } from './track';

export function StickyCta() {
  const { t, lang, country } = useWelcomeLang();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const finalCta = document.querySelector('.bw .cta');
    let finalVisible = false;
    const io =
      finalCta && typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            ([entry]) => {
              finalVisible = entry.isIntersecting;
              setShow(window.scrollY > 640 && !finalVisible);
            },
            { threshold: 0.15 },
          )
        : null;
    if (finalCta && io) io.observe(finalCta);
    const onScroll = () => setShow(window.scrollY > 640 && !finalVisible);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      io?.disconnect();
    };
  }, []);

  if (!show) return null;

  return (
    <div className="sticky-cta">
      <a
        className="sticky-cta-primary"
        href={signupUrl(lang)}
        onClick={() => trackWelcomeCta('sticky_trial', lang, country)}
      >
        {t('hero.trial')}
      </a>
      <a
        className="sticky-cta-wa"
        href={WHATSAPP_URL}
        target="_blank"
        rel="noreferrer"
        onClick={() => trackWelcomeCta('sticky_whatsapp', lang, country)}
      >
        {t('final.whatsapp')}
      </a>
    </div>
  );
}
