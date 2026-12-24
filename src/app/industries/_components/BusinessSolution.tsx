'use client';

import { usePublicLang } from '@/lib/i18n/PublicLang';
import Link from 'next/link';
import { getSuiteFamily } from '@/lib/industries/suite-catalog';
import { SuiteChrome, SuiteProductGrid } from './SuiteChrome';
import styles from './SuiteChrome.module.css';

export function BusinessSolution() {
  const { t: tx } = usePublicLang();
  const family = getSuiteFamily('business');

  return (
    <SuiteChrome family={family} sectionLinks>
      <section className={styles.hero}>
        <div className={styles.heroKicker}>{tx('Busmo Business')}</div>
        <h1>{tx('Control sales, stock, cash and staff.')}</h1>
        <p>
          {tx('One system for growing African businesses — see what sold, where the money went, and whether you are actually making a profit. Built for everyday SMEs.')}{' '}</p>
        <div className={styles.heroCtas}>
          <Link href={family.signupHref} className={styles.btnPrimary}>
            {tx('Start free trial')}{' '}</Link>
          <Link href={family.loginHref} className={styles.btnGhost}>
            {tx('Sign in')}{' '}</Link>
        </div>
        <p style={{ marginTop: 12, opacity: 0.7, fontSize: 14 }}>{tx('14-day free trial · Works offline · Cancel anytime')}</p>
      </section>

      <div className={styles.sectionTitle}>{tx('What you get')}</div>
      <SuiteProductGrid family={family} />

      <section style={{ marginTop: 40, marginBottom: 24 }}>
        <div className={styles.sectionTitle}>{tx('Why Busmo Business')}</div>
        <div className={styles.productGrid}>
          <article className={styles.productCard}>
            <h3 className={styles.productName}>{tx('Sales & stock linked')}</h3>
            <p className={styles.productBlurb}>
              {tx('Every sale updates inventory so you always know what is left — without a second spreadsheet.')}{' '}</p>
          </article>
          <article className={styles.productCard}>
            <h3 className={styles.productName}>{tx('Cashflow clarity')}</h3>
            <p className={styles.productBlurb}>
              {tx('Money in, money out, and profit in plain language. See the day, the week, and the month.')}{' '}</p>
          </article>
          <article className={styles.productCard}>
            <h3 className={styles.productName}>{tx('Staff accountability')}</h3>
            <p className={styles.productBlurb}>
              {tx('Know who sold what, when. Roles and activity so the business runs when you are not on the floor.')}{' '}</p>
          </article>
          <article className={styles.productCard}>
            <h3 className={styles.productName}>{tx('Ask MO')}</h3>
            <p className={styles.productBlurb}>
              {tx('Your AI business assistant — answers about sales, stock and cash from your own numbers.')}{' '}</p>
          </article>
        </div>
      </section>

      <section style={{ textAlign: 'center', padding: '48px 16px 64px' }}>
        <h2 style={{ fontSize: 28, marginBottom: 12 }}>{tx('Ready to take control?')}</h2>
        <p style={{ opacity: 0.75, marginBottom: 24, maxWidth: 480, marginLeft: 'auto', marginRight: 'auto' }}>
          {tx('Start with sales and stock. Add cashflow, staff and MO as you grow.')}{' '}</p>
        <Link href={family.signupHref} className={styles.btnPrimary}>
          {tx('Get started free')}{' '}</Link>
      </section>
    </SuiteChrome>
  );
}
