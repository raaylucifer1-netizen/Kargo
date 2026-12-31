"use client";
import { ClipboardCheck, Home, Layers, QrCode, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "./AppShell";

export default function MobileBottomNav() {
  const { profile } = useSession();
  const pathname = usePathname();
  const hasHrms = profile.features?.feat_hrms_attendance !== false;
  const hasMgrOps = profile.features?.feat_manager_ops !== false;

  const items: { href: string; label: string; Icon: typeof Home }[] = [];
  if (profile.role === "owner") {
    items.push({ href: "/owner", label: "Home", Icon: Home });
    if (hasMgrOps) items.push({ href: "/manager", label: "Ops", Icon: Layers });
    items.push({ href: "/labels", label: "Barcodes", Icon: QrCode });
  } else if (profile.role === "manager") {
    items.push({ href: "/manager", label: "Home", Icon: Home });
    items.push({ href: "/labels", label: "Barcodes", Icon: QrCode });
  } else if (profile.role === "supervisor") {
    items.push({ href: "/supervisor", label: "Inspect", Icon: ClipboardCheck });
    items.push({ href: "/gate", label: "Gate", Icon: Layers });
  } else {
    items.push({ href: "/gate", label: "Gate", Icon: Home });
  }
  if (hasHrms) {
    items.push({ href: "/hrms", label: "Workforce", Icon: Users });
  }

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 flex min-h-[3.5rem] pb-[env(safe-area-inset-bottom)] items-center justify-around border-t border-line bg-panel/95 px-2 backdrop-blur md:hidden print:hidden">
      {items.map(({ href, label, Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium transition-colors ${
              active ? "text-ok" : "text-muted hover:text-ink"
            }`}
          >
            <Icon size={17} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
