'use client';

import React, { useEffect, useState } from 'react';
import { useTranslation } from './LangContext';
import { useCurrency } from './CurrencyContext';
import { posFetch } from '@/lib/pos/client';
import styles from './MoniepointPos.module.css';

type Summary = {
  approvedCount: number;
  approvedTotalKobo: number;
  cardTotalKobo: number;
  transferTotalKobo: number;
  pending: { merchantReference: string; amountKobo: number; terminalSerial: string; ageMinutes: number }[];
  attention: { merchantReference: string; amountKobo: number; status: string; message: string | null }[];
};

/**
 * Daily Check Moniepoint lines: approved POS money is expected in
 * the bank (not the cash drawer); pending is excluded from cash
 * shortage math; mismatches need owner attention.
 */
export default function MoniepointDailyCheck(props: {
  businessId: string;
  date: string;
}) {
  const { tx } = useTranslation();
  const { formatMoney } = useCurrency();
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    if (!props.businessId) return;
    let cancelled = false;
    (async () => {
      const res = await posFetch<Summary>(
        `/api/integrations/moniepoint/summary?businessId=${encodeURIComponent(props.businessId)}&date=${encodeURIComponent(props.date)}`
      );
      if (!cancelled && res.ok) setSummary(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [props.businessId, props.date]);

  if (!summary) return null;
  const hasAny =
    summary.approvedCount > 0 || summary.pending.length > 0 || summary.attention.length > 0;
  if (!hasAny) return null;

  const naira = (kobo: number) => formatMoney(kobo / 100);
  return (
    <div className={styles.card} style={{ marginBottom: 16 }}>
      <h3 className={styles.title}>{tx('Moniepoint POS — expected in bank')}</h3>
      <p className={styles.sub}>
        {tx('Approved terminal payments settle to your Moniepoint account, not the cash drawer. Pending payments are not counted as cash.')}
      </p>
      <div className={styles.summaryGrid}>
        <div className={styles.summaryCell}>
          <div className={styles.summaryLabel}>{tx('Approved total')}</div>
          <div className={styles.summaryValue}>{naira(summary.approvedTotalKobo)}</div>
          <div className={styles.sub}>{summary.approvedCount} {tx('payments')}</div>
        </div>
        <div className={styles.summaryCell}>
          <div className={styles.summaryLabel}>{tx('Card')}</div>
          <div className={styles.summaryValue}>{naira(summary.cardTotalKobo)}</div>
        </div>
        <div className={styles.summaryCell}>
          <div className={styles.summaryLabel}>{tx('POS transfer')}</div>
          <div className={styles.summaryValue}>{naira(summary.transferTotalKobo)}</div>
        </div>
        <div className={styles.summaryCell}>
          <div className={styles.summaryLabel}>{tx('Pending')}</div>
          <div className={styles.summaryValue}>{summary.pending.length}</div>
        </div>
      </div>
      {summary.pending.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className={styles.label}>{tx('Waiting for confirmation')}</div>
          {summary.pending.map((p) => (
            <div key={p.merchantReference} className={styles.terminalRow}>
              <span className={styles.mono}>{p.merchantReference}</span>
              <span>
                {naira(p.amountKobo)} · {p.terminalSerial} · {p.ageMinutes}m
              </span>
            </div>
          ))}
        </div>
      )}
      {summary.attention.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className={styles.label} style={{ color: '#b45309' }}>
            {tx('Needs attention')}
          </div>
          {summary.attention.map((a) => (
            <div key={a.merchantReference} className={styles.terminalRow}>
              <span className={styles.mono}>{a.merchantReference}</span>
              <span>
                {naira(a.amountKobo)} · {a.status}
                {a.message ? ` · ${a.message}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
