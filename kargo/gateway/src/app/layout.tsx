import type { Metadata, Viewport } from "next";
import InstallAppPrompt from "@/components/InstallAppPrompt";
import "./globals.css";

export const metadata: Metadata = {
  title: "KARGO — Warehouse OS Gateway",
  description: "Unified sign-in and ecosystem routing for KARGO Warehouse portals",
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "KARGO" },
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-[#09090b] text-zinc-100">
        {children}
        <InstallAppPrompt />
      </body>
    </html>
  );
}
