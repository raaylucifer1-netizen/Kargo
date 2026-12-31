"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, LogIn, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import HoldPasswordInput from "@/components/ui/HoldPasswordInput";
import KargoLogo from "@/components/ui/KargoLogo";
import { api } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { ROLE_HOME, type Role } from "@/types/wms";

export default function LoginPage() {
  const router = useRouter();
  const [forgotStep, setForgotStep] = useState<"none" | "email" | "otp" | "password">("none");
  const [resetEmail, setResetEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (window.location.hostname.startsWith("kargoadmin")) {
      window.location.replace("/super-admin");
      return;
    }
    if (window.location.search.includes("no-profile")) setError("This account has no role assigned. Contact the owner.");
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") || "").trim().toLowerCase();
    const password = String(form.get("password") || "");
    const supabase = createClient();

    // Check if email + password matches separate Admin Vault password
    try {
      const base = process.env.NEXT_PUBLIC_API_URL ?? "";
      const admRes = await fetch(`${base}/api/admin/gateway-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (admRes.ok) {
        const adm = await admRes.json();
        if (adm?.matched && adm.access_token && adm.refresh_token) {
          await supabase.auth.setSession({ access_token: adm.access_token, refresh_token: adm.refresh_token });
          router.replace("/super-admin");
          return;
        }
      }
    } catch {
      // Fall through to standard login
    }

    let { data, error: authErr } = await supabase.auth.signInWithPassword({ email, password });
    if ((authErr || !data.session) && password !== password.trim()) {
      const retry = await supabase.auth.signInWithPassword({ email, password: password.trim() });
      data = retry.data;
      authErr = retry.error;
    }
    if (authErr || !data.user) {
      const msg = authErr?.message || "Invalid email or password";
      setError(
        msg.toLowerCase().includes("invalid login credentials")
          ? "Invalid email or password. Signed up with Google? Use Forgot Password? to set a KARGO password."
          : msg,
      );
      setBusy(false);
      return;
    }
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
    if (!profile) {
      await supabase.auth.signOut();
      setError("This account has no role assigned. Contact the owner.");
      setBusy(false);
      return;
    }
    router.replace(ROLE_HOME[profile.role as Role]);
  }

  async function sendResetOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/api/auth/send-otp", { email: resetEmail.trim().toLowerCase() });
      setOtp("");
      setForgotStep("otp");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function verifyResetOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/api/auth/verify-otp", { email: resetEmail.trim().toLowerCase(), otp: otp.trim() });
      setNewPassword("");
      setConfirmPassword("");
      setForgotStep("password");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function confirmResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) { setError("Password must be at least 6 characters"); return; }
    if (newPassword !== confirmPassword) { setError("Passwords do not match"); return; }
    setBusy(true);
    setError("");
    try {
      const res = await api.post<{ message: string }>("/api/auth/forgot-password/reset", {
        email: resetEmail.trim().toLowerCase(),
        otp: otp.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setNotice(res.message);
      setForgotStep("none");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="panel w-full max-w-sm space-y-5 p-5 sm:p-6">
        <div className="flex flex-col items-center text-center space-y-1.5">
          <KargoLogo size={44} />
          <h1 className="font-mono text-xl font-bold tracking-widest">KARGO</h1>
          <p className="text-[11px] uppercase tracking-wider text-muted">
            {forgotStep === "none" ? "Warehouse Operations · Mobile Suite" : "Reset Password"}
          </p>
        </div>

        {notice && forgotStep === "none" && (
          <p className="rounded border border-ok/40 bg-ok/10 px-3 py-2 text-xs text-ok">{notice}</p>
        )}

        {forgotStep === "email" ? (
          <form onSubmit={sendResetOtp} className="space-y-4">
            <label className="block">
              <span className="label">Registered Email</span>
              <input className="input" type="email" required value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} />
            </label>
            {error && <p role="alert" className="text-xs text-crit">{error}</p>}
            <button className="btn min-h-[44px] w-full border-ok text-ok" disabled={busy}>
              <Mail size={16} /> {busy ? "Sending..." : "Send Verification Code"}
            </button>
            <button type="button" onClick={() => { setForgotStep("none"); setError(""); }} className="w-full text-center text-xs text-muted underline">
              Back to Sign in
            </button>
          </form>
        ) : forgotStep === "otp" ? (
          <form onSubmit={verifyResetOtp} className="space-y-4">
            <p className="text-xs text-muted">Enter the 6-digit code sent to <span className="text-ok">{resetEmail}</span></p>
            <label className="block">
              <span className="label">6-Digit Code</span>
              <input className="input num tracking-widest" required minLength={6} maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} />
            </label>
            {error && <p role="alert" className="text-xs text-crit">{error}</p>}
            <button className="btn min-h-[44px] w-full border-ok text-ok" disabled={busy}>
              <KeyRound size={16} /> {busy ? "Verifying..." : "Verify Code"}
            </button>
          </form>
        ) : forgotStep === "password" ? (
          <form onSubmit={confirmResetPassword} className="space-y-4">
            <label className="block">
              <span className="label">New Password</span>
              <HoldPasswordInput required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Confirm New Password</span>
              <HoldPasswordInput required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </label>
            {error && <p role="alert" className="text-xs text-crit">{error}</p>}
            <button className="btn min-h-[44px] w-full border-ok text-ok" disabled={busy}>
              <ShieldCheck size={16} /> {busy ? "Updating..." : "Confirm & Reset Password"}
            </button>
          </form>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <label className="block"><span className="label">Email</span><input className="input" name="email" type="email" required autoComplete="username" /></label>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="label mb-0">Password</span>
                <button type="button" onClick={() => { setForgotStep("email"); setError(""); setNotice(""); }} className="text-[11px] text-ok hover:underline">
                  Forgot Password?
                </button>
              </div>
              <HoldPasswordInput name="password" required autoComplete="current-password" />
            </div>
            {error && <p role="alert" className="text-sm text-crit">{error}</p>}
            <button className="w-full min-h-[46px] rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 transition" disabled={busy}><LogIn size={17} />{busy ? "Signing in..." : "Sign In"}</button>
            <div className="flex items-center justify-between text-xs pt-1">
              <Link href="/signup" className="inline-flex items-center gap-1 text-ok hover:underline">
                <UserPlus size={13} /> Create Account
              </Link>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-ok" /> Server Connected
              </span>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
