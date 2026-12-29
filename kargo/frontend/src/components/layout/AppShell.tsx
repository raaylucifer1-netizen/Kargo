"use client";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import SpotlightTour, { type TourStep } from "@/components/ui/SpotlightTour";
import { api } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import type { Profile, Warehouse } from "@/types/wms";
import MobileBottomNav from "./MobileBottomNav";
import OfflineSyncBanner from "./OfflineSyncBanner";
import TopTelemetryBar from "./TopTelemetryBar";

interface Session { profile: Profile; warehouses: Warehouse[] }
const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;
const CACHE = "wos.session.v1";

export default function AppShell({ title, children }: { title: string; children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");

  const tourSteps = useMemo<TourStep[]>(() => [
    {
      selector: '[data-tour="nav-menu"]',
      title: "Quick Navigation Menu (☰)",
      description: "Tap the 3-line menu anytime to open all your modules, check your role & warehouse, or manage your Subscription.",
    },
    {
      selector: '[data-tour="nav-item-owner"]',
      title: "Activity Log",
      description: "Monitor your entire warehouse network, staff directory, stock ledger, profits, and security audit logs.",
    },
    {
      selector: '[data-tour="nav-item-supervisor"]',
      title: "Inspection",
      description: "Review and approve Gate Stock IN and Stock OUT picks, and track the Warehouse Shelf Map.",
    },
    {
      selector: '[data-tour="nav-item-gate"]',
      title: "Gate & Putaway",
      description: "Scan incoming/outgoing boxes at the gate, report damage, and record shelf put-away locations.",
    },
    {
      selector: '[data-tour="nav-item-manager"]',
      title: "Operations",
      description: "Manage live inventory, materials & pricing, auto-replenishment alerts, transfers, and employees.",
    },
    {
      selector: '[data-tour="nav-item-labels"]',
      title: "Barcodes",
      description: "Generate encrypted Stock IN & Stock OUT QR/barcode labels with serial numbers and batch history.",
    },
    {
      selector: '[data-tour="nav-item-hrms"]',
      title: "Workforce",
      description: "Track daily attendance (P/H/A/L), working hours, shifts, shift swaps, and monthly salary payroll.",
    },
  ], []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const savedTheme = localStorage.getItem("kargo-theme");
    if (savedTheme) document.documentElement.dataset.theme = savedTheme;

    const cachedRaw = localStorage.getItem(CACHE);
    let parsedCache: Session | null = null;
    if (cachedRaw) {
      try { parsedCache = JSON.parse(cachedRaw); } catch {}
    }

    createClient().auth.getSession().then(({ data }) => {
      const activeUid = data.session?.user?.id;
      if (parsedCache && activeUid && parsedCache.profile?.id === activeUid) {
        setSession(parsedCache);
      } else if (cachedRaw) {
        localStorage.removeItem(CACHE);
      }
    });

    Promise.all([api.get<Profile>("/api/auth/me"), api.get<Warehouse[]>("/api/auth/warehouses")])
      .then(([profile, warehouses]) => {
        localStorage.setItem(CACHE, JSON.stringify({ profile, warehouses }));
        setSession({ profile, warehouses });
      })
      .catch((e) => {
        if (e.status === 401 || e.status === 403 || !parsedCache) {
          localStorage.removeItem(CACHE);
          setError(e.message);
        }
      });
  }, []);

  if (error) return <p role="alert" className="p-6 text-crit">{error}</p>;
  if (!session) {
    return (
      <div className="min-h-screen bg-canvas">
        <header className="h-14 border-b border-line bg-panel/90 px-4" />
        <main className="mx-auto max-w-7xl space-y-4 p-4">
          <div className="h-10 w-64 animate-pulse rounded-lg bg-panel" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="h-24 animate-pulse rounded-xl bg-panel" />
            <div className="h-24 animate-pulse rounded-xl bg-panel" />
            <div className="h-24 animate-pulse rounded-xl bg-panel" />
            <div className="h-24 animate-pulse rounded-xl bg-panel" />
          </div>
        </main>
      </div>
    );
  }
  return (
    <Ctx.Provider value={session}>
      <TopTelemetryBar title={title} />
      <OfflineSyncBanner />
      <main className="mx-auto max-w-7xl space-y-3 sm:space-y-4 p-2.5 pb-20 sm:p-4 md:pb-6">{children}</main>
      <MobileBottomNav />
      <SpotlightTour storageKey={`kargo.tour.v2.topbar.${session.profile.id}`} steps={tourSteps} />
    </Ctx.Provider>
  );
}
