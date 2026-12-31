"use client";

import { Download, RefreshCw, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";

interface VersionCheckResult {
  update_available: boolean;
  latest_version?: string;
  version_code?: number;
  update_type?: "ota" | "apk";
  bundle_url?: string | null;
  apk_url?: string | null;
  sha256?: string | null;
  release_notes?: string;
  force_update?: boolean;
}

interface CapUpdaterPlugin {
  notifyAppReady?: () => Promise<void>;
  current?: () => Promise<{ bundle?: { version?: string } }>;
  download?: (opts: { url: string; version: string }) => Promise<{ id: string }>;
  set?: (bundle: { id: string }) => Promise<void>;
}

export default function AppUpdateModal() {
  const [update, setUpdate] = useState<VersionCheckResult | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const win = window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        getPlatform?: () => string;
        Plugins?: { CapacitorUpdater?: CapUpdaterPlugin };
      };
    };
    const cap = win.Capacitor;
    if (!cap?.isNativePlatform?.()) return;

    const updater = cap.Plugins?.CapacitorUpdater;
    updater?.notifyAppReady?.().catch(() => {});

    (async () => {
      let currentVersion = "1.0.0";
      try {
        const cur = await updater?.current?.();
        const bVer = cur?.bundle?.version;
        if (bVer && bVer !== "builtin") currentVersion = bVer;
      } catch {
        // Fallback to builtin 1.0.0
      }

      const base = process.env.NEXT_PUBLIC_API_URL ?? "https://kargo-sand.vercel.app";
      const platform = cap.getPlatform?.() || "android";
      const res = await fetch(
        `${base}/api/app/version?current_version=${encodeURIComponent(currentVersion)}&version_code=1&platform=${encodeURIComponent(platform)}`,
      );
      if (!res.ok) return;
      const data = (await res.json()) as VersionCheckResult;
      if (data.update_available) setUpdate(data);
    })().catch(() => {});
  }, []);

  if (!update || dismissed) return null;

  async function applyUpdate() {
    if (!update) return;
    setError("");
    setBusy(true);
    try {
      const win = window as unknown as {
        Capacitor?: { Plugins?: { CapacitorUpdater?: CapUpdaterPlugin } };
      };
      const updater = win.Capacitor?.Plugins?.CapacitorUpdater;

      if (update.update_type === "ota" && update.bundle_url && updater?.download && updater?.set) {
        setStatus("Downloading update bundle...");
        const bundle = await updater.download({
          url: update.bundle_url,
          version: update.latest_version || "1.0.1",
        });
        setStatus("Applying update & restarting KARGO...");
        await updater.set(bundle);
        return;
      }

      if (update.apk_url) {
        setStatus("Opening installer download...");
        window.open(update.apk_url, "_system") || (window.location.href = update.apk_url);
        setBusy(false);
        return;
      }

      throw new Error("No download URL configured for this release.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed. Please try again.");
      setStatus("");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="panel w-full max-w-sm space-y-4 p-5 border-ok/40">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-ok/15 text-ok">
              <Sparkles size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold">Update Available (v{update.latest_version})</h3>
              <p className="text-[11px] text-muted">
                {update.update_type === "ota" ? "Instant Over-The-Air Update" : "New App Version Ready"}
              </p>
            </div>
          </div>
          {!update.force_update && !busy && (
            <button type="button" onClick={() => setDismissed(true)} className="btn px-2 py-1">
              <X size={14} />
            </button>
          )}
        </div>

        {update.release_notes && (
          <div className="rounded-lg border border-line bg-field p-3 text-xs text-muted whitespace-pre-line">
            {update.release_notes}
          </div>
        )}

        {status && (
          <p className="flex items-center gap-2 text-xs text-ok">
            <RefreshCw size={13} className="animate-spin" /> {status}
          </p>
        )}
        {error && <p role="alert" className="text-xs text-crit">{error}</p>}

        <div className="flex gap-2">
          {!update.force_update && (
            <button type="button" disabled={busy} onClick={() => setDismissed(true)} className="btn flex-1">
              Later
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={applyUpdate}
            className="btn-primary flex-1 justify-center gap-1.5"
          >
            <Download size={14} /> {busy ? "Updating..." : "Update Now"}
          </button>
        </div>
      </div>
    </div>
  );
}
