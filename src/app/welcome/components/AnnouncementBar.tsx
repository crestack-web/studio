import React from 'react';
import { useWelcomeLang } from './WelcomeLang';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import { tx } from '@/lib/i18n/strings';
import { BUSMO_ONE_CONFIG, formatNgn, getBusmoOneChargePrice } from '@/lib/busmo-one/config';
import { BLACK_FRIDAY, isBlackFridayActive } from '@/lib/pricing';

export function AnnouncementBar() {
  const welcome = useWelcomeLang();
  const pub = usePublicLang();
  const lang = welcome.hasProvider ? welcome.lang : pub.lang;
  const t = (source: string) => tx(lang, source);
  const bf = isBlackFridayActive();
  const one = getBusmoOneChargePrice();

  return (
    <div className="announcement-bar" role="region" aria-label={t('Promotions')}>
      <div className="announcement-inner">
        <span className="announcement-text">
          {bf ? (
            <>
              <strong>{t(BLACK_FRIDAY.headline)}</strong>
              {' · '}
              {BUSMO_ONE_CONFIG.productName} {t('from')} {formatNgn(one.charge)}
              {one.saleActive ? (
                <>
                  {' '}
                  <s style={{ opacity: 0.75 }}>{formatNgn(one.list)}</s>
                </>
              ) : null}
              {' + '}
              {t(BUSMO_ONE_CONFIG.promotionLabel)}
            </>
          ) : (
            <>
              <strong>{BUSMO_ONE_CONFIG.productName}</strong>
              {' — '}
              {formatNgn(BUSMO_ONE_CONFIG.launchPriceNgn)} + {t(BUSMO_ONE_CONFIG.promotionLabel)}
            </>
          )}
        </span>
        <a href="/welcome#terminal" className="announcement-cta">
          {bf ? t('Buy now') : t('Get Busmo One')}
        </a>
      </div>
    </div>
  );
}
