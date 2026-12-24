'use client';

import React, { useState } from 'react';
import { usePublicLang } from '@/lib/i18n/PublicLang';

interface ProductCardProps {
  name: string;
  priceLabel: string;
  stock: number;
  imageUrl?: string;
  emoji?: string;
  category?: string;
  sku?: string;
  selectedQty?: number;
  disabled?: boolean;
  onClick: () => void;
}

/* Staff Sale / Terminal product card: picture first, clear detail below.
   No image (or a broken image URL) falls back to a green initial tile —
   never a broken-image icon. All labels come from real product data. */
export function ProductCard({
  name,
  priceLabel,
  stock,
  imageUrl,
  emoji,
  category,
  sku,
  selectedQty = 0,
  disabled = false,
  onClick,
}: ProductCardProps) {
  const { t, lang } = usePublicLang();
  const [imgError, setImgError] = useState(false);
  const outOfStock = stock <= 0;
  const lowStock = stock > 0 && stock <= 5;
  const selected = selectedQty > 0;
  const stockLabel = new Intl.NumberFormat(lang).format(stock);
  const meta = [category, sku ? `SKU ${sku}` : ''].filter(Boolean).join(' · ');
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';

  return (
    <button
      type="button"
      className={`pc${selected ? ' sel' : ''}${outOfStock ? ' oos' : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-disabled={outOfStock || disabled}
      aria-pressed={selected}
      aria-label={`${name}, ${priceLabel}, ${
        outOfStock
          ? t('Out of Stock')
          : t('{stock} in stock', { stock: stockLabel })
      }`}
    >
      <span className="p-media" aria-hidden="true">
        {imageUrl && !imgError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt=""
            className="p-img"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <span className="p-placeholder">
            <span className="p-initial">{initial}</span>
            {emoji ? <span className="p-em">{emoji}</span> : null}
          </span>
        )}
        {selected ? (
          <span className="p-qt">
            {new Intl.NumberFormat(lang).format(selectedQty)}
          </span>
        ) : null}
        {outOfStock ? <span className="p-oos-badge">{t('Out of Stock')}</span> : null}
      </span>
      <span className="p-body">
        <span className="p-nm">{name}</span>
        {meta ? <span className="p-meta">{meta}</span> : null}
        <span className="p-row">
          <span className="p-pr">{priceLabel}</span>
          {outOfStock ? (
            <span className="p-stock p-oos">{t('Out of Stock')}</span>
          ) : lowStock ? (
            <span className="p-stock p-ls">
              {t('⚠️ Only {stock} left', { stock: stockLabel })}
            </span>
          ) : (
            <span className="p-stock">{t('{stock} in stock', { stock: stockLabel })}</span>
          )}
        </span>
      </span>
    </button>
  );
}
