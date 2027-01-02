"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { ROLE_HOME, type Role } from "@/types/wms";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    if (typeof window !== "undefined" && window.location.hostname.startsWith("kargoadmin")) {
      router.replace("/super-admin");
      return;
    }
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      let sess = data.session;
      if (!sess) {
        if (!cancelled) router.replace("/login");
        return;
      }
      if ((sess.expires_at ?? 0) * 1000 < Date.now() + 60_000) {
        const { data: ref } = await supabase.auth.refreshSession();
        if (ref.session) sess = ref.session;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", sess.user.id)
        .maybeSingle();
      if (!cancelled) {
        router.replace(profile ? ROLE_HOME[profile.role as Role] : "/login?error=no-profile");
      }
    })().catch(() => {
      if (!cancelled) router.replace("/login");
    });
    return () => { cancelled = true; };
  }, [router]);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-3 bg-canvas">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-ok/25 border-t-ok" />
    </main>
  );
}
