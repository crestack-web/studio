"use client";

import React, { useState } from "react";
import Link from "next/link";
import { PublicLangProvider, PublicLanguagePicker, usePublicLang } from "@/lib/i18n/PublicLang";

export default function ForgotPasswordPage() {
  return (
    <PublicLangProvider>
      <ForgotPasswordInner />
    </PublicLangProvider>
  );
}

function ForgotPasswordInner() {
  const { t } = usePublicLang();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/request-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || t("Failed to send reset email"));
      }

      // Always show success to avoid email enumeration
      setSuccess(true);
    } catch (err: any) {
      console.error("Password reset error:", err);
      setError(err.message || t("Failed to send reset email"));
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <main className="min-h-screen">
        <div style={{ maxWidth: 400, margin: "60px auto", padding: 32, background: "#fff", borderRadius: 16, boxShadow: "0 2px 16px #e8e8f0", textAlign: "center" }}>
          <div style={{
            width: 64,
            height: 64,
            margin: "0 auto 20px",
            borderRadius: "50%",
            background: "#D1FAE5",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 32,
          }}>
            ✉️
          </div>
          
          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, color: "#0A1F14" }}>
            {t('Check Your Email')}
          </h2>
          
          <p style={{ fontSize: 15, color: "#3D6652", marginBottom: 24, lineHeight: 1.6 }}>
            {t("We've sent a password reset link to")} <strong>{email}</strong>
          </p>
          
          <div style={{
            padding: 16,
            background: "#F0F9FF",
            border: "1px solid #BAE6FD",
            borderRadius: 10,
            marginBottom: 24,
            textAlign: "left",
          }}>
            <p style={{ fontSize: 13, color: "#0369A1", margin: 0 }}>
              <strong>{t("Didn't receive the email?")}</strong>
              <br />
              • {t('Check your spam folder')}<br />
              • {t('Make sure you entered the correct email')}<br />
              • {t('Contact support if you need help')}
            </p>
          </div>
          
          <Link
            href="/login"
            style={{
              display: "inline-block",
              background: "#14A05A",
              color: "#fff",
              textDecoration: "none",
              borderRadius: 10,
              padding: "12px 32px",
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            {t('Back to Login')}
          </Link>
          <div style={{ marginTop: 20 }}>
            <PublicLanguagePicker />
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <div style={{ maxWidth: 400, margin: "60px auto", padding: 32, background: "#fff", borderRadius: 16, boxShadow: "0 2px 16px #e8e8f0" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: "#0A1F14", marginBottom: 8 }}>
            {t('Forgot Password?')}
          </h2>
          <p style={{ fontSize: 14, color: "#82A993", margin: 0 }}>
            {t("No worries! We'll send you reset instructions.")}
          </p>
        </div>

        <form onSubmit={handleResetPassword} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div>
            <label htmlFor="email" style={{ display: "block", fontWeight: 600, color: "#0A1F14", marginBottom: 8 }}>
              {t('Email Address')}
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder={t('Enter your email')}
              style={{
                width: "100%",
                borderRadius: 10,
                padding: "12px 14px",
                border: "1.5px solid #E8E8F0",
                fontSize: 15,
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>

          {error && (
            <div style={{
              padding: "10px 12px",
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              borderRadius: 8,
              color: "#DC2626",
              fontSize: 13,
            }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !email}
            style={{
              width: "100%",
              background: "#14A05A",
              color: "#fff",
              border: "none",
              borderRadius: 10,
              padding: "12px 0",
              fontWeight: 700,
              fontSize: 15,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? t("Sending...") : t("Send Reset Link")}
          </button>
        </form>

        <div style={{ marginTop: 24, textAlign: "center" }}>
          <Link
            href="/login"
            style={{
              color: "#14A05A",
              textDecoration: "none",
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            ← {t('Back to Login')}
          </Link>
          <div style={{ marginTop: 16 }}>
            <PublicLanguagePicker />
          </div>
        </div>
      </div>
    </main>
  );
}
