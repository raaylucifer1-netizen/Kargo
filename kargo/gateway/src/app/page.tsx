"use client";

import { ArrowRight, Boxes, HelpCircle, KeyRound, Lock, LogIn, Mail, ShieldCheck, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import HoldPasswordInput from "@/components/HoldPasswordInput";
import SpotlightTour, { type TourStep } from "@/components/SpotlightTour";
import ThemeToggle from "@/components/ThemeToggle";
import TurnstileWidget, { TURNSTILE_ENABLED } from "@/components/TurnstileWidget";
import { createClient } from "@/lib/supabase/client";

const GATEWAY_TOUR: TourStep[] = [
  {
    selector: '[data-tour="gw-login"]',
    title: "Unified KARGO Sign-In",
    description: "Enter your assigned email and password once — KARGO automatically routes Owners, Managers, Supervisors, and Gate staff to their dedicated portal.",
  },
  {
    selector: '[data-tour="gw-submit"]',
    title: "Bot-Protected & 2FA Secured",
    description: "Complete the Cloudflare check and click Sign In. Owners and Managers verify with 2FA Authenticator before entering.",
  },
  {
    selector: '[data-tour="gw-signup"]',
    title: "New Business Ecosystem",
    description: "First time here? Create your own Warehouse Ecosystem with 3 free trial uses — no card required upfront.",
  },
];

const ROLE_TARGETS: Record<string, { origin: string; next: string }> = {
  owner: {
    origin: process.env.NEXT_PUBLIC_OWNER_URL || "https://kargoowner.vercel.app",
    next: "/owner",
  },
  manager: {
    origin: process.env.NEXT_PUBLIC_MANAGER_URL || "https://kargomanager.vercel.app",
    next: "/manager",
  },
  supervisor: {
    origin: process.env.NEXT_PUBLIC_SUPERVISOR_URL || "https://kargosupervisor.vercel.app",
    next: "/supervisor",
  },
  gate: {
    origin: process.env.NEXT_PUBLIC_GATE_URL || "https://kargogate.vercel.app",
    next: "/gate",
  },
  cashier: {
    origin: process.env.NEXT_PUBLIC_POS_URL || "https://kargobilling.vercel.app",
    next: "/cashier",
  },
};

export default function KargoGatewayPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [mfaStep, setMfaStep] = useState<"none" | "verify" | "enroll">("none");
  const [mfaFactorId, setMfaFactorId] = useState("");
  const [mfaQr, setMfaQr] = useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRole, setMfaRole] = useState("owner");
  const [mfaUid, setMfaUid] = useState("");
  const [resuming, setResuming] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const params = new URLSearchParams(window.location.search);
      if (params.get("logout") === "1") {
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        window.history.replaceState({}, "", "/");
        if (!cancelled) setResuming(false);
        return;
      }

      const { data } = await supabase.auth.getSession();
      let sess = data.session;
      if (!sess) {
        if (!cancelled) setResuming(false);
        return;
      }

      // Refresh token proactively if expired or close to expiry
      const expiresAt = (sess.expires_at ?? 0) * 1000;
      if (expiresAt < Date.now() + 60_000) {
        const { data: refData } = await supabase.auth.refreshSession();
        if (refData.session) sess = refData.session;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", sess.user.id)
        .maybeSingle();
      const role = String(profile?.role || "owner").toLowerCase();

      // If Owner/Manager already has an aal2 session, or Gate/Supervisor is signed in, resume directly
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel().catch(() => ({ data: null }));
      if ((role === "owner" || role === "manager") && aalData?.currentLevel !== "aal2") {
        if (!cancelled) setResuming(false);
        return;
      }

      await launchPortal(role, sess.access_token, sess.refresh_token, sess.user.id);
    })().catch(() => {
      if (!cancelled) setResuming(false);
    });
    return () => { cancelled = true; };
  }, []);

  async function launchPortal(role: string, accessToken: string, refreshToken: string, uid: string) {
    const target = ROLE_TARGETS[role] || ROLE_TARGETS.owner;
    try {
      const res = await fetch("/api/auth/handoff-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access_token: accessToken, refresh_token: refreshToken }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.code) {
          window.location.replace(
            `${target.origin}/auth/handoff?code=${encodeURIComponent(data.code)}&next=${encodeURIComponent(target.next)}`,
          );
          return;
        }
      }
    } catch {
      // Fall back to hash handoff if handoff store is not yet migrated
    }
    const hash = new URLSearchParams({
      access_token: accessToken,
      refresh_token: refreshToken,
      expected_uid: uid,
      next: target.next,
    }).toString();
    window.location.replace(`${target.origin}/auth/handoff#${hash}`);
  }

  async function handleMfaVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(mfaCode.trim())) {
      setFieldErrors({ mfaCode: "Enter the 6-digit authenticator code" });
      return;
    }
    setFieldErrors({});
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const { error: mfaErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaFactorId,
        code: mfaCode.trim(),
      });
      if (mfaErr) {
        setError(mfaErr.message || "Invalid authenticator code");
        setBusy(false);
        return;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const sess = sessionData.session;
      if (!sess) {
        setError("Session expired. Please sign in again.");
        setMfaStep("none");
        setBusy(false);
        return;
      }
      await launchPortal(mfaRole, sess.access_token, sess.refresh_token, mfaUid || sess.user.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "2FA verification failed");
      setBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!email.trim()) {
      nextErrors.email = "Email is required";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Enter a valid email address";
    }
    if (!password) {
      nextErrors.password = "Password is required";
    }
    if (TURNSTILE_ENABLED && !turnstileToken) {
      nextErrors.turnstile = "Please complete the security check";
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setBusy(true);
    setError("");

    try {
      if (TURNSTILE_ENABLED) {
        const tsRes = await fetch("/api/auth/verify-turnstile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: turnstileToken }),
        });
        if (!tsRes.ok) {
          const tsBody = await tsRes.json().catch(() => ({}));
          setTurnstileReset((n) => n + 1);
          setError(tsBody.detail || "Security verification failed. Please try again.");
          setBusy(false);
          return;
        }
      }
      const supabase = createClient();
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      const cleanEmail = email.trim().toLowerCase();
      let { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      // Handle mobile keyboard trailing-space mismatch with backend Strict(str_strip_whitespace=True)
      if ((authErr || !authData.session) && password !== password.trim()) {
        const retry = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: password.trim(),
        });
        authData = retry.data;
        authErr = retry.error;
      }

      if (authErr || !authData.session) {
        setTurnstileReset((n) => n + 1);
        setError(authErr?.message || "Invalid email or password");
        setBusy(false);
        return;
      }

      const { access_token, refresh_token } = authData.session;

      // Fast direct role lookup from Supabase profiles
      let role = "owner";
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", authData.user.id)
        .single();

      if (profile?.role) {
        role = String(profile.role).toLowerCase();
      } else {
        const meRes = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${access_token}` },
        });
        if (meRes.ok) {
          const me = await meRes.json();
          if (me?.role) role = String(me.role).toLowerCase();
        }
      }

      if (role === "owner" || role === "manager") {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const verified = factors?.totp?.find((f) => f.status === "verified");
        setMfaRole(role);
        setMfaUid(authData.user.id);
        setMfaCode("");
        if (verified) {
          setMfaFactorId(verified.id);
          setMfaQr(null);
          setMfaSecret(null);
          setMfaStep("verify");
          setBusy(false);
          return;
        }
        for (const f of factors?.totp ?? []) {
          if (f.status !== "verified") {
            await supabase.auth.mfa.unenroll({ factorId: f.id }).catch(() => {});
          }
        }
        const { data: enrolled, error: enrollErr } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: `KARGO ${role.toUpperCase()} (${Date.now()})`,
        });
        if (enrollErr || !enrolled) {
          setError(enrollErr?.message || "Could not initialize mandatory 2FA setup");
          setBusy(false);
          return;
        }
        setMfaFactorId(enrolled.id);
        setMfaQr(enrolled.totp.qr_code);
        setMfaSecret(enrolled.totp.secret);
        setMfaStep("enroll");
        setBusy(false);
        return;
      }

      await launchPortal(role, access_token, refresh_token, authData.user.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
      setBusy(false);
    }
  }

  if (resuming) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="rounded-xl border px-5 py-4 text-xs font-mono tracking-wider text-emerald-500" style={{ backgroundColor: "var(--kg-panel)", borderColor: "var(--kg-border)" }}>
          Resuming your KARGO session...
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-3 sm:p-4">
      <ThemeToggle />
      <div className="w-full max-w-4xl grid gap-3 sm:gap-6 md:grid-cols-5 items-stretch">
        <section
          className="md:col-span-2 rounded-xl sm:rounded-2xl border p-4 sm:p-6 flex flex-col justify-between space-y-3 sm:space-y-6"
          style={{ backgroundColor: "var(--kg-panel)", borderColor: "var(--kg-border)" }}
        >
          <div className="flex items-center justify-between md:block md:space-y-4">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-[10px] sm:text-xs font-mono tracking-wider">
              <ShieldCheck size={13} />
              KARGO ECOSYSTEM
            </div>
            <div>
              <h1 className="font-mono text-xl sm:text-3xl font-bold tracking-widest">KARGO</h1>
              <p className="hidden md:block mt-1.5 text-sm leading-relaxed" style={{ color: "var(--kg-muted)" }}>
                Single gateway for your Warehouse network. Sign in once and go straight to your dedicated portal.
              </p>
            </div>
          </div>

          <div className="hidden md:block space-y-3 pt-4 border-t text-xs" style={{ borderColor: "var(--kg-border)", color: "var(--kg-muted)" }}>
            <div className="flex items-start gap-2.5">
              <Boxes size={15} className="text-emerald-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium" style={{ color: "var(--kg-ink)" }}>Warehouse Network</p>
                <p>Owner, Manager, Supervisor &amp; Gate terminals</p>
              </div>
            </div>
          </div>
        </section>

        <section
          className="md:col-span-3 rounded-xl sm:rounded-2xl border p-4 sm:p-8 flex flex-col justify-center"
          style={{ backgroundColor: "var(--kg-panel)", borderColor: "var(--kg-border)" }}
        >
          <div className="mb-4 sm:mb-6">
            <h2 className="text-lg sm:text-xl font-semibold">Sign in to KARGO</h2>
            <p className="text-[11px] sm:text-xs mt-0.5 sm:mt-1" style={{ color: "var(--kg-muted)" }}>
              Enter your email and password to open your portal.
            </p>
          </div>

          {mfaStep !== "none" ? (
            <form onSubmit={handleMfaVerify} noValidate className="space-y-4">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-1">
                <p className="font-semibold text-emerald-500">
                  {mfaStep === "enroll" ? "Mandatory 2FA Setup (Owner / Manager)" : "Two-Factor Authentication"}
                </p>
                <p style={{ color: "var(--kg-muted)" }}>
                  {mfaStep === "enroll"
                    ? "Scan this QR code in Google Authenticator or Authy, then enter the 6-digit code to continue."
                    : "Enter the 6-digit code from your Authenticator app to launch your portal."}
                </p>
              </div>

              {mfaStep === "enroll" && mfaQr && (
                <div className="rounded-lg border p-3 text-center space-y-2" style={{ backgroundColor: "var(--kg-field)", borderColor: "var(--kg-border)" }}>
                  <img src={mfaQr} alt="2FA QR Code" className="mx-auto h-36 w-36 rounded bg-white p-1.5" />
                  {mfaSecret && (
                    <p className="font-mono break-all text-[10px]" style={{ color: "var(--kg-muted)" }}>
                      Secret: {mfaSecret}
                    </p>
                  )}
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--kg-muted)" }}>
                  6-Digit Authenticator Code
                </span>
                <div className="relative">
                  <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-500" />
                  <input
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => {
                      setMfaCode(e.target.value);
                      if (fieldErrors.mfaCode) setFieldErrors((p) => ({ ...p, mfaCode: "" }));
                    }}
                    placeholder="000000"
                    className="w-full rounded-lg border pl-10 pr-3.5 py-2.5 font-mono text-sm tracking-widest focus:border-emerald-500 focus:outline-none"
                    style={{
                      backgroundColor: "var(--kg-field)",
                      borderColor: fieldErrors.mfaCode ? "#ef4444" : "var(--kg-border)",
                      color: "var(--kg-ink)",
                    }}
                  />
                </div>
                {fieldErrors.mfaCode && <p className="text-[11px] text-red-500">{fieldErrors.mfaCode}</p>}
              </label>

              {error && (
                <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition"
              >
                <ShieldCheck size={17} />
                {busy ? "Verifying..." : "Verify & Launch Portal"}
              </button>

              <button
                type="button"
                onClick={async () => {
                  await createClient().auth.signOut({ scope: "local" }).catch(() => {});
                  setMfaStep("none");
                  setError("");
                }}
                className="w-full text-center text-xs underline"
                style={{ color: "var(--kg-muted)" }}
              >
                Back to Sign in
              </button>
            </form>
          ) : (
          <form data-tour="gw-login" onSubmit={handleLogin} noValidate className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--kg-muted)" }}>
                Email Address
              </span>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: fieldErrors.email ? "#ef4444" : "var(--kg-muted)" }} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: "" }));
                  }}
                  className="w-full rounded-lg border pl-10 pr-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  style={{
                    backgroundColor: "var(--kg-field)",
                    borderColor: fieldErrors.email ? "#ef4444" : "var(--kg-border)",
                    color: "var(--kg-ink)",
                  }}
                />
              </div>
              {fieldErrors.email && <p className="text-[11px] text-red-500">{fieldErrors.email}</p>}
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--kg-muted)" }}>
                Password
              </span>
              <HoldPasswordInput
                value={password}
                hasError={!!fieldErrors.password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: "" }));
                }}
                leftIcon={
                  <Lock
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2"
                    style={{ color: fieldErrors.password ? "#ef4444" : "var(--kg-muted)" }}
                  />
                }
              />
              {fieldErrors.password && <p className="text-[11px] text-red-500">{fieldErrors.password}</p>}
            </label>

            <div className="space-y-1">
              <TurnstileWidget
                resetKey={turnstileReset}
                onToken={(t) => {
                  setTurnstileToken(t);
                  if (t && fieldErrors.turnstile) setFieldErrors((prev) => ({ ...prev, turnstile: "" }));
                }}
              />
              {fieldErrors.turnstile && <p className="text-[11px] text-red-500">{fieldErrors.turnstile}</p>}
            </div>

            {error && (
              <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
                {error}
              </div>
            )}

            <button
              type="submit"
              data-tour="gw-submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition"
            >
              <LogIn size={17} />
              {busy ? "Signing in..." : "Sign in & Launch Portal"}
              {!busy && <ArrowRight size={16} />}
            </button>

            <button
              type="button"
              onClick={async () => {
                setError("");
                const supabase = createClient();
                const { error: oauthErr } = await supabase.auth.signInWithOAuth({
                  provider: "google",
                  options: { redirectTo: `${window.location.origin}/auth/callback` },
                });
                if (oauthErr) setError(oauthErr.message);
              }}
              className="w-full min-h-[44px] rounded-lg border font-medium text-sm flex items-center justify-center gap-2 hover:border-emerald-500/60 transition"
              style={{ backgroundColor: "var(--kg-field)", borderColor: "var(--kg-border)", color: "var(--kg-ink)" }}
            >
              <Mail size={16} className="text-emerald-500" />
              Continue with Google
            </button>
          </form>
          )}

          <div className="mt-6 pt-5 border-t flex flex-col sm:flex-row items-center justify-between gap-3" style={{ borderColor: "var(--kg-border)" }}>
            <span className="text-xs" style={{ color: "var(--kg-muted)" }}>New business owner?</span>
            <Link
              href="/signup"
              data-tour="gw-signup"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium hover:border-emerald-500/60 hover:text-emerald-500 transition"
              style={{ borderColor: "var(--kg-border)" }}
            >
              <UserPlus size={14} />
              Create New Ecosystem Account
            </Link>
          </div>
          <div className="mt-4 flex items-center justify-center gap-4 text-[11px]" style={{ color: "var(--kg-muted)" }}>
            <Link href="/privacy" className="hover:text-emerald-500 hover:underline">Privacy Policy</Link>
            <span>&middot;</span>
            <Link href="/terms" className="hover:text-emerald-500 hover:underline">Terms of Service</Link>
            <span>&middot;</span>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("kargo:replay-tour"))}
              className="inline-flex items-center gap-1 hover:text-emerald-500 hover:underline"
            >
              <HelpCircle size={12} /> Setup Tour
            </button>
          </div>
        </section>
      </div>
      <SpotlightTour storageKey="kargo.tour.v1.gateway" steps={GATEWAY_TOUR} />
    </main>
  );
}
