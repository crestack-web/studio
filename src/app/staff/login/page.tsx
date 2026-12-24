'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { PublicLangProvider, usePublicLang } from '@/lib/i18n/PublicLang';
import { CounterLoading } from '../home/components/SmartCounter';

// Redirect old /staff/login URL to new /login/staff
export default function StaffLoginRedirect() {
  return (
    <PublicLangProvider>
      <StaffLoginRedirectInner />
    </PublicLangProvider>
  );
}

function StaffLoginRedirectInner() {
  const router = useRouter();
  const { t } = usePublicLang();

  useEffect(() => {
    router.replace('/login/staff');
  }, [router]);

  return (
    <div className="sc-auth-shell">
      <div className="sc-auth-card">
        <CounterLoading label={t('Redirecting to staff login…')} />
      </div>
    </div>
  );
}
