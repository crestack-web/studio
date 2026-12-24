'use client';

import { trackPurchase, trackPaymentFailed } from '@/lib/tiktok/pixel';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BusmoLogoLoadingSpinner } from '@/components/BusmoLogoLoadingSpinner';
import { PublicLangProvider, PublicLanguagePicker, usePublicLang } from '@/lib/i18n/PublicLang';

function SubscriptionSuccessContent() {
  const { t } = usePublicLang();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isVerifying, setIsVerifying] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const verifyPayment = async () => {
      const reference = searchParams.get('reference');

      if (!reference) {
        setError(t('No payment reference found'));
        setIsVerifying(false);
        return;
      }

      try {
        // Call the verification endpoint
        const response = await fetch('/api/payments/verify-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference }),
        });

        const data = await response.json();

        if (!response.ok || !(data?.success || data?.ok || data?.status === 'success')) {
          try {
            trackPaymentFailed({ reference: String(reference || '') });
          } catch (_) {}
          throw new Error(data?.error || t('Payment verification failed'));
        }

        try {
          trackPurchase({
            reference: String(reference),
            value: Number(data.amount || data.paymentAmount || 0),
            planId: data.planId || data.plan,
            planName: data.planName,
            currency: data.currency || 'NGN',
          });
        } catch (_) {}

        // Payment verified successfully - redirect to owner dashboard
        setTimeout(() => {
          router.push('/owner/dashboard');
        }, 2000);

      } catch (err) {
        console.error('Payment verification error:', err);
        setError(err instanceof Error ? err.message : t('Payment verification failed'));
      } finally {
        setIsVerifying(false);
      }
    };

    verifyPayment();
  }, [searchParams, router]);

  if (isVerifying) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#F4F4F8] to-[#E8E8F0] px-4">
        <div className="text-center">
          <BusmoLogoLoadingSpinner size={120} />
          <h2 className="text-xl font-semibold text-[#0A0A0F] mb-2 mt-4">{t('Verifying Payment')}</h2>
          <p className="text-[#555568]">{t('Please wait while we confirm your subscription...')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#F4F4F8] to-[#E8E8F0] px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8 text-center">
          <div className="mb-6">
            <svg width="80" height="80" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="40" cy="40" r="38" fill="#FEE2E2"/>
              <circle cx="40" cy="40" r="36" fill="none" stroke="#DC2626" strokeWidth="2"/>
              <path d="M25 25L55 55M55 25L25 55" stroke="#DC2626" strokeWidth="4" strokeLinecap="round"/>
            </svg>
          </div>
          <h2 className="text-2xl font-bold font-headline text-[#0A0A0F] mb-3">
            {t('Payment Verification Failed')}
          </h2>
          <p className="text-[#555568] mb-6">
            {error}
          </p>
          <div className="flex flex-col gap-3">
            <button
              onClick={() => router.push('/subscribe')}
              className="w-full bg-[#6B3FE7] text-white font-semibold rounded-xl h-12 flex items-center justify-center text-base transition hover:bg-[#4B27B0]"
            >
              {t('Try Again')}
            </button>
            <button
              onClick={() => router.push('/owner/dashboard')}
              className="w-full bg-gray-100 text-[#555568] font-semibold rounded-xl h-12 flex items-center justify-center text-base transition hover:bg-gray-200"
            >
              {t('Return to Dashboard')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#F4F4F8] to-[#E8E8F0] px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8 text-center">
        <div className="mb-6">
          <svg width="80" height="80" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="40" cy="40" r="38" fill="#D1FAE5"/>
            <circle cx="40" cy="40" r="36" fill="none" stroke="#059669" strokeWidth="2"/>
            <path d="M25 40L35 50L55 30" stroke="#059669" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <h2 className="text-2xl font-bold font-headline text-[#0A0A0F] mb-3">
          {t('Congratulations!')} 🎉
        </h2>
        <p className="text-[#555568] mb-6">
          {t('Your subscription has been activated successfully. You now have full access to all Busmo features.')}
        </p>
        <button
          onClick={() => router.push('/owner/dashboard')}
          className="w-full bg-[#6B3FE7] text-white font-semibold rounded-xl h-12 flex items-center justify-center text-base transition hover:bg-[#4B27B0]"
        >
          {t('Go to Dashboard')}
        </button>
      </div>
    </div>
  );
}

export default function SubscriptionSuccessPage() {
  return (
    <PublicLangProvider>
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#F4F4F8] to-[#E8E8F0] px-4">
        <div className="text-center">
          <BusmoLogoLoadingSpinner size={120} />
          <h2 className="text-xl font-semibold text-[#0A0A0F] mb-2 mt-4">Loading...</h2>
        </div>
      </div>
    }>
      <SubscriptionSuccessContent />
    </Suspense>
    </PublicLangProvider>
  );
}
