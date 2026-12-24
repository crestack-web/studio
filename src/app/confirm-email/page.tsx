'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { PublicLangProvider, PublicLanguagePicker, usePublicLang } from '@/lib/i18n/PublicLang';

function ConfirmEmailInner() {
  const { t } = usePublicLang();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Confirming your email…');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Missing confirmation token. Please use the link from your email.');
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(
          `/api/auth/confirm-email?token=${encodeURIComponent(token)}`,
          { method: 'GET' }
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setStatus('error');
          setMessage(data.error || 'Confirmation failed. The link may be invalid or expired.');
          return;
        }
        setStatus('success');
        setMessage('Your email is confirmed. You can log in to Busmo.');
      } catch {
        if (cancelled) return;
        setStatus('error');
        setMessage('Something went wrong. Please try again or request a new link.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background:
          '#F7F7F5',
        fontFamily: "'DM Sans', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 420,
          width: '100%',
          background: '#fff',
          borderRadius: 20,
          padding: 32,
          boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
          border: '1px solid #E7E5E0',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 40, marginBottom: 12 }}>
          {status === 'loading' ? '⏳' : status === 'success' ? '✅' : '❌'}
        </div>
        <h1
          style={{
            fontSize: 22,
            fontWeight: 800,
            color: '#191919',
            margin: '0 0 12px',
            fontFamily: "'Sora', sans-serif",
          }}
        >
          {status === 'loading'
            ? t('Confirming email')
            : status === 'success'
              ? t('Email confirmed')
              : t('Confirmation failed')}
        </h1>
        <p style={{ fontSize: 15, color: '#5F5E5A', lineHeight: 1.55, margin: '0 0 24px' }}>
          {t(message)}
        </p>

        {status === 'success' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Link
              href="/login"
              style={{
                display: 'block',
                padding: '14px 20px',
                borderRadius: 999,
                minHeight: 52,
                boxSizing: 'border-box',
                background: '#6B3FE7',
                color: '#fff',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              {t('Owner login')}
            </Link>
            <Link
              href="/login/staff"
              style={{
                display: 'block',
                padding: '14px 20px',
                borderRadius: 999,
                minHeight: 52,
                boxSizing: 'border-box',
                background: '#191919',
                color: '#fff',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              {t('Staff login')}
            </Link>
          </div>
        )}

        {status === 'error' && (
          <Link
            href="/login"
            style={{ color: '#6B3FE7', fontWeight: 600, fontSize: 14 }}
          >
            {t('Back to login')}
          </Link>
        )}
      </div>
    </div>
  );
}

export default function ConfirmEmailPage() {
  return (
    <PublicLangProvider>
    <Suspense
      fallback={
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#555',
          }}
        >
          Loading…
        </div>
      }
    >
      <ConfirmEmailInner />
    </Suspense>
    </PublicLangProvider>
  );
}
