'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from '@/app/owner/dashboard/AppContext';
import { getSupabase } from '@/lib/supabase';
import styles from './CreditPurchaseModal.module.css';

interface CreditPack {
  id: string;
  credits: number;
  priceKobo: number;
  name: string;
  description?: string | null;
  popular?: boolean;
}

async function authHeaders(): Promise<Record<string, string>> {
  const supabase = getSupabase();
  let { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    const { data } = await supabase.auth.refreshSession();
    session = data.session;
  }
  const token = session?.access_token;
  if (!token) throw new Error('Please sign in again');
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

interface CreditPurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function CreditPurchaseModal({ isOpen, onClose, onSuccess }: CreditPurchaseModalProps) {
  const { user } = useApp();
  const [selectedPack, setSelectedPack] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [packs, setPacks] = useState<CreditPack[]>([]);
  const [loadingPacks, setLoadingPacks] = useState(false);

  // Packages + prices are server-defined (mo_credit_packages); the old
  // modal invented packs and posted to a dead Firebase function that
  // never granted credits.
  useEffect(() => {
    if (!isOpen || !user?.businessId) return;
    let cancelled = false;
    (async () => {
      setLoadingPacks(true);
      try {
        const headers = await authHeaders();
        const res = await fetch(
          `/api/mo-sales/credits?businessId=${encodeURIComponent(user.businessId!)}`,
          { headers }
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not load credit packs');
        if (!cancelled) {
          setPacks(
            (json.packages || []).map((pkg: any, i: number) => ({
              ...pkg,
              popular: i === 1,
            }))
          );
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Could not load credit packs');
      } finally {
        if (!cancelled) setLoadingPacks(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isOpen, user?.businessId]);

  const handlePurchase = async (pack: CreditPack) => {
    if (!user?.businessId) {
      setError('No business found for this account. Please try again.');
      return;
    }
    setSelectedPack(pack.id);
    setIsProcessing(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/mo-sales/credits/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify({ businessId: user.businessId, packageId: pack.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to initialize payment');
      if (json.authorizationUrl) {
        window.location.href = json.authorizationUrl;
      } else {
        throw new Error('No checkout URL returned');
      }
    } catch (err: any) {
      console.error('Payment initialization error:', err);
      setError(err?.message || 'We are having issues connecting with payment processors. Please try again later.');
      setIsProcessing(false);
      setSelectedPack(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.moToken}>
              <img src="/mo-thinking.svg" alt="MO" className={styles.moLogo} />
            </div>
            <div>
              <h2>MO Credits</h2>
              <p className={styles.headerSubtitle}>Top up MO for Ask MO, MO Sales, and all MO features</p>
            </div>
          </div>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className={styles.content}>
          {error && (
            <div className={styles.error}>
              {error}
            </div>
          )}

          <div className={styles.packGrid}>
            {loadingPacks && <p>Loading credit packs…</p>}
            {packs.map((pack) => {
              const packKey = pack.id;
              return (
                <div
                  key={packKey}
                  className={`${styles.packCard} ${pack.popular ? styles.popular : ''}`}
                  onClick={() => !isProcessing && handlePurchase(pack)}
                >
                  {pack.popular && <div className={styles.popularBadge}>Popular</div>}

                  <div className={styles.packName}>{pack.name}</div>

                  <div className={styles.packCredits}>
                    {pack.credits.toLocaleString()}
                    <span className={styles.creditsLabel}> credits</span>
                  </div>

                  <div className={styles.packPrice}>
                    ₦{(pack.priceKobo / 100).toLocaleString()}
                  </div>

                  {pack.description && (
                    <div className={styles.packDescription}>
                      {pack.description}
                    </div>
                  )}

                  {isProcessing && selectedPack === packKey ? (
                    <button type="button" className={styles.purchaseButton} disabled>
                      …
                    </button>
                  ) : (
                    <button type="button" className={styles.purchaseButton}>
                      Buy
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className={styles.footer}>
            <p className={styles.secureNote}>Secure payment via Paystack</p>
          </div>
        </div>
      </div>
    </div>
  );
}
