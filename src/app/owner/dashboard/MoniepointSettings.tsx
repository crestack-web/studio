'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from './AppContext';
import { useTranslation } from './LangContext';
import { getPosStatus, posFetch, type PosConnectionStatus } from '@/lib/pos/client';
import styles from './MoniepointPos.module.css';

/**
 * Settings → Moniepoint POS: merchant-connect flow.
 * Merchant enables ERP integration + creates an API client in their
 * own Moniepoint dashboard, pastes the key here, adds terminal
 * serials, and pastes Busmo's webhook URL back into Moniepoint.
 */
export default function MoniepointSettings() {
  const { user, showToast } = useApp();
  const { tx } = useTranslation();
  const businessId = user?.businessId || '';
  const [status, setStatus] = useState<PosConnectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [serial, setSerial] = useState('');
  const [label, setLabel] = useState('');

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    const res = await getPosStatus(businessId);
    if (res.ok) setStatus(res.data);
    else if (res.status === 402) {
      setError(
        (res.data as any)?.error ||
          tx('Moniepoint POS is a Growth plan feature. Upgrade to connect your terminal.')
      );
    }
    setLoading(false);
  }, [businessId, tx]);

  useEffect(() => {
    load();
  }, [load]);

  async function connect() {
    if (!apiKey.trim()) return setError(tx('Paste your Moniepoint API key first'));
    setBusy(true);
    setError('');
    const res = await posFetch('/api/integrations/moniepoint/connect', {
      method: 'POST',
      body: {
        businessId,
        apiKey: apiKey.trim(),
        webhookSecret: webhookSecret.trim() || undefined,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError((res.data as any)?.error || tx('Connection failed'));
      return;
    }
    setApiKey('');
    setWebhookSecret('');
    showToast(tx('Moniepoint connected'));
    load();
  }

  async function disconnect() {
    if (!window.confirm(tx('Disconnect Moniepoint? Terminals will stop receiving Busmo payments.'))) return;
    setBusy(true);
    const res = await posFetch(
      `/api/integrations/moniepoint/connect?businessId=${encodeURIComponent(businessId)}`,
      { method: 'DELETE' }
    );
    setBusy(false);
    if (res.ok) {
      showToast(tx('Moniepoint disconnected'));
      load();
    } else setError((res.data as any)?.error || tx('Disconnect failed'));
  }

  async function addTerminal() {
    if (!serial.trim()) return setError(tx('Enter the terminal serial number'));
    setBusy(true);
    setError('');
    const res = await posFetch('/api/integrations/moniepoint/terminals', {
      method: 'POST',
      body: { businessId, terminalSerial: serial.trim(), label: label.trim() || undefined },
    });
    setBusy(false);
    if (!res.ok) {
      setError((res.data as any)?.error || tx('Could not add terminal'));
      return;
    }
    setSerial('');
    setLabel('');
    showToast(tx('Terminal added'));
    load();
  }

  async function removeTerminal(id: string) {
    setBusy(true);
    await posFetch(
      `/api/integrations/moniepoint/terminals?businessId=${encodeURIComponent(businessId)}&terminalId=${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    setBusy(false);
    load();
  }

  function copyWebhook() {
    if (!status?.webhookUrl) return;
    navigator.clipboard?.writeText(status.webhookUrl).then(
      () => showToast(tx('Webhook URL copied')),
      () => showToast(status.webhookUrl)
    );
  }

  if (loading) return <p className={styles.sub}>{tx('Loading Moniepoint…')}</p>;

  const connected = !!status?.connected;
  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <h3 className={styles.title}>{tx('Moniepoint POS')}</h3>
          <span className={`${styles.badge} ${connected ? styles.badgeOk : styles.badgeWarn}`}>
            {connected ? tx('Connected') : tx('Not connected')}
          </span>
        </div>
        <p className={styles.sub}>
          {tx('Push the sale amount to your Moniepoint terminal and let the payment reconcile itself into Busmo — sale, stock and Daily Check update automatically. Your money still settles to your own Moniepoint account.')}
        </p>
        {connected && status?.connection && (
          <p className={styles.sub} style={{ marginTop: 8 }}>
            {status.connection.provider_business_name || tx('Moniepoint business')}
            {status.connection.last_webhook_at
              ? ` · ${tx('Last webhook')} ${new Date(status.connection.last_webhook_at).toLocaleString()}`
              : ` · ${tx('No webhook received yet — finish step 4 below')}`}
          </p>
        )}
        {status && !status.encryptionConfigured && (
          <p className={styles.error}>
            {tx('Server setup incomplete: POS_CREDENTIALS_ENCRYPTION_KEY must be set before connecting.')}
          </p>
        )}

        <ol className={styles.steps}>
          <li>{tx('In Moniepoint dashboard: Settings → POS Terminal Configuration → POS Terminal Features → turn on ERP Integration.')}</li>
          <li>{tx('Settings → POS Apps Developer → Integrations → Custom → create an API client for your business and copy the API key.')}</li>
          <li>{tx('Paste the API key below and connect.')}</li>
          <li>{tx('Settings → POS Apps Developer → Webhooks → New Subscription: paste the Busmo webhook URL, select Purchase, Transfers, Card Transfers and POS Transfers. Copy the secret Moniepoint shows and save it below.')}</li>
          <li>{tx('Add each terminal serial (on the terminal / dashboard) so cashiers can pick the right device.')}</li>
        </ol>

        <div className={styles.field}>
          <label className={styles.label}>{tx('Busmo webhook URL (paste into Moniepoint)')}</label>
          <div className={styles.urlBox}>
            <span className={styles.mono}>{status?.webhookUrl || 'https://busmo.io/api/webhooks/moniepoint'}</span>
            <button type="button" className={styles.btnGhost} onClick={copyWebhook}>
              {tx('Copy')}
            </button>
          </div>
        </div>

        <div className={styles.field}>
          <label className={styles.label}>{tx('Moniepoint API key')}</label>
          <input
            className={styles.input}
            type="password"
            autoComplete="off"
            placeholder={connected ? tx('Paste a new key to reconnect') : tx('Paste API key')}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>{tx('Webhook secret (from Moniepoint, optional but recommended)')}</label>
          <input
            className={styles.input}
            type="password"
            autoComplete="off"
            placeholder={tx('Paste webhook secret')}
            value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)}
          />
        </div>

        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.row}>
          <button type="button" className={styles.btn} disabled={busy} onClick={connect}>
            {busy ? tx('Working…') : connected ? tx('Reconnect / update key') : tx('Connect Moniepoint')}
          </button>
          {connected && (
            <button type="button" className={styles.btnGhost} disabled={busy} onClick={disconnect}>
              {tx('Disconnect')}
            </button>
          )}
        </div>
      </div>

      {connected && (
        <div className={styles.card}>
          <h3 className={styles.title}>{tx('Terminals')}</h3>
          <p className={styles.sub}>{tx('Cashiers pick one of these when a customer pays by Moniepoint POS.')}</p>
          <div>
            {(status?.terminals || [])
              .filter((t) => t.active)
              .map((t) => (
                <div key={t.id} className={styles.terminalRow}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{t.label || tx('Terminal')}</div>
                    <div className={styles.mono}>{t.terminal_serial}</div>
                  </div>
                  <button type="button" className={styles.btnGhost} disabled={busy} onClick={() => removeTerminal(t.id)}>
                    {tx('Remove')}
                  </button>
                </div>
              ))}
            {(status?.terminals || []).filter((t) => t.active).length === 0 && (
              <p className={styles.sub} style={{ marginTop: 10 }}>
                {tx('No terminals yet — add your first serial below.')}
              </p>
            )}
          </div>
          <div className={styles.field}>
            <label className={styles.label}>{tx('Terminal serial')}</label>
            <input className={styles.input} value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="P260…" />
          </div>
          <div className={styles.field}>
            <label className={styles.label}>{tx('Label (e.g. Counter 1)')}</label>
            <input className={styles.input} value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className={styles.row}>
            <button type="button" className={styles.btn} disabled={busy} onClick={addTerminal}>
              {tx('Add terminal')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
