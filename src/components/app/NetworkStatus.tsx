'use client';

/**
 * Network + offline-sales indicator.
 *
 * - While offline: one small pill (top-left) that stays until the connection
 *   is back, with how many sales are saved on this device.
 * - Online: short toasts only (saved offline / syncing / synced / will retry)
 *   that disappear on their own. Syncing and retries are owned by
 *   offlineManager, so this component never triggers a sync itself.
 */

import React, { useEffect, useRef, useState } from 'react';
import { offlineManager, type NetworkStatus as NetStatus, type SyncEvent } from '@/lib/offline/offline-manager';

type Tone = 'neutral' | 'success' | 'warn' | 'danger';
type Toast = { text: string; tone: Tone; spinning?: boolean };

const TONE_DOT: Record<Tone, string> = {
  neutral: '#9ca3af',
  success: '#22c55e',
  warn: '#f59e0b',
  danger: '#ef4444',
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function NetworkStatus() {
  const [isClient, setIsClient] = useState(false);
  const [status, setStatus] = useState<NetStatus>('online');
  const [pending, setPending] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstStatus = useRef(true);

  const show = (next: Toast, ms: number | null) => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = null;
    setToast(next);
    if (ms !== null) {
      hideTimer.current = setTimeout(() => setToast(null), ms);
    }
  };

  useEffect(() => {
    setIsClient(true);
    offlineManager.init();

    const unsubStatus = offlineManager.subscribe((s) => {
      setStatus(s);
      // Don't announce the initial state on page load
      if (firstStatus.current) {
        firstStatus.current = false;
        return;
      }
      if (s === 'online' && !offlineManager.isSyncing()) {
        show({ text: 'Back online', tone: 'success' }, 2500);
      }
    });

    const unsubPending = offlineManager.subscribePendingCount(setPending);

    const unsubSync = offlineManager.subscribeSync((e: SyncEvent) => {
      if (e.type === 'queued') {
        show(
          {
            text: navigator.onLine ? 'Weak connection · sale saved on device' : 'Sale saved on device',
            tone: 'warn',
          },
          3000
        );
      } else if (e.type === 'start') {
        // Safety timeout in case a request hangs
        show({ text: `Syncing ${plural(e.pending, 'sale')}…`, tone: 'neutral', spinning: true }, 30000);
      } else if (e.type === 'done') {
        if (e.failed === 0) {
          show({ text: `${plural(e.synced, 'sale')} synced`, tone: 'success' }, 2500);
        } else if (e.synced > 0) {
          show({ text: `${e.synced} synced · ${e.failed} will retry`, tone: 'warn' }, 3500);
        } else {
          show({ text: `Couldn't sync ${plural(e.failed, 'sale')} · retrying soon`, tone: 'danger' }, 3500);
        }
      }
    });

    return () => {
      unsubStatus();
      unsubPending();
      unsubSync();
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  if (!isClient) return null;

  const offline = status === 'offline';
  const view: Toast | null = offline
    ? {
        text: pending > 0 ? `Offline · ${plural(pending, 'sale')} saved on device` : 'Offline · sales save on this device',
        tone: 'warn',
      }
    : toast;

  if (!view) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={() => {
        if (!offline) setToast(null);
      }}
      style={{
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top, 0px) + 10px)',
        left: 12,
        maxWidth: 'calc(100vw - 24px)',
        zIndex: 10000,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '7px 12px 7px 10px',
        borderRadius: 999,
        background: 'rgba(18, 22, 20, 0.88)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.18)',
        color: 'rgba(255, 255, 255, 0.92)',
        fontSize: 12.5,
        fontWeight: 500,
        lineHeight: 1.2,
        letterSpacing: 0.1,
        whiteSpace: 'nowrap',
        cursor: offline ? 'default' : 'pointer',
        animation: 'busmoStatusIn 180ms ease-out',
        pointerEvents: 'auto',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 8,
          height: 8,
          flexShrink: 0,
          borderRadius: 999,
          background: view.spinning ? 'transparent' : TONE_DOT[view.tone],
          border: view.spinning ? '2px solid rgba(255,255,255,0.85)' : 'none',
          borderTopColor: view.spinning ? 'transparent' : undefined,
          boxSizing: 'border-box',
          animation: view.spinning ? 'busmoStatusSpin 0.8s linear infinite' : undefined,
          ...(view.spinning ? { width: 11, height: 11 } : null),
        }}
      />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{view.text}</span>
    </div>
  );
}

export const NetworkStatusStyles = () => (
  <style>{`
    @keyframes busmoStatusIn {
      from { opacity: 0; transform: translateY(-6px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes busmoStatusSpin {
      to { transform: rotate(360deg); }
    }
    @keyframes busmoSlideInRight {
      from { opacity: 0; transform: translateX(100px); }
      to { opacity: 1; transform: translateX(0); }
    }
  `}</style>
);
