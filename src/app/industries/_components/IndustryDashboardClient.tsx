'use client';

import { PublicLangProvider, usePublicLang } from '@/lib/i18n/PublicLang';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase';
import type { IndustryConfig } from '@/lib/industries/types';
import styles from './IndustryShell.module.css';
import { SolutionsDashboard } from '../_design/SolutionsDashboard';

const HOSPITALITY_PATH_ALIASES: Record<string, string> = {
  settings: 'hotel-settings',
};

function sectionFromPathname(pathname: string, config: IndustryConfig, sectionProp?: string) {
  if (sectionProp && sectionProp !== 'overview') return sectionProp;
  const base = config.dashboardPath.replace(/\/$/, '');
  // Canonical URLs are /solutions/<suite>/dashboard/<section> (rewritten to
  // /industries/...), but direct /industries/<suite>/dashboard/<section>
  // links/bookmarks must resolve to the same section, not fall back to overview.
  const altBase = `/industries/${config.id}/dashboard`;
  const path = pathname || '';
  const rest = (path.startsWith(base) ? path.slice(base.length) : path.startsWith(altBase) ? path.slice(altBase.length) : '')
    .replace(/^\//, '')
    .split('/')[0] || '';
  if (!rest || rest === 'overview') return undefined;
  if (config.id === 'hospitality' && HOSPITALITY_PATH_ALIASES[rest]) {
    return HOSPITALITY_PATH_ALIASES[rest];
  }
  return rest;
}

function IndustryDashboardClientInner({
  config,
  section: sectionProp,
}: {
  config: IndustryConfig;
  section?: string;
}) {
  const { t: tx } = usePublicLang();
  const pathname = usePathname() || '';
  const router = useRouter();
  const [displayName, setDisplayName] = useState(config.productName);
  const [userEmail, setUserEmail] = useState('');
  const [authChecked, setAuthChecked] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  const section = useMemo(
    () => sectionFromPathname(pathname, config, sectionProp),
    [pathname, config, sectionProp],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await getSupabase().auth.getSession();
        const sess = data.session;
        if (!sess?.access_token) {
          if (!cancelled) {
            setGateError('Sign in required');
            setAuthChecked(true);
            router.replace(config.loginPath);
          }
          return;
        }
        setUserEmail(sess.user.email || '');
        const name =
          (sess.user.user_metadata as any)?.full_name ||
          (sess.user.user_metadata as any)?.name ||
          sess.user.email?.split('@')[0] ||
          config.productName;
        if (!cancelled) setDisplayName(String(name));

        const res = await fetch('/api/industries/session', {
          headers: { Authorization: `Bearer ${sess.access_token}` },
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) {
            setGateError(json.error || 'Could not load your workspace');
            setAuthChecked(true);
          }
          return;
        }
        const s = json.session || {};
        if (!cancelled) {
          if (s.businessName || s.business_name) {
            setDisplayName(String(s.businessName || s.business_name));
          }
          setAuthChecked(true);
        }
      } catch (e: any) {
        if (!cancelled) {
          setGateError(e?.message || 'Session error');
          setAuthChecked(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [config.id, config.productName, config.loginPath, router]);

  const designSection = section || 'overview';

  if (!authChecked) {
    return (
      <div className={styles.boot}>
        <div className={styles.bootCard}>
          <div className={styles.bootPulse} />
          <p>{tx('Opening')}{' '}{tx(config.productName)}…</p>
        </div>
      </div>
    );
  }

  if (gateError) {
    return (
      <div className={styles.boot}>
        <div className={styles.bootCard}>
          <p className={styles.bootError}>{gateError}</p>
          <Link href={config.loginPath} className={styles.btnPrimary}>
            {tx('Sign in again')}{' '}</Link>
        </div>
      </div>
    );
  }

  return (
    <SolutionsDashboard
      suiteId={config.id}
      section={designSection}
      basePath={`/solutions/${config.id}/dashboard`}
      user={{ name: displayName, email: userEmail }}
      signOut={() => {
        void (async () => {
          try {
            await getSupabase().auth.signOut();
          } catch {
            /* still leave the dashboard even if the network call fails */
          }
          if (typeof window !== 'undefined') window.location.href = config.loginPath;
        })();
      }}
    />
  );
}

export function IndustryDashboardClient(props: React.ComponentProps<typeof IndustryDashboardClientInner>) {
  return (
    <PublicLangProvider>
      <IndustryDashboardClientInner {...props} />
    </PublicLangProvider>
  );
}
