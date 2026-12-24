"use client";

import { useState, useEffect } from "react";
import { getSupabase, isSupabaseConfigured, getSupabaseConfigErrorMessage } from "@/lib/supabase";
import { STAFF_BRAND_LOGO_URL, STAFF_BRAND_NAME } from "@/lib/staffBrand";
import { initializeFirebase } from "@/firebase";
import { doc, getDoc } from "firebase/firestore";
import { ensureFirebaseAuth } from "@/lib/ensure-firebase-auth";
import { PublicLangProvider, PublicLanguagePicker, usePublicLang } from "@/lib/i18n/PublicLang";

// ── Staff Logo ────────────────────────────────
function StaffLogo({ size = 32 }: { size?: number }) {
  return (
    <img
      src={STAFF_BRAND_LOGO_URL}
      alt={STAFF_BRAND_NAME}
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        borderRadius: 12,
        objectFit: 'cover',
        display: 'block',
      }}
    />
  );
}

// ── Field ──────────────────────────────────────
function Field({
  label, id, type = "text", value, onChange, placeholder, autoComplete,
}: {
  label: string; id: string; type?: string; value: string;
  onChange: (v: string) => void; placeholder?: string; autoComplete?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label
        htmlFor={id}
        style={{ fontSize: 13, fontWeight: 600, color: "#16A34A", letterSpacing: "0.025em" }}
      >
        {label}
      </label>
      <div
        style={{
          display: "flex", alignItems: "center", borderRadius: 12, overflow: "hidden",
          background: "white", transition: "all 0.2s",
          border: `1.5px solid ${focused ? "#16A34A" : "#E8E8F0"}`,
          boxShadow: focused ? "0 0 0 3px rgba(22,163,74,0.12)" : "none",
        }}
      >
        <input
          id={id} type={type} value={value} autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          style={{
            flex: 1, background: "transparent", border: "none", outline: "none",
            padding: "13px 16px", fontSize: 15, color: "#0A0A0F",
            fontFamily: "'DM Sans', sans-serif",
          }}
        />
      </div>
    </div>
  );
}

// ── Primary Button ─────────────────────────────
function StaffBtn({ children, onClick, disabled = false }: {
  children: React.ReactNode; onClick?: () => void; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        padding: "13px 26px", borderRadius: 13,
        background: disabled ? "#A7F3D0" : "#16A34A",
        border: "none", cursor: disabled ? "not-allowed" : "pointer",
        color: "white", fontFamily: "'Sora', sans-serif",
        fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em",
        transition: "all 0.2s",
      }}
      onMouseEnter={(e) => {
        if (!disabled) {
          e.currentTarget.style.background = "#15803D";
          e.currentTarget.style.transform = "translateY(-1px)";
          e.currentTarget.style.boxShadow = "0 6px 20px rgba(22,163,74,0.18)";
        }
      }}
      onMouseLeave={(e) => {
        if (!disabled) {
          e.currentTarget.style.background = "#16A34A";
          e.currentTarget.style.transform = "none";
          e.currentTarget.style.boxShadow = "none";
        }
      }}
    >
      {children}
    </button>
  );
}

// ── Shell ──────────────────────────────────────
function StaffLoginShell({ children }: { children: React.ReactNode }) {
  const { t } = usePublicLang();
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "32px 16px",
        background: "radial-gradient(ellipse 80% 55% at 50% -10%, rgba(22,163,74,0.07) 0%, transparent 65%), #F4F4F8",
        fontFamily: "'DM Sans', system-ui, sans-serif",
      }}
    >
      {/* Dot grid */}
      <div style={{
        position: "fixed", inset: 0, pointerEvents: "none", opacity: 0.6,
        backgroundImage: "radial-gradient(circle, rgba(22,163,74,0.12) 1px, transparent 1px)",
        backgroundSize: "28px 28px",
      }} />

      <div style={{ position: "relative", width: "100%", maxWidth: 460, zIndex: 1,
        display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{
          background: "white", borderRadius: 28, padding: "28px 26px",
          border: "1px solid #E8E8F0",
          boxShadow: "0 4px 6px rgba(0,0,0,0.04), 0 20px 48px rgba(22,163,74,0.09)",
          display: "flex", flexDirection: "column", gap: 20,
        }}>
          {children}
        </div>
        <p style={{ textAlign: "center", fontSize: 11, color: "#8888A0" }}>
          © {new Date().getFullYear()} Busmo Staff · {t('Empowering your team')}
        </p>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════
// ROOT
// ══════════════════════════════════════════════
export default function StaffLogin() {
  return (
    <PublicLangProvider>
      <StaffLoginInner />
    </PublicLangProvider>
  );
}

function StaffLoginInner() {
  const { t } = usePublicLang();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let link = document.querySelector("link[rel='icon']") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.type = 'image/png';
    link.href = STAFF_BRAND_LOGO_URL;
    document.title = `${STAFF_BRAND_NAME} Staff Login`;
  }, []);

  const valid = email.trim().length > 5 && email.includes('@') && password.length >= 6;

  const handleLogin = async () => {
    setLoading(true);
    setError("");
    try {
      if (!isSupabaseConfigured()) {
        setError(getSupabaseConfigErrorMessage() || t("Authentication is not configured. Please contact support."));
        return;
      }
      console.log('🔐 [Staff Login] Attempting login with:', email);
      const supabase = getSupabase();
      await supabase.auth.signOut().catch(() => {});
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) throw authError;

      const user = data.user;
      if (!user) throw new Error('No user returned');
      console.log('✅ [Staff Login] Supabase auth successful:', user.id);

      // Resolve role from metadata + Firestore (older invites may lack metadata.role)
      let role = String(user.user_metadata?.role || '').trim();
      let mustChange =
        user.user_metadata?.must_change_password === true ||
        user.user_metadata?.must_change_password === 'true';
      let hasStaffProfile = Boolean(user.user_metadata?.staffId || user.user_metadata?.businessId);

      try {
        const { firestore } = initializeFirebase();
        if (firestore) {
          const userSnap = await getDoc(doc(firestore, 'users', user.id));
          if (userSnap.exists()) {
            const ud = userSnap.data() || {};
            if (!role && ud.role) role = String(ud.role);
            if (ud.mustChangePassword === true) mustChange = true;
            if (ud.staffId || ud.businessId) hasStaffProfile = true;
            // Staff doc often stores role even if users.role was wrong
            if (ud.businessId) {
              try {
                const staffSnap = await getDoc(
                  doc(firestore, 'businesses', ud.businessId, 'staff', user.id)
                );
                if (staffSnap.exists()) {
                  hasStaffProfile = true;
                  const sr = staffSnap.data()?.role;
                  if (sr) role = String(sr);
                  if (staffSnap.data()?.mustChangePassword === true) mustChange = true;
                }
              } catch { /* ignore */ }
            }
          }
        }
      } catch (fsErr) {
        console.warn('[Staff Login] Firestore role lookup failed', fsErr);
      }

      const roleLc = role.toLowerCase();
      const isOwnerRole = roleLc === 'owner' || roleLc === 'admin';
      const knownStaffRoles = [
        'staff',
        'cashier',
        'manager',
        'store manager',
        'seller',
        'sales attendant',
        'attendant',
        'clerk',
        'supervisor',
        'assistant',
      ];
      const isStaffRole =
        !role ||
        knownStaffRoles.includes(roleLc) ||
        hasStaffProfile ||
        (!isOwnerRole && roleLc.length > 0);

      if (isOwnerRole && !hasStaffProfile) {
        setError(t("This account is an owner account. Please use the owner login."));
        await supabase.auth.signOut();
        return;
      }

      // Link Firebase Auth so Firestore security rules accept client reads
      const linked = await ensureFirebaseAuth();
      if (!linked) {
        console.warn('[Staff Login] Firebase Auth link failed — continuing with Supabase only');
      }

      if (mustChange) {
        console.log('✅ [Staff Login] Must change password');
        window.location.assign('/staff/set-password');
        return;
      }

      console.log('✅ [Staff Login] Redirecting to staff home, role=', role || 'Staff');
      window.location.assign('/staff/home');
    } catch (error: any) {
      console.error('❌ [Staff Login] Login error:', error);
      const msg = (error?.message || '').toLowerCase();
      if (
        error?.code === 'auth/invalid-credential' ||
        error?.code === 'auth/user-not-found' ||
        error?.code === 'auth/wrong-password' ||
        error?.code === 'invalid_credentials' ||
        msg.includes('invalid login') ||
        msg.includes('invalid credentials') ||
        msg.includes('invalid email or password')
      ) {
        setError(t("Invalid email or password. Please try again."));
      } else if (
        error?.code === 'auth/too-many-requests' ||
        msg.includes('rate limit') ||
        msg.includes('too many')
      ) {
        setError(t("Too many failed attempts. Please try again later."));
      } else if (msg.includes('not configured') || msg.includes('missing next_public_supabase')) {
        setError(error.message || t("Authentication is not configured. Please contact support."));
      } else {
        setError(t("Login failed. Please try again."));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <StaffLoginShell>
      {/* Top bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
        <StaffLogo size={30} />
        <span style={{
          fontSize: 17, fontWeight: 800, color: "#16A34A",
          fontFamily: "'Sora', sans-serif", letterSpacing: "-0.03em"
        }}>
         
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: -4 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: "#0A0A0F",
          fontFamily: "'Sora', sans-serif", letterSpacing: "-0.025em", lineHeight: 1.22, marginBottom: 4 }}>
          {t('Staff Login')}
        </h1>
        <p style={{ fontSize: 14, color: "#16A34A", lineHeight: 1.55 }}>
          {t('Enter your email and password to access your workspace.')}
        </p>
      </div>

      <div style={{ height: 1, background: "#E8E8F0" }} />

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Field
          label={t('Email')}
          id="email"
          value={email}
          onChange={setEmail}
          placeholder="you@company.com"
          autoComplete="username"
        />
        <Field
          label={t('Password')}
          id="password"
          type="password"
          value={password}
          onChange={setPassword}
          placeholder="••••••••"
          autoComplete="current-password"
        />

        {error && (
          <div style={{
            padding: "12px 14px", borderRadius: 10,
            background: "#FEF2F2", border: "1px solid #FECACA",
            color: "#B91C1C", fontSize: 13, lineHeight: 1.45,
          }}>
            {error}
          </div>
        )}

        <StaffBtn onClick={handleLogin} disabled={!valid || loading}>
          {loading ? t("Signing in…") : t("Sign in")}
        </StaffBtn>

        <p style={{ textAlign: "center", fontSize: 13, color: "#6B7280", margin: 0 }}>
          {t('Forgot password?')}{" "}
          <a href="/staff/forgot" style={{ color: "#16A34A", fontWeight: 600 }}>{t('Reset it')}</a>
        </p>
        <p style={{ textAlign: "center", fontSize: 13, color: "#6B7280", margin: 0 }}>
          {t('Business owner?')}{" "}
          <a href="/login" style={{ color: "#16A34A", fontWeight: 600 }}>{t('Owner login')}</a>
        </p>
      </div>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <PublicLanguagePicker />
      </div>
    </StaffLoginShell>
  );
}
