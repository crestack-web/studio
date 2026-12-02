'use client';

/**
 * "Get the app" card for Busmo Crew.
 *  - iPhone / iPad: shows the Share -> Add to Home Screen steps (Safari has no install button).
 *  - Android / desktop Chrome & Edge: one-tap Install via the browser's prompt.
 *  - Hidden when already installed, inside the native iOS shell, or dismissed (14 days).
 */
import { useEffect, useState } from 'react';
import styles from './Crew.module.css';
import { isRunningAsInstalledApp, subscribeInstallAvailability, promptPwaInstall, captureInstallPrompt } from '@/lib/pwa-install';

const DISMISS_KEY = 'crew_install_dismissed_at';
const DISMISS_MS = 14 * 24 * 60 * 60 * 1000;

function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator as any).maxTouchPoints > 1);
}

function inNativeShell() {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).Capacitor?.isNativePlatform?.()) || /BusmoCrewApp/.test(navigator.userAgent || '');
}

export default function InstallCrew({ avatar }: { avatar: string }) {
  const [mode, setMode] = useState<'hidden' | 'ios' | 'prompt'>('hidden');
  const [steps, setSteps] = useState(false);

  useEffect(() => {
    if (isRunningAsInstalledApp() || inNativeShell()) return;
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (at && Date.now() - at < DISMISS_MS) return;
    } catch {
      /* ignore */
    }
    if (isIOS()) {
      setMode('ios');
      return;
    }
    captureInstallPrompt();
    return subscribeInstallAvailability((can) => setMode(can ? 'prompt' : 'hidden'));
  }, []);

  if (mode === 'hidden') return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setMode('hidden');
    setSteps(false);
  };

  return (
    <>
      <div className={styles.appCard}>
        <img src={avatar} alt="" />
        <div className={styles.appCardText}>
          <strong>Get the Busmo Crew app</strong>
          <span>{mode === 'ios' ? 'Add it to your home screen. It opens full screen, like any app.' : 'Install it for one-tap access and a full-screen app.'}</span>
        </div>
        <button
          type="button"
          className={`${styles.btnSm} ${styles.btnPrimary}`}
          onClick={async () => {
            if (mode === 'ios') setSteps(true);
            else {
              const r = await promptPwaInstall();
              if (r !== 'dismissed') setMode('hidden');
            }
          }}
        >
          {mode === 'ios' ? 'Add' : 'Install'}
        </button>
        <button type="button" className={styles.appCardX} onClick={dismiss} aria-label="Not now">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {steps && (
        <div className={styles.appSheetWrap} role="dialog" aria-modal="true" aria-label="Add Busmo Crew to your home screen" onClick={() => setSteps(false)}>
          <div className={styles.appSheet} onClick={(e) => e.stopPropagation()}>
            <img className={styles.appSheetIcon} src="/crew/app/apple-touch-icon.png" alt="" />
            <h2>Add Busmo Crew to your home screen</h2>
            <ol className={styles.appSteps}>
              <li>
                <span className={styles.appStepNum}>1</span>
                <span>
                  Tap the <strong>Share</strong> button
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Share icon" className={styles.appInline}>
                    <path d="M12 3v12M8 7l4-4 4 4" />
                    <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
                  </svg>
                  in Safari&apos;s toolbar.
                </span>
              </li>
              <li>
                <span className={styles.appStepNum}>2</span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li>
                <span className={styles.appStepNum}>3</span>
                <span>
                  Tap <strong>Add</strong>. Busmo Crew appears on your home screen.
                </span>
              </li>
            </ol>
            <p className={styles.appNote}>Using Chrome on iPhone? Tap Share in the address bar, then Add to Home Screen.</p>
            <button type="button" className={`${styles.btnSm} ${styles.btnPrimary} ${styles.appDone}`} onClick={() => setSteps(false)}>
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
