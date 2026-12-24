'use client';

import { trackSignupSuccess, trackClickButton, trackViewContent } from '@/lib/tiktok/pixel';

import { useState, useCallback, useEffect } from "react";
import React from "react";
import { getSupabase } from "@/lib/supabase";
import { getOAuthCallbackUrl } from "@/lib/site-url";
import { initializeFirebase } from "@/firebase";
import { doc, setDoc, Timestamp, collection, addDoc, getDoc } from "firebase/firestore";
import { sendOwnerWelcomeEmailSeries } from "@/services/email/owner-welcome-series";
import SuccessScreen from "./SuccessScreen";
import { PrimaryBtn } from "./onboarding-ui";
import { StepProgress, StepOne, StepTwo, StepThree, type FormState } from "./onboarding-steps";
import {
  CATEGORIES,
  CATEGORY_FEATURES,
  PRO_ONLY_FEATURES,
  STANDARD_OR_PRO_FEATURES,
} from "./onboarding-constants";
import { validateSolutionDetails } from "./solution-intake";
import { PublicLangProvider, PublicLanguagePicker, usePublicLang } from "@/lib/i18n/PublicLang";

const STEP_COPY: Record<number, { title: string; sub: string }> = {
  1: {
    title: "Let's get you set up",
    sub: "About 2 minutes. Google is fastest — or use email. No card needed for your trial.",
  },
  2: {
    title: "Build your workspace",
    sub: "Pick your business type. We'll pre-select useful tools — change them anytime.",
  },
  3: {
    title: "You're all set",
    sub: "Quick check, then open your dashboard and start recording sales.",
  },
};

export default function BusmoOnboarding() {
  return (
    <PublicLangProvider>
      <BusmoOnboardingInner />
    </PublicLangProvider>
  );
}

function BusmoOnboardingInner() {
  const { t } = usePublicLang();
  const [step, setStep] = useState<number>(1);
  const [done, setDone] = useState(false);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trialInfo, setTrialInfo] = useState<any>(null);
  const [isGoogleAuth, setIsGoogleAuth] = useState(false);
  const [referralCode, setReferralCode] = useState<string | null>(null);

  const [data, setData] = useState<FormState>({
    businessName: "", description: "", email: "", password: "",
    fullName: "", countryCode: "+234", phone: "", country: "nigeria",
    selectedCategory: "retail",
    selectedFeatures: ["Sales Recording", "Inventory Tracking", "Staff Management"],
    solutionDetails: {},
  });

  const handleChange = useCallback((key: keyof FormState, value: any) => {
    setData((prev) => ({ ...prev, [key]: value }));
  }, []);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const isTrial = searchParams.get("trial");
    const ref = searchParams.get("ref");
    if (ref) setReferralCode(ref);

    // Deep-links from the welcome page: ?category=restaurant preselects
    // the business type + its tools, ?lang=fr carries the detected
    // language into the dashboard, ?plan=standard remembers the plan.
    const deepCategory = searchParams.get("category");
    if (deepCategory && CATEGORIES.some((c) => c.id === deepCategory)) {
      setData((prev) => ({
        ...prev,
        selectedCategory: deepCategory,
        selectedFeatures: CATEGORY_FEATURES[deepCategory] || prev.selectedFeatures,
      }));
    }
    const deepLang = searchParams.get("lang");
    if (deepLang) {
      try {
        localStorage.setItem("busmo-lang", deepLang);
        document.cookie = `busmo-lang=${deepLang}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      } catch { /* storage unavailable */ }
    }
    const deepPlan = searchParams.get("plan");
    if (deepPlan) {
      try { localStorage.setItem("busmo-selected-plan", deepPlan); } catch { /* ignore */ }
    }

    const googleCallback = searchParams.get("google");
    const authCode = searchParams.get("code");
    if (googleCallback === "callback" || authCode) {
      (async () => {
        try {
          const supabase = getSupabase();
          if (authCode) {
            await supabase.auth.exchangeCodeForSession(authCode).catch(() => {});
          }
          let session = (await supabase.auth.getSession()).data.session;
          if (!session) {
            await new Promise((r) => setTimeout(r, 500));
            session = (await supabase.auth.getSession()).data.session;
          }
          if (session?.user) {
            const u = session.user;
            const name =
              u.user_metadata?.full_name ||
              u.user_metadata?.name ||
              "";
            setData((prev) => ({
              ...prev,
              email: u.email || prev.email,
              fullName: name || prev.fullName,
              businessName:
                prev.businessName ||
                `${name || "My"} Business`,
              selectedCategory: prev.selectedCategory || "retail",
              selectedFeatures: Array.isArray(prev.selectedFeatures)
                ? prev.selectedFeatures
                : CATEGORY_FEATURES["retail"],
              googleUserId: u.id,
            }));
            setIsGoogleAuth(true);
            setStep(2);
            const clean = `${window.location.pathname}?google=callback`;
            window.history.replaceState({}, "", clean);
          }
        } catch (e) {
          console.error("Google callback error", e);
        }
      })();
    }

    if (isTrial === "true") {
      const trialInfoStr = localStorage.getItem("busmo_trial_info");
      if (trialInfoStr) {
        try { setTrialInfo(JSON.parse(trialInfoStr)); } catch (_) {}
      }
    }
  }, []);

  const handleNext = async () => {
    if (!isStepValid(step, data, isGoogleAuth)) return;

    if (step === 2) {
      setIsAnalyzing(true);
      setError(null);
      try {
        let selectedFeatures = data.selectedFeatures;
        if (typeof selectedFeatures === "string") {
          selectedFeatures = JSON.parse(selectedFeatures as any);
        }
        const categoryLabel = CATEGORIES.find((c) => c.id === data.selectedCategory)?.label || "Retail Shop";
        const hasProFeatures = selectedFeatures?.some((f: string) => PRO_ONLY_FEATURES.includes(f));
        const hasStandardOrProFeatures = selectedFeatures?.some((f: string) => STANDARD_OR_PRO_FEATURES.includes(f));
        const hasManyFeatures = (selectedFeatures?.length ?? 0) >= 8;
        let recommendedPlan = "starter";
        let recommendedPlanReason = t("Busmo Start covers all your selected features perfectly.");
        if (hasProFeatures) {
          recommendedPlan = "pro";
          recommendedPlanReason = t("Your selected features require advanced capabilities available in Busmo Scale.");
        } else if (hasStandardOrProFeatures || hasManyFeatures) {
          recommendedPlan = "standard";
          recommendedPlanReason = t("Your selected features require advanced capabilities available in Busmo Control.");
        }
        const manualAnalysis = {
          businessType: categoryLabel,
          businessTypeConfidence: 1.0,
          solutionDetails: data.solutionDetails || {},
          operationalNeeds: selectedFeatures?.slice(0, 4) || ["Inventory Management", "Staff Management"],
          productTypes: ["Products"],
          recommendedCategories: [categoryLabel, "General"],
          recommendedFeatures: selectedFeatures || ["Sales Recording", "Inventory Tracking", "Staff Management"],
          recommendedPlan,
          recommendedPlanReason,
          teamSizeEstimate: "solo",
          complexityScore: (selectedFeatures?.length ?? 0) >= 8 ? 6 : 3,
        };
        setData((prev) => ({ ...prev, businessAnalysis: manualAnalysis }));
        setStep(3);
      } catch (e) {
        console.error(e);
        setData((prev) => ({
          ...prev,
          businessAnalysis: {
            businessType: "Retail Store",
            recommendedPlan: "starter",
            recommendedPlanReason: t("Busmo Start is recommended as a starting point."),
            recommendedFeatures: ["Sales Recording", "Inventory Tracking", "Staff Management"],
            recommendedCategories: ["General"],
          },
        }));
        setStep(3);
      } finally {
        setIsAnalyzing(false);
      }
      return;
    }

    if (step < 3) {
      setStep((s) => s + 1);
      return;
    }

    setIsLoading(true);
    setError(t("Hang tight — we're setting up your workspace..."));
    let userId: string | null = null;
    let userCreated = false;
    let businessCreated = false;
    const maxRetries = 3;

    for (let retryCount = 0; retryCount < maxRetries && (!userCreated || !businessCreated); retryCount++) {
      try {
        const supabase = getSupabase();
        const { firestore } = initializeFirebase();

        if (!userCreated && !userId) {
          if (data.googleUserId) {
            userId = data.googleUserId;
            userCreated = true;
          } else {
            const signupRes = await fetch("/api/auth/signup", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                email: data.email,
                password: data.password,
                fullName: data.fullName,
              }),
            });
            const signupJson = await signupRes.json().catch(() => ({}));
            if (!signupRes.ok) {
              const err = new Error(
                signupJson?.error || t("Failed to create account. Please try again.")
              ) as Error & { code?: string };
              err.code = signupJson?.code;
              throw err;
            }
            userId = signupJson.userId || null;
            if (!userId) {
              throw new Error(t("Failed to create account. Please try again."));
            }
            userCreated = true;
          }
        }

        if (userId && userCreated) {
          try {
            trackSignupSuccess({ userId, email: data.email });
          } catch (_) {}
          try {
            const userDocRef = doc(firestore, "users", userId);
            const userDoc = await getDoc(userDocRef);
            if (!userDoc.exists()) {
              const trialStart = trialInfo?.trialStart ? new Date(trialInfo.trialStart) : new Date();
              const trialEnd = trialInfo?.trialEnd
                ? new Date(trialInfo.trialEnd)
                : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
              const selectedPlan = trialInfo?.plan || "starter";
              await setDoc(userDocRef, {
                fullName: data.fullName,
                email: data.email,
                phone: `${data.countryCode}${data.phone}`,
                role: "Owner",
                businessId: userId,
                plan: selectedPlan,
                category: data.selectedCategory || "retail",
                categoryLabel: CATEGORIES.find((c) => c.id === data.selectedCategory)?.label || data.businessAnalysis?.businessType || "Retail Shop",
                country: data.country,
                createdAt: Timestamp.now(),
                avatarContent: "👤",
                avatarBg: "#6B3FE7",
                avatarColor: "#fff",
                displayName: data.fullName,
                trialStartDate: Timestamp.fromDate(trialStart),
                trialEndDate: Timestamp.fromDate(trialEnd),
                subscriptionStatus: "trial",
                moCreditsRemaining: selectedPlan === "pro" ? -1 : 2000,
                businessAnalysis: data.businessAnalysis,
                selectedCategory: data.selectedCategory || "retail",
                selectedFeatures: Array.isArray(data.selectedFeatures) ? data.selectedFeatures : [],
              });
            }
          } catch (e) {
            console.error("profile error", e);
          }
        }

        if (userId) {
          try {
            const businessRef = doc(firestore, "businesses", userId);
            const businessDoc = await getDoc(businessRef);
            if (!businessDoc.exists()) {
              await setDoc(businessRef, {
                ownerId: userId,
                businessName: data.businessName,
                category: data.selectedCategory || "retail",
                categoryLabel: CATEGORIES.find((c) => c.id === data.selectedCategory)?.label || data.businessAnalysis?.businessType || "Retail Shop",
                country: data.country,
                description: data.description || "",
                plan: "starter",
                staffIds: [userId],
                createdAt: Timestamp.now(),
                updatedAt: Timestamp.now(),
                active: true,
                recommendedCategories: data.businessAnalysis?.recommendedCategories || [],
                recommendedFeatures: data.businessAnalysis?.recommendedFeatures || [],
                operationalNeeds: data.businessAnalysis?.operationalNeeds || [],
                productTypes: data.businessAnalysis?.productTypes || [],
                selectedCategory: data.selectedCategory || "retail",
                selectedFeatures: Array.isArray(data.selectedFeatures) ? data.selectedFeatures : [],
              });
            }
            businessCreated = true;
          } catch (e) {
            console.error("business error", e);
            businessCreated = true;
          }
        }

        if (userId && data.businessAnalysis?.recommendedCategories?.length) {
          try {
            const categoriesRef = collection(firestore, "businesses", userId, "categories");
            for (const categoryName of data.businessAnalysis.recommendedCategories) {
              await addDoc(categoriesRef, {
                name: categoryName,
                active: true,
                createdAt: Timestamp.now(),
                updatedAt: Timestamp.now(),
              });
            }
          } catch (_) {}
        }

        if (userId) {
          try {
            const supabase = getSupabase();
            await supabase.auth.updateUser({
              data: {
                businessId: userId,
                onboardingComplete: true,
                onboarding_complete: true,
              },
            });
          } catch (e) {
            console.error("Failed to set businessId in Supabase metadata:", e);
          }
        }

        break;
      } catch (error: any) {
        console.error(`Onboarding attempt ${retryCount + 1} failed:`, error);
        if (error?.code === "email_exists" || String(error?.message || "").toLowerCase().includes("already exists")) {
          setError(error.message || t("An account with this email already exists. Please log in instead."));
          setIsLoading(false);
          return;
        }
        if (retryCount >= maxRetries - 1) {
          setError(error?.message || t("Setup failed. Please try again."));
          break;
        }
        await new Promise((r) => setTimeout(r, 1000 * (retryCount + 1)));
      }
    }

    setError(null);

    if (referralCode && userId) {
      try {
        await fetch("/api/referrals/track-signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            referredId: userId,
            referrerId: referralCode,
            signupData: { email: data.email, name: data.fullName },
          }),
        });
      } catch (_) {}
    }

    sendOwnerWelcomeEmailSeries({
      email: data.email,
      name: data.fullName,
      businessName: data.businessName,
    }).catch((e) => console.error("welcome email series failed", e));

    if (userId && data.email && !data.googleUserId && !isGoogleAuth) {
      try {
        const confRes = await fetch("/api/auth/send-confirmation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: data.email, userId, name: data.fullName }),
        });
        if (!confRes.ok) {
          const confData = await confRes.json().catch(() => ({}));
          console.error("Confirmation email failed:", confData);
        }
      } catch (e) {
        console.error("Failed to send confirmation email:", e);
      }
      try {
        await getSupabase().auth.signOut();
      } catch (_) {}
      setNeedsEmailConfirm(true);
    } else {
      setNeedsEmailConfirm(false);
    }

    setIsLoading(false);
    setDone(true);
  };

  const handleBack = () => {
    if (step > 1) setStep((s) => s - 1);
  };

  const handleEdit = (s: number = 2) => setStep(s);

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const redirectTo = getOAuthCallbackUrl("/welcome/signup?google=callback");
      if (typeof window !== "undefined" && /localhost|127\.0\.0\.1/i.test(redirectTo)) {
        throw new Error(
          t("Sign-up isn't available right now. Please try again shortly or contact support.")
        );
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          skipBrowserRedirect: false,
          queryParams: { prompt: "select_account", access_type: "online" },
          scopes: "openid email profile",
        },
      });
      if (error) throw error;
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : t("Google sign-up failed. Please try again.");
      setError(msg);
      setIsLoading(false);
    }
  };

  const valid = isStepValid(step, data, isGoogleAuth);

  if (done) {
    return (
      <OnboardingShell>
        <SuccessScreen
          name={data.fullName}
          bizName={data.businessName}
          email={data.email}
          needsEmailConfirm={needsEmailConfirm}
          onDashboard={() => {
            window.location.href = "/owner";
          }}
        />
      </OnboardingShell>
    );
  }

  return (
    <OnboardingShell>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: "#6B3FE7", fontFamily: "'Sora', sans-serif" }}>
          Busmo
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {trialInfo && (
            <span style={{
              fontSize: 10, fontWeight: 700, color: "#6B3FE7", background: "#F3EFFE",
              border: "1px solid #D4C6FA", borderRadius: 999, padding: "4px 9px",
              whiteSpace: "nowrap",
            }}>
              {t('14-day trial')}
            </span>
          )}
          <span style={{ fontSize: 11, color: "#8888A0", fontWeight: 600 }}>{t('{step} of 3', { step })}</span>
        </div>
      </div>

      <StepProgress current={step} />

      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: -2 }}>
        <h1 style={{ fontSize: 20, fontWeight: 800, color: "#0A0A0F", fontFamily: "'Sora', sans-serif", letterSpacing: "-0.025em", lineHeight: 1.25, margin: 0 }}>
          {t(STEP_COPY[step].title)}
        </h1>
        <p style={{ fontSize: 13, color: "#8888A0", lineHeight: 1.55, margin: 0 }}>{t(STEP_COPY[step].sub)}</p>
      </div>

      <div style={{ height: 1, background: "#E8E8F0" }} />

      {error && (
        <p style={{ fontSize: 13, color: error.includes("setting things") ? "#6B3FE7" : "#E8503A", margin: 0 }}>
          {error}
        </p>
      )}

      {step === 1 && <StepOne data={data} onChange={handleChange} onGoogleSignIn={handleGoogleSignIn} />}
      {step === 2 && <StepTwo data={data} onChange={handleChange} />}
      {step === 3 && <StepThree data={data} onChange={handleChange} onEdit={handleEdit} />}

      <div style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 3, justifyContent: step === 1 ? "flex-end" : "space-between" }}>
        {step > 1 && (
          <button
            type="button"
            onClick={handleBack}
            style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, fontWeight: 600, color: "#8888A0", background: "none", border: "none", cursor: "pointer", fontFamily: "'DM Sans', sans-serif", padding: 0 }}
          >
            {t('Back')}
          </button>
        )}
        <PrimaryBtn
          onClick={handleNext}
          disabled={!valid || isLoading || isAnalyzing}
          style={{ flex: step === 1 ? undefined : 1, width: step === 1 ? undefined : "100%", maxWidth: step === 1 ? undefined : 280 }}
        >
          {isAnalyzing
            ? t("Preparing…")
            : isLoading
              ? t("Setting up…")
              : step === 1
                ? t("Continue →")
                : step === 2
                  ? t("Review setup →")
                  : t("Enter Busmo →")}
        </PrimaryBtn>
      </div>

      {step === 1 && (
        <p style={{ textAlign: "center", fontSize: 12, color: "#8888A0", marginTop: -3 }}>
          {t('Already have an account?')}{" "}
          <a href="/login" style={{ color: "#6B3FE7", fontWeight: 600, textDecoration: "none" }}>
            {t('Log in')}
          </a>
        </p>
      )}
    </OnboardingShell>
  );
}

function OnboardingShell({ children }: { children: React.ReactNode }) {
  const { t } = usePublicLang();
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 12px",
        background: "radial-gradient(ellipse 80% 55% at 50% -10%, rgba(107,63,231,0.07) 0%, transparent 65%), #F4F4F8",
        fontFamily: "'DM Sans', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          position: "fixed",
          inset: 0,
          pointerEvents: "none",
          opacity: 0.6,
          backgroundImage: "radial-gradient(circle, rgba(107,63,231,0.12) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />
      <div
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 520,
          zIndex: 1,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div
          style={{
            background: "white",
            borderRadius: 24,
            padding: "24px 20px",
            border: "1px solid #E8E8F0",
            boxShadow: "0 4px 6px rgba(0,0,0,0.04), 0 20px 48px rgba(107,63,231,0.09)",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {children}
        </div>
        <p style={{ textAlign: "center", fontSize: 11, color: "#8888A0" }}>
          © {new Date().getFullYear()} Busmo · {t('Sales, stock & cash in one place')}
        </p>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 8 }}>
          <PublicLanguagePicker />
        </div>
      </div>
    </div>
  );
}

function isStepValid(step: number, data: FormState, isGoogleAuth: boolean): boolean {
  if (step === 1) {
    if (isGoogleAuth || data.googleUserId) {
      return !!data.businessName?.trim();
    }
    return (
      !!data.businessName?.trim() &&
      !!data.fullName?.trim() &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || "") &&
      (data.password?.length ?? 0) >= 6
    );
  }
  if (step === 2) {
    if (!data.selectedCategory || !Array.isArray(data.selectedFeatures) || data.selectedFeatures.length === 0) {
      return false;
    }
    return validateSolutionDetails(data.selectedCategory, data.solutionDetails) === null;
  }
  if (step === 3) {
    return !!data.businessAnalysis;
  }
  return false;
}
