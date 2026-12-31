import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import AppUpdateModal from "@/components/layout/AppUpdateModal";
import "./globals.css";

export const metadata: Metadata = {
  title: "KARGO | Warehouse Operations",
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg", shortcut: "/icon.svg", apple: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#0B0F14", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body>{children}<AppUpdateModal /></body></html>;
}
