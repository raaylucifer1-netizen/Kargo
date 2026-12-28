"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function AuthHandoffPage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const savedTheme = localStorage.getItem("kargo-theme");
    if (savedTheme) document.documentElement.dataset.theme = savedTheme;

    (async () => {
      try {
        const queryParams = new URLSearchParams(window.location.search);
        const code = queryParams.get("code");
        const hash = window.location.hash.startsWith("#")
          ? window.location.hash.slice(1)
          : window.location.hash;
        const params = new URLSearchParams(hash);
        let access_token = params.get("access_token");
        let refresh_token = params.get("refresh_token");
        const next = queryParams.get("next") || params.get("next") || "/";
        let expectedUid = params.get("expected_uid");

        if (code) {
          const base = process.env.NEXT_PUBLIC_API_URL ?? "";
          const exRes = await fetch(`${base}/api/auth/handoff-exchange`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
          });
          if (!exRes.ok) {
            const exBody = await exRes.json().catch(() => ({}));
            if (!cancelled) setError(exBody.detail || "Sign-in handoff code expired or invalid");
            return;
          }
          const ex = await exRes.json();
          access_token = ex.access_token;
          refresh_token = ex.refresh_token;
          expectedUid = ex.expected_uid;
        }

        if (!access_token || !refresh_token) {
          window.location.replace("/login");
          return;
        }

        // Clear any previous user's cached session & local Supabase cookies before establishing new session
        localStorage.removeItem("wos.session.v1");
        const supabase = createClient();
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});

        const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
          access_token,
          refresh_token,
        });

        if (sessionErr) {
          if (!cancelled) setError(sessionErr.message);
          return;
        }

        if (expectedUid && sessionData.user?.id && sessionData.user.id !== expectedUid) {
          await supabase.auth.signOut({ scope: "local" }).catch(() => {});
          if (!cancelled) setError("Session mismatch detected. Please sign in again.");
          return;
        }

        window.location.replace(next.startsWith("/") ? next : "/");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Session handoff failed");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!error) return <div className="min-h-screen bg-canvas" />;

  return (
    <div className="min-h-screen flex items-center justify-center bg-canvas text-ink p-6">
      <div className="panel max-w-sm w-full p-6 text-center space-y-3">
        <p className="text-sm font-medium text-crit">Sign-in handoff failed</p>
        <p className="text-xs text-muted">{error}</p>
        <a href="/login" className="btn inline-flex">Return to Login</a>
      </div>
    </div>
  );
}
