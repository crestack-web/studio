'use client';

// Translated FAQ accordion for the welcome page (content adapted from the
// existing FAQSection copy). Accessible buttons + aria-expanded; answers
// stay in the DOM so search engines and no-JS readers still see them.

import React, { useState } from 'react';
import { useWelcomeLang } from './WelcomeLang';
import type { WelcomeKey } from '../translations';

const FAQS: { q: WelcomeKey; a: WelcomeKey }[] = [
  { q: 'faq.q1', a: 'faq.a1' },
  { q: 'faq.q2', a: 'faq.a2' },
  { q: 'faq.q3', a: 'faq.a3' },
  { q: 'faq.q4', a: 'faq.a4' },
  { q: 'faq.q5', a: 'faq.a5' },
  { q: 'faq.q6', a: 'faq.a6' },
];

export function WelcomeFaq() {
  const { t } = useWelcomeLang();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section className="sec" id="faq">
      <div className="w">
        <h2>{t('faq.h2')}</h2>
        <div className="faq-list">
          {FAQS.map((faq, i) => {
            const isOpen = open === i;
            return (
              <div className={`faq-item${isOpen ? ' is-open' : ''}`} key={faq.q}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${i}`}
                    id={`faq-button-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                  >
                    <span>{t(faq.q)}</span>
                    <span className="faq-arrow" aria-hidden="true">▾</span>
                  </button>
                </h3>
                <div
                  className="faq-panel"
                  id={`faq-panel-${i}`}
                  role="region"
                  aria-labelledby={`faq-button-${i}`}
                  hidden={!isOpen}
                >
                  <p>{t(faq.a)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
