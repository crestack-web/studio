// Country → currency + NGN conversion for welcome-page prices.
// Rates are fetched server-side once a day (open.er-api.com, free, no
// key) in page.tsx and passed through context; FALLBACK_RATES (approx,
// Dec 2026) cover API outages. Billing itself is in ₦ — the page says so.

export const COUNTRY_CURRENCY: Record<string, string> = {
  NG: 'NGN', GH: 'GHS', KE: 'KES', ZA: 'ZAR', EG: 'EGP', ET: 'ETB',
  TZ: 'TZS', UG: 'UGX', RW: 'RWF', ZM: 'ZMW', AO: 'AOA', MZ: 'MZN',
  MA: 'MAD', DZ: 'DZD', TN: 'TND', LY: 'LYD', SD: 'SDG',
  SN: 'XOF', CI: 'XOF', ML: 'XOF', BF: 'XOF', NE: 'XOF', TG: 'XOF',
  BJ: 'XOF', GW: 'XOF',
  CM: 'XAF', GA: 'XAF', CG: 'XAF', TD: 'XAF', CF: 'XAF', GQ: 'XAF',
  CD: 'CDF', BW: 'BWP', NA: 'NAD', ZW: 'ZWL', MW: 'MWK', MU: 'MUR',
  SL: 'SLE', LR: 'LRD', GM: 'GMD', GN: 'GNF', MR: 'MRU', SO: 'SOS',
  DJ: 'DJF', ER: 'ERN', SS: 'SSP', BI: 'BIF', MG: 'MGA', CV: 'CVE',
  ST: 'STN', KM: 'KMF', SC: 'SCR', LS: 'LSL', SZ: 'SZL',
  US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', AE: 'AED', SA: 'SAR',
  FR: 'EUR', DE: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', BE: 'EUR',
  PT: 'EUR', IE: 'EUR', AT: 'EUR', FI: 'EUR',
};

export type FxRates = Record<string, number>;

/** Approx NGN-based rates, only used if the live fetch fails. */
export const FALLBACK_RATES: FxRates = {
  NGN: 1, GHS: 0.0086, KES: 0.093, XOF: 0.447, XAF: 0.447, ZAR: 0.0129,
  EGP: 0.0387, ETB: 0.116, TZS: 1.98, UGX: 3.04, RWF: 1.09, ZMW: 0.016,
  AOA: 0.664, MZN: 0.0457, MAD: 0.0074, DZD: 0.101, USD: 0.000715,
  EUR: 0.000682, GBP: 0.000573,
};

/** Familiar symbols where Intl would print an ISO code. */
const CURRENCY_SYMBOL: Record<string, string> = {
  GHS: 'GH₵', KES: 'KSh', ZAR: 'R', EGP: 'E£', TZS: 'TSh', UGX: 'USh',
  XOF: 'FCFA', XAF: 'FCFA', ETB: 'Br', RWF: 'RF', ZMW: 'K', AOA: 'Kz',
  MZN: 'MT', MAD: 'د.م.', DZD: 'دج', USD: '$', EUR: '€', GBP: '£',
};

export function currencyForCountry(country: string | null): string {
  if (!country) return 'NGN';
  return COUNTRY_CURRENCY[country.toUpperCase()] ?? 'NGN';
}

/** Round to a clean price point for the magnitude. */
function niceRound(value: number): number {
  if (value >= 100000) return Math.round(value / 1000) * 1000;
  if (value >= 10000) return Math.round(value / 500) * 500;
  if (value >= 1000) return Math.round(value / 100) * 100;
  if (value >= 100) return Math.round(value / 10) * 10;
  if (value >= 20) return Math.round(value);
  return Math.round(value * 2) / 2;
}

/**
 * Format an NGN amount in the visitor's currency, e.g. ₦15,000 →
 * "GH₵130", "KSh1,400", "FCFA 6,700", "$10.50". Falls back to ₦ when
 * the currency or rate is unknown.
 */
export function formatLocalPrice(
  ngnAmount: number,
  country: string | null,
  rates: FxRates,
  locale: string,
): string {
  const currency = currencyForCountry(country);
  const rate = rates[currency];
  if (currency === 'NGN' || !rate) {
    return `₦${ngnAmount.toLocaleString('en-NG')}`;
  }
  const converted = niceRound(ngnAmount * rate);
  const symbol = CURRENCY_SYMBOL[currency];
  if (symbol) {
    const num =
      converted < 20 && converted % 1 !== 0
        ? converted.toFixed(2)
        : converted.toLocaleString('en-US');
    return currency === 'XOF' || currency === 'XAF'
      ? `${num} ${symbol}`
      : `${symbol}${num}`;
  }
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: converted < 20 && converted % 1 !== 0 ? 2 : 0,
    }).format(converted);
  } catch {
    return `${currency} ${converted.toLocaleString('en-US')}`;
  }
}
