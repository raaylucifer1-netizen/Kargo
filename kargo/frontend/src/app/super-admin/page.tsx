"use client";
import { Crown, KeyRound, Lock, LogOut, RefreshCw, ShieldCheck, Unlock, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import ThemeToggle from "@/components/layout/ThemeToggle";
import HoldPasswordInput from "@/components/ui/HoldPasswordInput";
import KargoLogo from "@/components/ui/KargoLogo";
import KpiCard from "@/components/ui/KpiCard";
import { api, qty, stamp } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import type { Profile, SubscriptionTier } from "@/types/wms";

const VAULT_KEY = "kargo.admin.vault.v1";

interface OwnerSummary {
  owner_id: string;
  full_name: string;
  email: string | null;
  business_name: string;
  city: string;
  staff_count: number;
  warehouse_count: number;
  tier: SubscriptionTier;
  tier_name: string;
  billing_cycle: "monthly" | "annual" | "quarterly_annual";
  status: string;
  restricted_portals?: string[];
  installment_stage: number;
  amount_paid_inr: number;
  amount_remaining_inr: number;
  next_due_at: string | null;
  current_period_end: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
}

interface AppReleaseRow {
  id: string;
  platform: string;
  version: string;
  version_code: number;
  update_type: "ota" | "apk";
  bundle_url: string | null;
  apk_url: string | null;
  sha256: string | null;
  release_notes: string;
  force_update: boolean;
  is_active: boolean;
  created_at: string;
}

interface AdminOverview {
  owners: OwnerSummary[];
  totals: {
    total_owners: number;
    total_staff_seats: number;
    total_collected_inr: number;
    total_remaining_inr: number;
  };
  tiers: {
    tier: SubscriptionTier;
    name: string;
    price_monthly: number;
    price_annual: number;
    quarterly: { q1: number; q2: number; q3: number; q4: number; annual_total: number };
  }[];
}

async function adminFetch<T>(path: string, vaultToken: string, init: RequestInit = {}): Promise<T> {
  const { data } = await createClient().auth.getSession();
  const base = process.env.NEXT_PUBLIC_API_URL ?? "";
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
      ...(vaultToken ? { "X-Admin-Vault-Token": vaultToken } : {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.detail || `Request failed (${res.status})`);
  }
  return res.json();
}

export default function SuperAdminPage() {
  const [me, setMe] = useState<Profile | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [forgotStep, setForgotStep] = useState<"none" | "email" | "otp" | "password">("none");
  const [forgotOtp, setForgotOtp] = useState("");
  const [newAuthPw, setNewAuthPw] = useState("");
  const [confirmAuthPw, setConfirmAuthPw] = useState("");
  const [vaultInit, setVaultInit] = useState<boolean | null>(null);
  const [vaultToken, setVaultToken] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [search, setSearch] = useState("");
  const [grantTarget, setGrantTarget] = useState<OwnerSummary | null>(null);
  const [grantTier, setGrantTier] = useState<SubscriptionTier>("tier_4");
  const [grantCycle, setGrantCycle] = useState<"monthly" | "annual" | "quarterly_annual">("monthly");
  const [grantStatus, setGrantStatus] = useState<"active" | "trialing" | "suspended">("active");
  const [grantRestricted, setGrantRestricted] = useState<string[]>([]);
  const [releases, setReleases] = useState<AppReleaseRow[]>([]);
  const [relVersion, setRelVersion] = useState("1.0.1");
  const [relCode, setRelCode] = useState(2);
  const [relType, setRelType] = useState<"ota" | "apk">("ota");
  const [relBundleUrl, setRelBundleUrl] = useState("");
  const [relApkUrl, setRelApkUrl] = useState("");
  const [relFile, setRelFile] = useState<File | null>(null);
  const [relNotes, setRelNotes] = useState("");
  const [relForce, setRelForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadVaultAndData = useCallback(async (tok: string) => {
    const st = await adminFetch<{ initialized: boolean; unlocked: boolean; username_hint?: string }>("/api/admin/vault/status", tok);
    setVaultInit(st.initialized);
    if (st.username_hint) setUsername((prev) => prev || st.username_hint!);
    if (st.unlocked && tok) {
      const [data, relRes] = await Promise.all([
        adminFetch<AdminOverview>("/api/admin/owners", tok),
        adminFetch<{ releases: AppReleaseRow[] }>("/api/admin/releases", tok).catch(() => ({ releases: [] })),
      ]);
      setOverview(data);
      setReleases(relRes.releases || []);
    } else {
      setOverview(null);
      if (!st.unlocked) sessionStorage.removeItem(VAULT_KEY);
    }
  }, []);

  const initAdminSession = useCallback(async (tok: string) => {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      setNeedsAuth(true);
      return;
    }
    setNeedsAuth(false);
    const p = await api.get<Profile>("/api/auth/me");
    setMe(p);
    if (p.is_super_admin || p.role === "super_admin") {
      await loadVaultAndData(tok);
    }
  }, [loadVaultAndData]);

  useEffect(() => {
    const savedTheme = localStorage.getItem("kargo-theme");
    if (savedTheme) document.documentElement.dataset.theme = savedTheme;

    const storedTok = sessionStorage.getItem(VAULT_KEY) || "";
    setVaultToken(storedTok);
    initAdminSession(storedTok).catch((e) => {
      setError(e.message);
      setNeedsAuth(true);
    });
  }, [initAdminSession]);

  async function submitAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const supabase = createClient();
      const cleanEmail = authEmail.trim().toLowerCase();
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});

      let signedIn = false;
      try {
        const base = process.env.NEXT_PUBLIC_API_URL ?? "";
        const admRes = await fetch(`${base}/api/admin/gateway-login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, password: authPassword }),
        });
        if (admRes.ok) {
          const adm = await admRes.json();
          if (adm?.matched && adm.access_token && adm.refresh_token) {
            const { error: sessErr } = await supabase.auth.setSession({
              access_token: adm.access_token,
              refresh_token: adm.refresh_token,
            });
            if (!sessErr) signedIn = true;
          }
        }
      } catch {
        // Fall through to standard email/password sign-in
      }

      if (!signedIn) {
        const { data, error: authErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: authPassword,
        });
        if (authErr || !data.session) {
          const msg = authErr?.message || "Invalid admin email or password";
          throw new Error(
            msg.toLowerCase().includes("invalid login credentials")
              ? "Invalid email or password. Signed up with Google? Click 'Continue with Google' or 'Forgot Password?' below to set a password."
              : msg,
          );
        }
      }

      setAuthPassword("");
      await initAdminSession("");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function continueWithGoogleAdmin() {
    setError("");
    const supabase = createClient();
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/super-admin` },
    });
    if (oauthErr) setError(oauthErr.message);
  }

  async function sendAdminResetOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/api/auth/send-otp", { email: authEmail.trim().toLowerCase() });
      setForgotOtp("");
      setForgotStep("otp");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function verifyAdminResetOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/api/auth/verify-otp", { email: authEmail.trim().toLowerCase(), otp: forgotOtp.trim() });
      setNewAuthPw("");
      setConfirmAuthPw("");
      setForgotStep("password");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function confirmAdminResetPw(e: React.FormEvent) {
    e.preventDefault();
    if (newAuthPw.length < 6) { setError("Password must be at least 6 characters"); return; }
    if (newAuthPw !== confirmAuthPw) { setError("Passwords do not match"); return; }
    setBusy(true);
    setError("");
    try {
      const res = await api.post<{ message: string }>("/api/auth/forgot-password/reset", {
        email: authEmail.trim().toLowerCase(),
        otp: forgotOtp.trim(),
        new_password: newAuthPw,
        confirm_password: confirmAuthPw,
      });
      setNotice(res.message);
      setForgotStep("none");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function submitVault(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!vaultInit && password !== confirmPassword) {
      setError("Vault passwords do not match");
      return;
    }
    setBusy(true);
    try {
      const path = vaultInit ? "/api/admin/vault/unlock" : "/api/admin/vault/setup";
      const res = await adminFetch<{ vault_token: string }>(path, "", {
        method: "POST",
        body: JSON.stringify(
          vaultInit
            ? { username, password }
            : { username, password, confirm_password: confirmPassword },
        ),
      });
      sessionStorage.setItem(VAULT_KEY, res.vault_token);
      setVaultToken(res.vault_token);
      setPassword("");
      setConfirmPassword("");
      await loadVaultAndData(res.vault_token);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function submitGrant(e: React.FormEvent) {
    e.preventDefault();
    if (!grantTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await adminFetch<{ message: string }>(`/api/admin/owners/${grantTarget.owner_id}/grant-plan`, vaultToken, {
        method: "POST",
        body: JSON.stringify({
          tier: grantTier,
          billing_cycle: grantCycle,
          status: grantStatus,
          reset_trial: grantTier === "free_trial",
          restricted_portals: grantRestricted,
        }),
      });
      setNotice(res.message);
      setGrantTarget(null);
      await loadVaultAndData(vaultToken);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function toggleSuspend(o: OwnerSummary) {
    const nextStatus = o.status === "suspended" ? "active" : "suspended";
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await adminFetch<{ message: string }>(`/api/admin/owners/${o.owner_id}/grant-plan`, vaultToken, {
        method: "POST",
        body: JSON.stringify({
          tier: o.tier,
          billing_cycle: o.billing_cycle,
          status: nextStatus,
          reset_trial: false,
          restricted_portals: o.restricted_portals ?? [],
        }),
      });
      setNotice(res.message);
      await loadVaultAndData(vaultToken);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function publishRelease(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let finalBundleUrl = relBundleUrl.trim() || null;
      let finalApkUrl = relApkUrl.trim() || null;

      if (relFile) {
        const upMeta = await adminFetch<{ signed_url: string; public_url: string }>(
          `/api/admin/releases/upload-url?filename=${encodeURIComponent(relFile.name)}&version=${encodeURIComponent(relVersion.trim())}`,
          vaultToken,
          { method: "POST" },
        );
        const putRes = await fetch(upMeta.signed_url, {
          method: "PUT",
          headers: { "Content-Type": relFile.type || "application/octet-stream" },
          body: relFile,
        });
        if (!putRes.ok) {
          throw new Error(`File upload failed (${putRes.status})`);
        }
        if (relType === "ota") finalBundleUrl = upMeta.public_url;
        else finalApkUrl = upMeta.public_url;
      }

      if ((relType === "ota" && !finalBundleUrl) || (relType === "apk" && !finalApkUrl)) {
        throw new Error(`Please select a ${relType === "ota" ? ".zip" : ".apk"} file or paste a URL`);
      }

      const res = await adminFetch<{ message: string }>("/api/admin/releases", vaultToken, {
        method: "POST",
        body: JSON.stringify({
          platform: "android",
          version: relVersion.trim(),
          version_code: Number(relCode),
          update_type: relType,
          bundle_url: finalBundleUrl,
          apk_url: finalApkUrl,
          release_notes: relNotes.trim(),
          force_update: relForce,
        }),
      });
      setNotice(res.message);
      setRelNotes("");
      setRelFile(null);
      await loadVaultAndData(vaultToken);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function activateRelease(releaseId: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await adminFetch<{ message: string }>(`/api/admin/releases/${releaseId}/activate`, vaultToken, {
        method: "POST",
      });
      setNotice(res.message);
      await loadVaultAndData(vaultToken);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function signOut() {
    sessionStorage.removeItem(VAULT_KEY);
    localStorage.removeItem("wos.session.v1");
    await createClient().auth.signOut({ scope: "local" }).catch(() => {});
    setMe(null);
    setOverview(null);
    setVaultInit(null);
    setVaultToken("");
    setNeedsAuth(true);
  }

  if (needsAuth) {
    return (
      <main className="grid min-h-screen place-items-center p-4 bg-canvas">
        <ThemeToggle />
        <div className="panel w-full max-w-sm space-y-4 p-6">
          <div className="flex flex-col items-center text-center space-y-1.5">
            <KargoLogo size={42} />
            <h1 className="font-mono text-lg font-bold tracking-wider">KARGO ADMIN PORTAL</h1>
            <p className="text-xs text-muted">
              Sign in with your authorized KARGO Admin email to set up or unlock your Admin Vault.
            </p>
          </div>

          {forgotStep === "none" ? (
            <form onSubmit={submitAdminLogin} className="space-y-4">
              <label className="block">
                <span className="label">Admin Email</span>
                <input
                  type="email"
                  className="input"
                  required
                  autoComplete="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                />
              </label>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="label mb-0">Password</span>
                  <button
                    type="button"
                    onClick={() => { setError(""); setNotice(""); setForgotStep("email"); }}
                    className="text-[11px] text-ok hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                <HoldPasswordInput
                  required
                  autoComplete="current-password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                />
              </div>

              {notice && <p className="text-xs text-ok">{notice}</p>}
              {error && <p role="alert" className="text-xs text-crit">{error}</p>}

              <button type="submit" disabled={busy} className="w-full min-h-[44px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 transition">
                <ShieldCheck size={16} />
                {busy ? "Signing in..." : "Continue to Admin Vault"}
              </button>

              <div className="flex items-center gap-2 text-[10px] text-muted uppercase tracking-wider">
                <span className="h-px flex-1 bg-line" />
                <span>or</span>
                <span className="h-px flex-1 bg-line" />
              </div>

              <button
                type="button"
                onClick={continueWithGoogleAdmin}
                className="btn w-full min-h-[42px] justify-center gap-2 text-xs"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
                Continue with Google
              </button>
            </form>
          ) : forgotStep === "email" ? (
            <form onSubmit={sendAdminResetOtp} className="space-y-4">
              <p className="text-xs text-muted">Enter your Admin email to receive a 6-digit code and set a KARGO password.</p>
              <label className="block">
                <span className="label">Admin Email</span>
                <input type="email" className="input" required value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} />
              </label>
              {error && <p role="alert" className="text-xs text-crit">{error}</p>}
              <button type="submit" disabled={busy} className="btn-primary w-full justify-center">{busy ? "Sending..." : "Send Verification Code"}</button>
              <button type="button" onClick={() => setForgotStep("none")} className="w-full text-center text-xs text-muted underline">Back to Sign In</button>
            </form>
          ) : forgotStep === "otp" ? (
            <form onSubmit={verifyAdminResetOtp} className="space-y-4">
              <p className="text-xs text-muted">Enter the 6-digit code sent to <strong className="text-ink">{authEmail}</strong>.</p>
              <label className="block">
                <span className="label">6-Digit Code</span>
                <input className="input text-center font-mono tracking-[0.4em]" required maxLength={6} value={forgotOtp} onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, ""))} />
              </label>
              {error && <p role="alert" className="text-xs text-crit">{error}</p>}
              <button type="submit" disabled={busy} className="btn-primary w-full justify-center">{busy ? "Verifying..." : "Verify Code"}</button>
              <button type="button" onClick={() => setForgotStep("none")} className="w-full text-center text-xs text-muted underline">Back to Sign In</button>
            </form>
          ) : (
            <form onSubmit={confirmAdminResetPw} className="space-y-4">
              <p className="text-xs text-ok">Email verified! Set your KARGO password.</p>
              <label className="block">
                <span className="label">New Password</span>
                <HoldPasswordInput required minLength={6} value={newAuthPw} onChange={(e) => setNewAuthPw(e.target.value)} />
              </label>
              <label className="block">
                <span className="label">Confirm Password</span>
                <HoldPasswordInput required minLength={6} value={confirmAuthPw} onChange={(e) => setConfirmAuthPw(e.target.value)} />
              </label>
              {error && <p role="alert" className="text-xs text-crit">{error}</p>}
              <button type="submit" disabled={busy} className="btn-primary w-full justify-center">{busy ? "Saving..." : "Save Password"}</button>
            </form>
          )}
        </div>
      </main>
    );
  }

  if (me && !me.is_super_admin && me.role !== "super_admin") {
    return (
      <main className="grid min-h-screen place-items-center p-4">
        <div className="panel max-w-md p-6 text-center space-y-3">
          <Lock size={28} className="mx-auto text-crit" />
          <h1 className="text-lg font-bold">Super-Admin Access Only</h1>
          <p className="text-xs text-muted">This portal is restricted to authorized KARGO Super-Admin accounts.</p>
          <button type="button" onClick={signOut} className="btn border-crit/50 text-crit">Sign Out</button>
        </div>
      </main>
    );
  }

  if (!me || vaultInit === null) {
    return (
      <main className="grid min-h-screen place-items-center p-4 bg-canvas">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-ok/25 border-t-ok" />
      </main>
    );
  }

  if (!overview) {
    return (
      <main className="grid min-h-screen place-items-center p-4">
        <form onSubmit={submitVault} className="panel w-full max-w-sm space-y-4 p-6">
          <div className="flex flex-col items-center text-center space-y-1.5">
            <KargoLogo size={42} />
            <h1 className="font-mono text-lg font-bold tracking-wider">KARGO ADMIN VAULT</h1>
            <p className="text-xs text-muted">
              {vaultInit
                ? "Layer 2 Security: Enter your Admin Vault username and password."
                : "First-time setup: Choose your private Admin Vault username & password."}
            </p>
          </div>

          <label className="block">
            <span className="label">Vault Username</span>
            <input className="input" required minLength={3} value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Vault Password</span>
            <HoldPasswordInput required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {!vaultInit && (
            <label className="block">
              <span className="label">Confirm Vault Password</span>
              <HoldPasswordInput required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </label>
          )}

          {error && <p role="alert" className="text-xs text-crit">{error}</p>}

          <button type="submit" disabled={busy} className="w-full min-h-[44px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 transition">
            {vaultInit ? <Unlock size={16} /> : <KeyRound size={16} />}
            {busy ? "Verifying..." : vaultInit ? "Unlock Admin Panel" : "Save & Unlock Vault"}
          </button>

          <button type="button" onClick={signOut} className="w-full text-center text-xs text-muted underline">
            Sign out of {me.email ?? "account"}
          </button>
        </form>
      </main>
    );
  }

  const shown = overview.owners.filter((o) =>
    !search || `${o.full_name} ${o.email ?? ""} ${o.business_name} ${o.city}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2.5 border-b border-line bg-panel/95 px-3 sm:px-5 backdrop-blur">
        <KargoLogo size={26} />
        <span className="font-mono text-sm font-bold tracking-wider">KARGO</span>
        <span className="rounded border border-ok/40 bg-ok/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-ok">
          SUPER-ADMIN
        </span>
        <span className="hidden md:inline-flex items-center gap-1 rounded border border-line bg-field px-2 py-0.5 text-[10px] text-muted">
          <ShieldCheck size={12} className="text-ok" /> Privacy Lock: Owner &amp; Counts Only
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            className="btn min-h-[34px] px-2.5 text-xs"
            onClick={() => loadVaultAndData(vaultToken)}
          >
            <RefreshCw size={13} /> Refresh
          </button>
          <button
            type="button"
            className="btn min-h-[34px] px-2.5 text-xs text-warn border-warn/40"
            onClick={() => { sessionStorage.removeItem(VAULT_KEY); setVaultToken(""); setOverview(null); }}
          >
            <Lock size={13} /> Lock
          </button>
          <ThemeToggle />
          <button type="button" onClick={signOut} className="btn min-h-[34px] px-2.5 text-xs text-crit border-crit/40">
            <LogOut size={13} />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 p-3 sm:p-5">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          <KpiCard label="Registered Owners" value={overview.totals.total_owners} tone="text-ok" />
          <KpiCard label="Client Staff (Count Only)" value={overview.totals.total_staff_seats} />
          <KpiCard label="Collected Revenue" value={`₹${qty(overview.totals.total_collected_inr)}`} tone="text-ok" spark />
          <KpiCard label="Pending Quarterly Dues" value={`₹${qty(overview.totals.total_remaining_inr)}`} tone="text-warn" />
        </div>

        <section className="panel p-3 text-xs flex flex-wrap items-center justify-between gap-2 border-ok/30">
          <span className="font-semibold text-ok">Front-Loaded Annual Quarterly Schedule (100% by Q3):</span>
          <span className="num text-muted">Q1 (Day 0): 40% &middot; Q2 (Day 90): 35% &middot; Q3 (Day 180): 25% &middot; Q4 (Day 270+): ₹0</span>
        </section>

        {notice && <p className="panel border-ok/40 p-3 text-xs text-ok">{notice}</p>}
        {error && <p role="alert" className="panel border-crit/40 p-3 text-xs text-crit">{error}</p>}

        <section className="panel space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold">Registered Business Owners</h2>
            <input
              className="input sm:ml-auto max-w-xs"
              placeholder="Search owner, email, city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {["Owner & Email", "Business / City", "Staff Count", "Warehouses", "Plan & Cycle", "Paid / Remaining", "Actions"].map((h) => (
                    <th key={h} className="th">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((o) => (
                  <tr key={o.owner_id} className="hover:bg-field">
                    <td className="td">
                      <p className="font-semibold">{o.full_name}</p>
                      <p className="num text-xs text-muted">{o.email ?? "—"}</p>
                    </td>
                    <td className="td text-xs">
                      <p>{o.business_name}</p>
                      <p className="text-muted">{o.city}</p>
                    </td>
                    <td className="td num font-bold text-ok">{o.staff_count}</td>
                    <td className="td num">{o.warehouse_count}</td>
                    <td className="td text-xs">
                      <span className={`num rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        o.status === "suspended" ? "border-crit/50 bg-crit/10 text-crit" : "border-ok/40 bg-ok/10 text-ok"
                      }`}>
                        {o.status === "suspended" ? "SUSPENDED" : o.tier_name}
                      </span>
                      <p className="mt-0.5 text-[11px] uppercase text-muted">
                        {o.billing_cycle.replace("_", " ")} · {o.status}
                      </p>
                      {(o.restricted_portals?.length ?? 0) > 0 && (
                        <p className="mt-0.5 text-[10px] text-warn">
                          Restricted: {o.restricted_portals!.join(", ").toUpperCase()}
                        </p>
                      )}
                    </td>
                    <td className="td num text-xs">
                      <p className="text-ok">Paid: ₹{qty(o.amount_paid_inr)}</p>
                      <p className={o.amount_remaining_inr > 0 ? "text-warn" : "text-muted"}>
                        Due: ₹{qty(o.amount_remaining_inr)}
                      </p>
                      {o.next_due_at && <p className="text-[10px] text-muted">Next: {stamp(o.next_due_at)}</p>}
                    </td>
                    <td className="td">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          className="btn min-h-[32px] border-ok/50 px-2.5 text-xs text-ok"
                          onClick={() => {
                            setGrantTarget(o);
                            setGrantTier(o.tier);
                            setGrantCycle(o.billing_cycle);
                            setGrantStatus((o.status as "active" | "trialing" | "suspended") || "active");
                            setGrantRestricted(o.restricted_portals ?? []);
                          }}
                        >
                          <Crown size={13} /> Manage Plan
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleSuspend(o)}
                          className={`btn min-h-[32px] px-2.5 text-xs ${
                            o.status === "suspended" ? "border-ok/50 text-ok" : "border-crit/50 text-crit"
                          }`}
                        >
                          {o.status === "suspended" ? "Activate" : "Suspend"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length && <p className="p-3 text-xs text-muted">No owners found.</p>}
          </div>
        </section>

        <section className="panel space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold">Mobile App Release Manager (OTA &amp; APK Updates)</h2>
              <p className="text-xs text-muted">Publish an update here — users on older KARGO app versions get an automatic Update popup.</p>
            </div>
          </div>

          <form onSubmit={publishRelease} className="grid gap-3 rounded-xl border border-line bg-field p-3 sm:grid-cols-6 items-end">
            <label className="block">
              <span className="label">Version</span>
              <input className="input font-mono" required value={relVersion} onChange={(e) => setRelVersion(e.target.value)} placeholder="1.0.1" />
            </label>
            <label className="block">
              <span className="label">Code</span>
              <input type="number" min={1} className="input font-mono" required value={relCode} onChange={(e) => setRelCode(Number(e.target.value))} />
            </label>
            <label className="block">
              <span className="label">Type</span>
              <select className="input" value={relType} onChange={(e) => setRelType(e.target.value as "ota" | "apk")}>
                <option value="ota">OTA (Instant UI)</option>
                <option value="apk">APK (Native)</option>
              </select>
            </label>
            <label className="block sm:col-span-3">
              <span className="label">Upload {relType === "ota" ? "Update .ZIP File" : "Signed .APK File"} (No GitHub Needed)</span>
              <input
                className="input py-1.5 text-xs file:mr-2 file:rounded file:border-0 file:bg-ok/15 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-ok"
                type="file"
                accept={relType === "ota" ? ".zip,application/zip" : ".apk,application/vnd.android.package-archive"}
                onChange={(e) => setRelFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="label">Or Paste URL (Optional)</span>
              <input
                className="input"
                type="url"
                value={relType === "ota" ? relBundleUrl : relApkUrl}
                onChange={(e) => (relType === "ota" ? setRelBundleUrl(e.target.value) : setRelApkUrl(e.target.value))}
                placeholder="Auto-filled when uploading file"
              />
            </label>
            <label className="block sm:col-span-3">
              <span className="label">What&apos;s New (Shown in User Popup)</span>
              <input className="input" value={relNotes} onChange={(e) => setRelNotes(e.target.value)} placeholder="Faster barcode scanning & UI improvements" />
            </label>
            <label className="flex items-center gap-2 text-xs pb-2 cursor-pointer">
              <input type="checkbox" checked={relForce} onChange={(e) => setRelForce(e.target.checked)} />
              <span>Force Update</span>
            </label>
            <button type="submit" disabled={busy} className="btn border-ok/50 bg-ok/15 text-ok text-xs min-h-[38px]">
              {busy ? "Uploading..." : "Upload & Publish"}
            </button>
          </form>

          {releases.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    {["Version", "Type", "Notes", "Status", "Action"].map((h) => (
                      <th key={h} className="th">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {releases.map((r) => (
                    <tr key={r.id} className="hover:bg-field text-xs">
                      <td className="td font-mono font-bold">v{r.version} ({r.version_code})</td>
                      <td className="td uppercase font-mono">{r.update_type}</td>
                      <td className="td text-muted">{r.release_notes || "—"} {r.force_update ? "· FORCED" : ""}</td>
                      <td className="td">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${r.is_active ? "border-ok/40 bg-ok/10 text-ok" : "border-line text-muted"}`}>
                          {r.is_active ? "LIVE" : "ARCHIVED"}
                        </span>
                      </td>
                      <td className="td">
                        {!r.is_active && (
                          <button type="button" disabled={busy} onClick={() => activateRelease(r.id)} className="btn min-h-[30px] px-2.5 text-xs border-warn/40 text-warn">
                            Rollback / Activate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {grantTarget && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-black/70 p-4">
          <form onSubmit={submitGrant} className="panel w-full max-w-md space-y-4 p-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold flex items-center gap-2"><Crown size={16} className="text-ok" /> Grant / Test Subscription</h3>
                <p className="text-xs text-muted">{grantTarget.full_name} · {grantTarget.email}</p>
              </div>
              <button type="button" className="btn px-2.5" onClick={() => setGrantTarget(null)}><X size={15} /></button>
            </div>

            <label className="block">
              <span className="label">Subscription Tier</span>
              <select className="input" value={grantTier} onChange={(e) => setGrantTier(e.target.value as SubscriptionTier)}>
                <option value="free_trial">Free Trial (3 Uses)</option>
                <option value="tier_1">Tier 1 — Micro / Starter</option>
                <option value="tier_2">Tier 2 — Growth Warehouse</option>
                <option value="tier_3">Tier 3 — Operations Pro</option>
                <option value="tier_4">Tier 4 — Enterprise Suite</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="label">Billing Cycle</span>
                <select className="input" value={grantCycle} onChange={(e) => setGrantCycle(e.target.value as "monthly" | "annual" | "quarterly_annual")}>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly_annual">Quarterly (40/35/25)</option>
                  <option value="annual">Annual (One-Time)</option>
                </select>
              </label>
              <label className="block">
                <span className="label">Account Status</span>
                <select className="input" value={grantStatus} onChange={(e) => setGrantStatus(e.target.value as "active" | "trialing" | "suspended")}>
                  <option value="active">Active</option>
                  <option value="trialing">Trialing</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="label">Restrict Portal Access (Optional)</span>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(["owner", "manager", "supervisor", "gate"] as const).map((portal) => {
                  const checked = grantRestricted.includes(portal);
                  return (
                    <label key={portal} className="flex items-center gap-2 rounded-lg border border-line bg-field px-2.5 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setGrantRestricted((prev) =>
                            e.target.checked ? [...prev, portal] : prev.filter((p) => p !== portal),
                          );
                        }}
                      />
                      <span className="uppercase font-mono">{portal}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button type="button" className="btn flex-1" onClick={() => setGrantTarget(null)}>Cancel</button>
              <button type="submit" disabled={busy} className="btn flex-1 border-ok bg-ok/15 text-ok">
                {busy ? "Saving..." : "Apply Plan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
