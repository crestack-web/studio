"use client";

import React, { useState } from "react";
import Link from "next/link";

export default function ForgotPasswordPage() {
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
        throw new Error(data.error || "Failed to send reset email");
      }

      // Always show success to avoid email enumeration
      setSuccess(true);
    } catch (err: any) {
      console.error("Password reset error:", err);
      setError(err.message || "Failed to send reset email");
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <main className="min-h-screen bg-[#F7F7F5] px-4">
        <div style={{ maxWidth: 440, margin: "48px auto", padding: "36px 28px", background: "#fff", borderRadius: 24, boxShadow: "0 1px 2px rgba(25,25,25,0.04), 0 20px 48px -24px rgba(25,25,25,0.18)", border: "1px solid #E7E5E0", textAlign: "center" }}>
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
          
          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, color: "#191919" }}>
            Check Your Email
          </h2>
          
          <p style={{ fontSize: 15, color: "#5F5E5A", marginBottom: 24, lineHeight: 1.6 }}>
            We've sent a password reset link to <strong>{email}</strong>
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
              <strong>Didn't receive the email?</strong>
              <br />
              • Check your spam folder<br />
              • Make sure you entered the correct email<br />
              • Contact support if you need help
            </p>
          </div>
          
          <Link
            href="/login"
            style={{
              display: "inline-block",
              background: "#6B3FE7",
              color: "#fff",
              textDecoration: "none",
              borderRadius: 10,
              padding: "12px 32px",
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            Back to Login
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F7F7F5] px-4">
      <div style={{ maxWidth: 440, margin: "48px auto", padding: "36px 28px", background: "#fff", borderRadius: 24, boxShadow: "0 1px 2px rgba(25,25,25,0.04), 0 20px 48px -24px rgba(25,25,25,0.18)", border: "1px solid #E7E5E0" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: "#191919", marginBottom: 8 }}>
            Forgot Password?
          </h2>
          <p style={{ fontSize: 14, color: "#6E6D66", margin: 0 }}>
            No worries! We'll send you reset instructions.
          </p>
        </div>

        <form onSubmit={handleResetPassword} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div>
            <label htmlFor="email" style={{ display: "block", fontWeight: 600, color: "#191919", marginBottom: 8 }}>
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter your email"
              style={{
                width: "100%",
                borderRadius: 14,
                padding: "14px 16px",
                border: "1.5px solid #E7E5E0",
                fontSize: 16,
                fontWeight: 500,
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
              background: "#6B3FE7",
              color: "#fff",
              border: "none",
              borderRadius: 999,
              padding: "14px 0",
              minHeight: 52,
              fontWeight: 700,
              fontSize: 15,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? "Sending..." : "Send Reset Link"}
          </button>
        </form>

        <div style={{ marginTop: 24, textAlign: "center" }}>
          <Link
            href="/login"
            style={{
              color: "#6B3FE7",
              textDecoration: "none",
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            ← Back to Login
          </Link>
        </div>
      </div>
    </main>
  );
}
