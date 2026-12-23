'use client';

import Link from 'next/link';
import { SOLUTION_ICONS } from '@/lib/industries/solution-icons';
import { SUITE_FAMILIES, getSuiteFamily } from '@/lib/industries/suite-catalog';
import { SuiteChrome, SuiteProductGrid } from './_components/SuiteChrome';
import { SolutionsSlideshow } from './_components/SolutionsSlideshow';
import styles from './_components/SuiteChrome.module.css';
import { PublicLangProvider, usePublicLang } from '@/lib/i18n/PublicLang';

export default function IndustriesHubPage() {
  return (
    <PublicLangProvider>
      <IndustriesHubInner />
    </PublicLangProvider>
  );
}

function IndustriesHubInner() {
  const { t } = usePublicLang();
  const family = getSuiteFamily('business');

  return (
    <SuiteChrome family={family}>
      <section className={styles.hero}>
        <div className={styles.heroKicker}>{t('Busmo Solutions')}</div>
        <h1>{t('One platform. Built for how you work.')}</h1>
        <p>
          {t('Switch products the way your team works — Business for SMEs, Hospitality for hotels, Professional for service firms. Same design. Same account system. Different operations.')}
        </p>
        <div className={styles.heroCtas}>
          <Link href={family.signupHref} className={styles.btnPrimary}>
            {t('Get started')}
          </Link>
          <Link href={family.loginHref} className={styles.btnGhost}>
            {t('Sign in')}
          </Link>
        </div>
      </section>

      <SolutionsSlideshow />

      <div className={styles.sectionTitle}>{t('Choose a solution')}</div>
      <div className={styles.productGrid}>
        {SUITE_FAMILIES.map((f) => (
          <article key={f.id} className={styles.productCard}>
            <div className={styles.productHeader}>
              <img
                src={SOLUTION_ICONS[f.id] || '/email-logo.png'}
                alt=""
                width={36}
                height={36}
                style={{ width: 36, height: 36, objectFit: 'contain' }}
              />
              <h3 className={styles.productName}>{f.productName}</h3>
            </div>
            <p className={styles.productBlurb}>{t(f.description)}</p>
            <Link href={f.href} className={styles.tryLink}>
              {t('Open {name}', { name: t(f.label) })} <span aria-hidden>›</span>
            </Link>
          </article>
        ))}
      </div>

      <div className={styles.sectionTitle} style={{ marginTop: 28 }}>
        {t('Featured in Business')}
      </div>
      <SuiteProductGrid family={family} />
    </SuiteChrome>
  );
}
