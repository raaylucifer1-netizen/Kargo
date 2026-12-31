"use client";
import { ArrowLeft, KeyRound, Mail, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import HoldPasswordInput from "@/components/ui/HoldPasswordInput";
import KargoLogo from "@/components/ui/KargoLogo";
import { api } from "@/lib/api";

export default function SignupPage() {
  const [step, setStep] = useState<"details" | "otp">("details");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [location, setLocation] = useState("");
  const [otp, setOtp] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) { setError("Full name is required"); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Enter a valid email address"); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters"); return; }
    if (password !== confirmPassword) { setError("Passwords do not match"); return; }
    if (!businessName.trim()) { setError("Main warehouse name is required"); return; }
    if (!location.trim()) { setError("City is required"); return; }

    setBusy(true);
    setError("");
    try {
      await api.post("/api/auth/send-otp", { email: email.trim().toLowerCase() });
      setOtp("");
      setStep("otp");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function submitSignup(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Enter the 6-digit verification code sent to your email");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api.post<{ message: string }>("/api/auth/signup-owner", {
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        business_name: businessName.trim(),
        location: location.trim(),
        otp: otp.trim(),
      });
      setDone(res.message || "Workspace created with 3 free trial uses!");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <main className="grid min-h-screen place-items-center p-4 bg-canvas">
      <div className="panel w-full max-w-md space-y-5 p-5 sm:p-6">
        <div className="flex flex-col items-center text-center space-y-1.5">
          <KargoLogo size={40} />
          <h1 className="font-mono text-xl font-bold tracking-widest">KARGO</h1>
          <p className="text-xs text-muted">
            {step === "details" ? "Create New Warehouse Ecosystem" : "Verify Your Email"}
          </p>
        </div>

        {done ? (
          <div className="space-y-3 rounded-xl border border-ok/40 bg-field p-4 text-center text-sm">
            <p className="font-semibold text-ok">{done}</p>
            <Link href="/login" className="btn w-full border-ok text-ok justify-center">Go to Sign In</Link>
          </div>
        ) : step === "otp" ? (
          <form onSubmit={submitSignup} className="space-y-4">
            <p className="text-xs text-muted text-center">
              Enter the 6-digit code sent to <strong className="text-ink">{email}</strong>
            </p>
            <label className="block">
              <span className="label">6-Digit Verification Code</span>
              <input
                className="input text-center font-mono text-base tracking-[0.4em]"
                required
                maxLength={6}
                inputMode="numeric"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
              />
            </label>
            {error && <p role="alert" className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-xs text-crit">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 transition"
            >
              <KeyRound size={17} /> {busy ? "Creating ecosystem..." : "Verify & Create Account"}
            </button>
            <div className="flex items-center justify-between text-xs pt-1">
              <button type="button" onClick={() => { setStep("details"); setError(""); }} className="inline-flex items-center gap-1 text-muted hover:text-ink">
                <ArrowLeft size={13} /> Edit details
              </button>
              <button type="button" disabled={busy} onClick={sendOtp} className="text-ok hover:underline">
                Resend code
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={sendOtp} className="space-y-3.5">
            <label className="block">
              <span className="label">Full Name</span>
              <input className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" />
            </label>
            <label className="block">
              <span className="label">Email</span>
              <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="label">Password</span>
                <HoldPasswordInput required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
              <label className="block">
                <span className="label">Confirm Password</span>
                <HoldPasswordInput required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="label">Main Warehouse</span>
                <input className="input" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Central Hub" />
              </label>
              <label className="block">
                <span className="label">City</span>
                <input className="input" required value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Indore" />
              </label>
            </div>
            {error && <p role="alert" className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-xs text-crit">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 transition"
            >
              <Mail size={17} /> {busy ? "Sending code..." : "Send Verification Code"}
            </button>
          </form>
        )}

        <p className="text-center text-xs text-muted">
          Already have an account? <Link href="/login" className="inline-flex items-center gap-1 text-ok hover:underline"><UserPlus size={12} /> Sign in</Link>
        </p>
      </div>
    </main>
  );
}
