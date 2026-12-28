import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.kargo.wms",
  appName: "KARGO",
  webDir: "www",
  server: {
    url: "https://kargospartans.vercel.app",
    cleartext: false,
    allowNavigation: [
      "kargospartans.vercel.app",
      "kargoowner.vercel.app",
      "kargomanager.vercel.app",
      "kargosupervisor.vercel.app",
      "kargogate.vercel.app",
      "*.supabase.co",
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
