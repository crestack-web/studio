'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from './LangContext';
import { useCurrency } from './CurrencyContext';
import { getPosStatus, posFetch, type PosTerminal } from '@/lib/pos/client';
import styles from './MoniepointPos.module.css';

type Phase =
  | 'pick'
  | 'pushing'
  | 'waiting'
  | 'approved'
  | 'declined'
  | 'expired'
  | 'error';

/**
 * Record Sale → Moniepoint POS: pick terminal, push amount,
 * wait for webhook/poll confirmation. Sale is recorded
 * server-side exactly once on approval.
 */
export default function MoniepointSalePanel(props: {
  businessId: string;
  total: number;
  products: { productId: string; name: string; price: number; costPrice: number; quantity: number }[];
  note?: string;
  staffName?: string;
  onApproved: (saleId: string | null) => void;
  onCancel: () => void;
}) {
  const { tx } = useTranslation();
  const { formatMoney } = useCurrency();
  const [terminals, setTerminals] = useState<PosTerminal[]>([]);
  const [terminalId, setTerminalId] = useState('');
  const [phase, setPhase] = useState<Phase>('pick');
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [connected, setConnected] = useState<boolean | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stoppedRef = useRef(false);

  useEffect(() => {
    stoppedRef.current = false;
    (async () => {
      const res = await getPosStatus(props.businessId);
      if (!res.ok) {
        setConnected(false);
        setError(
          (res.data as any)?.error ||
            tx('Moniepoint is not connected. Connect it in Settings → Moniepoint POS.')
        );
        return;
      }
      setConnected(res.data.connected);
      const active = (res.data.terminals || []).filter((t) => t.active);
      setTerminals(active);
      const last =
        typeof window !== 'undefined'
          ? window.localStorage.getItem('busmo_last_moniepoint_terminal')
          : null;
      setTerminalId(
        active.find((t) => t.id === last)?.id || active[0]?.id || ''
      );
      if (!res.data.connected) {
        setError(tx('Moniepoint is not connected. Connect it in Settings → Moniepoint POS.'));
      } else if (!active.length) {
        setError(tx('No Moniepoint terminal added yet. Add one in Settings → Moniepoint POS.'));
      }
    })();
    return () => {
      stoppedRef.current = true;
      if (pollRef.current) clearTimeout(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.businessId]);

  const poll = useCallback(
    (ref: string, attempt: number) => {
      const delay = Math.min(2000 + attempt * 1000, 8000);
      pollRef.current = setTimeout(async () => {
        if (stoppedRef.current) return;
        const res = await posFetch(
          `/api/integrations/moniepoint/status/${encodeURIComponent(ref)}?businessId=${encodeURIComponent(props.businessId)}`
        );
        if (stoppedRef.current) return;
        const status = (res.data as any)?.status;
        if (status === 'approved') {
          setPhase('approved');
          setTimeout(() => props.onApproved((res.data as any)?.saleId || null), 900);
          return;
        }
        if (status === 'declined' || status === 'cancelled' || status === 'mismatch') {
          setPhase('declined');
          setError(
            status === 'mismatch'
              ? tx('Payment amount did not match the sale. Check the terminal and Daily Check before retrying.')
              : tx('Payment was declined or cancelled on the terminal.')
          );
          return;
        }
        if (status === 'expired') {
          setPhase('expired');
          return;
        }
        if (attempt > 60) {
          setPhase('expired');
          return;
        }
        poll(ref, attempt + 1);
      }, delay);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.businessId]
  );

  async function push() {
    if (!terminalId) return setError(tx('Select a terminal first'));
    setPhase('pushing');
    setError('');
    try {
      window.localStorage.setItem('busmo_last_moniepoint_terminal', terminalId);
    } catch {}
    const res = await posFetch('/api/integrations/moniepoint/push', {
      method: 'POST',
      body: {
        businessId: props.businessId,
        terminalId,
        total: props.total,
        products: props.products,
        note: props.note,
        staffName: props.staffName,
        paymentMethod: 'ANY',
      },
    });
    if (!res.ok) {
      setPhase('error');
      setError((res.data as any)?.error || tx('Could not send payment to terminal'));
      return;
    }
    const ref = (res.data as any).merchantReference as string;
    setReference(ref);
    setPhase('waiting');
    poll(ref, 0);
  }

  return (
    <div className={styles.card} style={{ marginTop: 14 }}>
      <h3 className={styles.title}>{tx('Moniepoint POS payment')}</h3>

      {phase === 'pick' || phase === 'error' ? (
        <>
          <p className={styles.sub}>
            {tx('The amount will appear on the terminal. The customer pays by card or transfer, and Busmo records the sale automatically.')}
          </p>
          <div className={styles.bigAmount} style={{ marginTop: 10 }}>
            {formatMoney(props.total)}
          </div>
          <div className={styles.field}>
            <label className={styles.label}>{tx('Terminal')}</label>
            <select
              className={styles.select}
              value={terminalId}
              onChange={(e) => setTerminalId(e.target.value)}
              disabled={!terminals.length}
            >
              {terminals.length === 0 && <option value="">{tx('No terminal available')}</option>}
              {terminals.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label || tx('Terminal')} · {t.terminal_serial}
                </option>
              ))}
            </select>
          </div>
          {error && <p className={styles.error}>{error}</p>}
          <div className={styles.row}>
            <button
              type="button"
              className={styles.btn}
              disabled={!connected || !terminalId}
              onClick={push}
            >
              {tx('Send to terminal')}
            </button>
            <button type="button" className={styles.btnGhost} onClick={props.onCancel}>
              {tx('Use another payment method')}
            </button>
          </div>
        </>
      ) : phase === 'pushing' || phase === 'waiting' ? (
        <div className={styles.waiting}>
          <div className={styles.spinner} aria-hidden />
          <div className={styles.bigAmount}>{formatMoney(props.total)}</div>
          <p className={styles.sub}>
            {phase === 'pushing'
              ? tx('Sending to terminal…')
              : tx('Waiting for customer to pay on the Moniepoint terminal…')}
          </p>
          {reference && <p className={styles.mono}>{reference}</p>}
          <button
            type="button"
            className={styles.btnGhost}
            onClick={() => {
              stoppedRef.current = true;
              if (pollRef.current) clearTimeout(pollRef.current);
              props.onCancel();
            }}
          >
            {tx('Stop waiting (payment can still reconcile in Daily Check)')}
          </button>
        </div>
      ) : phase === 'approved' ? (
        <div className={styles.waiting}>
          <div className={styles.bigAmount} style={{ color: '#15803d' }}>
            {tx('Paid')} ✓
          </div>
          <p className={styles.sub}>{tx('Sale recorded and reconciled automatically.')}</p>
        </div>
      ) : (
        <div className={styles.waiting}>
          <div className={styles.bigAmount}>
            {phase === 'expired' ? tx('Timed out') : tx('Not paid')}
          </div>
          <p className={styles.sub}>
            {error ||
              tx('No confirmation received. Check the terminal before retrying so the customer is not charged twice.')}
          </p>
          <div className={styles.row} style={{ justifyContent: 'center' }}>
            <button type="button" className={styles.btn} onClick={() => setPhase('pick')}>
              {tx('Try again')}
            </button>
            <button type="button" className={styles.btnGhost} onClick={props.onCancel}>
              {tx('Use another payment method')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
