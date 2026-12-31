"use client";

import { ArrowRight, Boxes, HelpCircle, KeyRound, Lock, LogIn, Mail, ShieldCheck, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import HoldPasswordInput from "@/components/HoldPasswordInput";
import KargoLogo from "@/components/KargoLogo";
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
  super_admin: {
    origin: process.env.NEXT_PUBLIC_ADMIN_URL || "https://kargoadmin.vercel.app",
    next: "/super-admin",
  },
};

export default function KargoGatewayPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [forgotStep, setForgotStep] = useState<"none" | "email" | "otp" | "password">("none");
  const [forgotOtp, setForgotOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [notice, setNotice] = useState("");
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

  async function handleForgotSendOtp(e: React.FormEvent) {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (!email.trim()) nextErr.email = "Email is required";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErr.email = "Enter a valid email address";
    if (TURNSTILE_ENABLED && !turnstileToken) nextErr.turnstile = "Please complete the security check";
    if (Object.keys(nextErr).length > 0) { setFieldErrors(nextErr); return; }

    setFieldErrors({});
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), turnstile_token: turnstileToken || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTurnstileReset((n) => n + 1);
        throw new Error(body.detail || "Could not send verification code");
      }
      setForgotOtp("");
      setForgotStep("otp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send verification code");
    }
    setBusy(false);
  }

  async function handleForgotVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(forgotOtp.trim())) {
      setFieldErrors({ forgotOtp: "Enter the 6-digit verification code" });
      return;
    }
    setFieldErrors({});
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), otp: forgotOtp.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || "Invalid verification code");
      setNewPassword("");
      setConfirmNewPassword("");
      setForgotStep("password");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    }
    setBusy(false);
  }

  async function handleForgotResetPassword(e: React.FormEvent) {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (!newPassword) nextErr.newPassword = "New password is required";
    else if (newPassword.length < 6) nextErr.newPassword = "Password must be at least 6 characters";
    if (confirmNewPassword !== newPassword) nextErr.confirmNewPassword = "Passwords do not match";
    if (Object.keys(nextErr).length > 0) { setFieldErrors(nextErr); return; }

    setFieldErrors({});
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/forgot-password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: forgotOtp.trim(),
          new_password: newPassword,
          confirm_password: confirmNewPassword,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || "Could not reset password");
      setNotice(body.message || "Password reset successfully! Sign in with your new password.");
      setForgotStep("none");
      setPassword("");
      setTurnstileReset((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password");
    }
    setBusy(false);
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

      // Check if this email+password matches the separate Super-Admin Vault password
      try {
        const admRes = await fetch("/api/admin/gateway-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        if (admRes.ok) {
          const adm = await admRes.json();
          if (adm?.matched && adm.access_token && adm.refresh_token) {
            await launchPortal("super_admin", adm.access_token, adm.refresh_token, adm.uid);
            return;
          }
        }
      } catch {
        // Fall through to standard portal sign-in
      }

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
        const rawMsg = authErr?.message || "Invalid email or password";
        setError(
          rawMsg.toLowerCase().includes("invalid login credentials")
            ? "Invalid email or password. Signed up with Google? Use 'Continue with Google' or 'Forgot Password?' to set a KARGO password."
            : rawMsg,
        );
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
            <div className="flex items-center gap-2.5">
              <KargoLogo size={36} />
              <div>
                <h1 className="font-mono text-xl sm:text-2xl font-bold tracking-widest">KARGO</h1>
                <p className="text-[10px] font-mono uppercase tracking-wider text-emerald-500">Warehouse Operations</p>
              </div>
            </div>
            <p className="hidden md:block text-sm leading-relaxed" style={{ color: "var(--kg-muted)" }}>
              Single gateway for your Warehouse network. Sign in once and go straight to your dedicated portal.
            </p>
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
            <h2 className="text-lg sm:text-xl font-semibold">
              {forgotStep === "none" ? "Sign in to KARGO" : "Reset Your Password"}
            </h2>
            <p className="text-[11px] sm:text-xs mt-0.5 sm:mt-1" style={{ color: "var(--kg-muted)" }}>
              {forgotStep === "none"
                ? "Enter your email and password to open your portal."
                : "Verify your email with a 6-digit code to set a new password."}
            </p>
          </div>

          {notice && forgotStep === "none" && (
            <div className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-500">
              {notice}
            </div>
          )}

          {forgotStep === "email" ? (
            <form onSubmit={handleForgotSendOtp} noValidate className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--kg-muted)" }}>
                  Registered Email Address
                </span>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: fieldErrors.email ? "#ef4444" : "var(--kg-muted)" }} />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: "" }));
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

              <div className="space-y-1">
                <TurnstileWidget
                  resetKey={turnstileReset}
                  onToken={(t) => {
                    setTurnstileToken(t);
                    if (t && fieldErrors.turnstile) setFieldErrors((p) => ({ ...p, turnstile: "" }));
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
                disabled={busy}
                className="w-full min-h-[46px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition"
              >
                <Mail size={16} />
                {busy ? "Sending code..." : "Send Verification Code"}
              </button>

              <button
                type="button"
                onClick={() => { setForgotStep("none"); setError(""); setFieldErrors({}); }}
                className="w-full text-center text-xs underline"
                style={{ color: "var(--kg-muted)" }}
              >
                Back to Sign in
              </button>
            </form>
          ) : forgotStep === "otp" ? (
            <form onSubmit={handleForgotVerifyOtp} noValidate className="space-y-4">
              <p className="text-xs" style={{ color: "var(--kg-muted)" }}>
                Enter the 6-digit code sent to <span className="font-semibold text-emerald-500">{email}</span>:
              </p>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--kg-muted)" }}>
                  6-Digit Verification Code
                </span>
                <div className="relative">
                  <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-500" />
                  <input
                    maxLength={6}
                    value={forgotOtp}
                    onChange={(e) => {
                      setForgotOtp(e.target.value);
                      if (fieldErrors.forgotOtp) setFieldErrors((p) => ({ ...p, forgotOtp: "" }));
                    }}
                    placeholder="000000"
                    className="w-full rounded-lg border pl-10 pr-3.5 py-2.5 font-mono text-sm tracking-widest focus:border-emerald-500 focus:outline-none"
                    style={{
                      backgroundColor: "var(--kg-field)",
                      borderColor: fieldErrors.forgotOtp ? "#ef4444" : "var(--kg-border)",
                      color: "var(--kg-ink)",
                    }}
                  />
                </div>
                {fieldErrors.forgotOtp && <p className="text-[11px] text-red-500">{fieldErrors.forgotOtp}</p>}
              </label>

              {error && (
                <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition"
              >
                <ShieldCheck size={16} />
                {busy ? "Verifying..." : "Verify Code"}
              </button>

              <button
                type="button"
                onClick={() => { setForgotStep("email"); setError(""); setFieldErrors({}); }}
                className="w-full text-center text-xs underline"
                style={{ color: "var(--kg-muted)" }}
              >
                Resend or change email
              </button>
            </form>
          ) : forgotStep === "password" ? (
            <form onSubmit={handleForgotResetPassword} noValidate className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--kg-muted)" }}>
                  New Password
                </span>
                <HoldPasswordInput
                  value={newPassword}
                  hasError={!!fieldErrors.newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (fieldErrors.newPassword) setFieldErrors((p) => ({ ...p, newPassword: "" }));
                  }}
                  leftIcon={
                    <Lock
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2"
                      style={{ color: fieldErrors.newPassword ? "#ef4444" : "var(--kg-muted)" }}
                    />
                  }
                />
                {fieldErrors.newPassword && <p className="text-[11px] text-red-500">{fieldErrors.newPassword}</p>}
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--kg-muted)" }}>
                  Confirm New Password
                </span>
                <HoldPasswordInput
                  value={confirmNewPassword}
                  hasError={!!fieldErrors.confirmNewPassword}
                  onChange={(e) => {
                    setConfirmNewPassword(e.target.value);
                    if (fieldErrors.confirmNewPassword) setFieldErrors((p) => ({ ...p, confirmNewPassword: "" }));
                  }}
                  leftIcon={
                    <Lock
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2"
                      style={{ color: fieldErrors.confirmNewPassword ? "#ef4444" : "var(--kg-muted)" }}
                    />
                  }
                />
                {fieldErrors.confirmNewPassword && <p className="text-[11px] text-red-500">{fieldErrors.confirmNewPassword}</p>}
              </label>

              {error && (
                <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition"
              >
                <ShieldCheck size={16} />
                {busy ? "Updating password..." : "Confirm & Reset Password"}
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
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--kg-muted)" }}>
                  Password
                </span>
                <button
                  type="button"
                  onClick={() => { setForgotStep("email"); setError(""); setNotice(""); setFieldErrors({}); }}
                  className="text-[11px] text-emerald-500 hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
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
