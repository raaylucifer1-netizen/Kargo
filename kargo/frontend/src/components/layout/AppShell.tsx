"use client";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import SpotlightTour, { type TourStep } from "@/components/ui/SpotlightTour";
import { api } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import type { Profile, Warehouse } from "@/types/wms";
import OfflineSyncBanner from "./OfflineSyncBanner";
import TopTelemetryBar from "./TopTelemetryBar";

interface Session { profile: Profile; warehouses: Warehouse[] }
const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;
const CACHE = "wos.session.v1";

export default function AppShell({ title, children }: { title: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");

  const portalKey = pathname?.startsWith("/owner")
    ? "owner"
    : pathname?.startsWith("/manager")
      ? "manager"
      : pathname?.startsWith("/supervisor")
        ? "supervisor"
        : pathname?.startsWith("/gate")
          ? "gate"
          : "portal";

  const tourSteps = useMemo<TourStep[]>(() => {
    const common: TourStep = {
      selector: '[data-tour="nav-menu"]',
      title: "Navigation & Workforce Menu",
      description: "Open the side drawer anytime to switch modules, check Workforce Attendance, or manage your Subscription.",
    };
    if (portalKey === "owner") {
      return [
        common,
        { selector: '[data-tour="owner-employees-btn"]', title: "Employees Directory", description: "View all staff members, their Employee IDs, roles, and securely remove accounts with 2FA." },
        { selector: '[data-tour="owner-add-staff-btn"]', title: "Add Warehouse Staff", description: "Create Gate, Supervisor, or Manager accounts for your warehouses within your plan's seat limit." },
        { selector: '[data-tour="owner-hubs-btn"]', title: "Manage Warehouse Hubs", description: "Add new warehouse locations and organize your supply network." },
        { selector: '[data-tour="owner-adjust-btn"]', title: "Stock Adjustments", description: "Reconcile physical inventory counts directly into the append-only ledger." },
        { selector: '[data-tour="owner-backup-btn"]', title: "Organization Backup", description: "Download a complete JSON backup of your warehouses, staff, materials, and ledger anytime." },
      ];
    }
    if (portalKey === "manager") {
      return [
        common,
        { selector: '[data-tour="mgr-tabs"]', title: "Operations Workspace", description: "Switch between Live Inventory, Auto-Replenishment Alerts, Transfers, Ledger, and Employees." },
        { selector: '[data-tour="mgr-employees-btn"]', title: "Warehouse Employees", description: "View all staff assigned to your warehouse hub in one place." },
        { selector: '[data-tour="mgr-scan-btn"]', title: "Barcode / QR Scanner", description: "Scan any product or box QR with your camera for instant stock lookup." },
        { selector: '[data-tour="mgr-materials-btn"]', title: "Materials & Pricing", description: "Add SKUs with HSN codes, Cost Price, MRP, Selling Price, and low-stock alert thresholds." },
      ];
    }
    if (portalKey === "supervisor") {
      return [
        common,
        { selector: '[data-tour="sup-inspect-tab"]', title: "Final Inspection Queue", description: "Review Gate Stock IN and Shelf Pick OUT entries before approving stock into or out of the warehouse." },
        { selector: '[data-tour="sup-shelves-tab"]', title: "Warehouse Shelf Map", description: "Inspect exact shelf locations, quantities, and box serial numbers." },
        { selector: '[data-tour="sup-floor-tab"]', title: "Quick Floor Entry", description: "Record direct floor stock movements or damage reports when needed." },
      ];
    }
    if (portalKey === "gate") {
      return [
        common,
        { selector: '[data-tour="gate-in-btn"]', title: "Gate Stock IN", description: "Scan incoming box QR labels at the gate to log inward stock and send for inspection." },
        { selector: '[data-tour="gate-out-btn"]', title: "Gate Stock OUT", description: "Scan Supervisor-approved Stock OUT boxes at the gate to complete dispatch." },
        { selector: '[data-tour="gate-dmg-btn"]', title: "Report Damage", description: "Log damaged quantities immediately at arrival with remarks." },
        { selector: '[data-tour="gate-putaway-btn"]', title: "Shelf Put-Away", description: "Scan the approved box and then the warehouse shelf barcode to record its exact storage location." },
      ];
    }
    return [common];
  }, [portalKey]);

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
      <main className="mx-auto max-w-7xl space-y-4 p-4">{children}</main>
      <SpotlightTour storageKey={`kargo.tour.v1.${portalKey}.${session.profile.id}`} steps={tourSteps} />
    </Ctx.Provider>
  );
}
