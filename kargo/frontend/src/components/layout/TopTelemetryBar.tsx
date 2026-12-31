"use client";
import { Crown, HelpCircle, Lock, LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import PlanUpgradeModal from "@/components/owner/PlanUpgradeModal";
import KargoLogo from "@/components/ui/KargoLogo";
import { TZ } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { useSession } from "./AppShell";
import ThemeToggle from "./ThemeToggle";

export default function TopTelemetryBar({ title }: { title: string }) {
  const { profile, warehouses } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [clock, setClock] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString("en-GB", { timeZone: TZ }));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  async function signOut() {
    await createClient().auth.signOut({ scope: "local" }).catch(() => {});
    localStorage.removeItem("wos.session.v1");
    const isNativeOrLocal =
      window.location.hostname === "localhost" ||
      window.location.protocol === "capacitor:" ||
      window.location.protocol === "tauri:" ||
      Boolean((window as { Capacitor?: unknown }).Capacitor);
    if (isNativeOrLocal) {
      router.replace("/login");
    } else {
      window.location.assign("https://kargospartans.vercel.app/?logout=1");
    }
  }

  const site = profile.role === "owner" ? "ALL SITES" : warehouses[0]?.name;
  const trialLeft = Math.max(0, (profile.trial_uses_limit ?? 3) - (profile.trial_uses_used ?? 0));
  const tierBadge = profile.subscription_tier === "free_trial"
    ? `TRIAL · ${trialLeft}/${profile.trial_uses_limit ?? 3} LEFT`
    : (profile.subscription_tier ?? "tier_4").toUpperCase().replace("_", " ");
  const hasHrms = profile.features?.feat_hrms_attendance !== false;
  const hasMgrOps = profile.features?.feat_manager_ops !== false;

  const navItems: { href: string; label: string; locked?: boolean }[] = [];
  if (profile.role === "gate") {
    navItems.push({ href: "/gate", label: "Gate & Putaway" });
  } else if (profile.role === "supervisor") {
    navItems.push({ href: "/supervisor", label: "Inspection" });
    navItems.push({ href: "/gate", label: "Gate" });
  } else if (profile.role === "manager") {
    navItems.push({ href: "/manager", label: "Operations" });
    navItems.push({ href: "/labels", label: "Barcodes" });
  } else if (profile.role === "owner") {
    navItems.push({ href: "/owner", label: "Activity Log" });
    navItems.push({ href: "/manager", label: "Operations", locked: !hasMgrOps });
    navItems.push({ href: "/labels", label: "Barcodes" });
  }
  navItems.push({ href: "/hrms", label: "Workforce", locked: !hasHrms });

  const linkCls = (href: string) =>
    `rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${pathname === href ? "bg-field text-ink" : "text-muted hover:text-ink"}`;

  return (
    <>
      <header className="sticky top-0 z-20 flex h-12 sm:h-14 items-center gap-2 border-b border-line bg-panel/95 px-2.5 sm:px-4 backdrop-blur print:hidden">
        <button
          type="button"
          data-tour="nav-menu"
          onClick={() => setDrawerOpen(true)}
          className="btn min-h-[32px] sm:min-h-[36px] px-2"
          aria-label="Open menu"
        >
          <Menu size={16} />
        </button>

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <KargoLogo size={24} />
          <span className="font-mono text-xs sm:text-sm font-bold tracking-wider">KARGO</span>
          <span className="hidden sm:inline-flex items-center rounded border border-ok/30 bg-ok/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-ok">
            WAREHOUSE OPERATIONS
          </span>
          <span className="text-line sm:hidden">/</span>
          <span className="truncate text-xs font-medium text-muted sm:hidden">{title}</span>
        </div>

        <span className="num hidden truncate rounded border border-line bg-field px-2 py-0.5 text-[11px] text-muted lg:inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-ok animate-pulse" />
          LIVE &middot; {site}
        </span>

        {profile.role === "owner" ? (
          <button
            type="button"
            data-tour="plan-badge"
            onClick={() => setPlanOpen(true)}
            className="num hidden rounded border border-ok/30 bg-ok/10 px-2 py-0.5 text-[10px] font-semibold text-ok hover:border-ok md:inline-flex items-center gap-1"
            title="Manage Subscription & Plans"
          >
            <Crown size={11} /> {tierBadge}
          </button>
        ) : (
          <span className="num hidden rounded border border-ok/30 bg-ok/10 px-1.5 py-0.5 text-[10px] font-semibold text-ok md:inline">
            {tierBadge}
          </span>
        )}

        <nav className="ml-auto flex items-center gap-1.5">
          <div className="hidden md:flex items-center gap-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                data-tour={`nav-item-${item.href.replace("/", "")}`}
                className={linkCls(item.href)}
              >
                {item.label}
                {item.locked && <Lock size={10} className="inline ml-1 opacity-70" />}
              </Link>
            ))}
          </div>
          <span className="num hidden pl-2 text-xs text-muted xl:inline">{clock}</span>
          <span className="hidden text-xs text-muted xl:inline">· {profile.full_name}</span>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("kargo:replay-tour"))}
            className="btn min-h-[32px] sm:min-h-[36px] px-2 text-xs text-muted hover:text-ok"
            title="Start Setup Tour"
            aria-label="Start Setup Tour"
          >
            <HelpCircle size={14} />
          </button>
          <ThemeToggle />
          <button onClick={signOut} className="btn min-h-[32px] sm:min-h-[36px] px-2" aria-label="Sign out">
            <LogOut size={14} />
          </button>
        </nav>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex bg-black/60 backdrop-blur-xs print:hidden" onClick={() => setDrawerOpen(false)}>
          <aside
            className="flex h-full w-72 max-w-[85vw] flex-col justify-between border-r border-line bg-panel p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <KargoLogo size={24} />
                  <span className="font-mono text-base font-bold tracking-wider">KARGO</span>
                </div>
                <button type="button" onClick={() => setDrawerOpen(false)} className="btn min-h-[34px] px-2" aria-label="Close menu">
                  <X size={16} />
                </button>
              </div>

              <div className="rounded-lg border border-line bg-field p-3 text-xs space-y-1">
                <p className="font-semibold text-ink">{profile.full_name}</p>
                <p className="num text-[11px] uppercase text-muted">{profile.role} · {site}</p>
                <span className="num inline-block rounded border border-ok/30 bg-ok/10 px-1.5 py-0.5 text-[10px] font-semibold text-ok">
                  {tierBadge}
                </span>
              </div>

              <div className="space-y-1">
                {navItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      pathname === item.href ? "bg-field text-ok border border-ok/30" : "text-ink hover:bg-field"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.locked && <Lock size={13} className="text-muted" />}
                  </Link>
                ))}
              </div>

              {profile.role === "owner" && (
                <button
                  type="button"
                  onClick={() => { setDrawerOpen(false); setPlanOpen(true); }}
                  className="btn w-full justify-start border-ok/50 text-ok"
                >
                  <Crown size={15} /> Subscription &amp; Plans
                </button>
              )}

              {profile.is_super_admin && (
                <button
                  type="button"
                  onClick={async () => {
                    setDrawerOpen(false);
                    const isNativeOrLocal =
                      window.location.hostname === "localhost" ||
                      window.location.protocol === "capacitor:" ||
                      window.location.protocol === "tauri:" ||
                      Boolean((window as { Capacitor?: unknown }).Capacitor);
                    if (isNativeOrLocal) {
                      router.push("/super-admin");
                      return;
                    }
                    const { data } = await createClient().auth.getSession();
                    if (data.session) {
                      const hash = new URLSearchParams({
                        access_token: data.session.access_token,
                        refresh_token: data.session.refresh_token,
                        expected_uid: data.session.user.id,
                        next: "/super-admin",
                      }).toString();
                      window.location.assign(`https://kargoadmin.vercel.app/auth/handoff#${hash}`);
                    } else {
                      window.location.assign("https://kargoadmin.vercel.app/super-admin");
                    }
                  }}
                  className="btn w-full justify-start border-warn/50 text-warn"
                >
                  <Lock size={15} /> KARGO Admin Vault
                </button>
              )}
            </div>

            <div className="border-t border-line pt-3 flex items-center justify-between gap-2">
              <span className="num text-xs text-muted">{clock}</span>
              <button onClick={signOut} className="btn min-h-[36px] text-xs text-crit border-crit/40">
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {planOpen && <PlanUpgradeModal onClose={() => setPlanOpen(false)} />}
    </>
  );
}
