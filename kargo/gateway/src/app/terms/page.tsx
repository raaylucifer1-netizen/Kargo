import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";

export default function TermsOfServicePage() {
  return (
    <main className="min-h-screen p-6 sm:p-10">
      <ThemeToggle />
      <article
        className="mx-auto max-w-3xl rounded-2xl border p-6 sm:p-8 space-y-5 text-sm leading-relaxed"
        style={{ backgroundColor: "var(--kg-panel)", borderColor: "var(--kg-border)" }}
      >
        <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: "var(--kg-border)" }}>
          <div>
            <h1 className="font-mono text-xl font-bold tracking-wider">KARGO — Terms of Service</h1>
            <p className="text-xs" style={{ color: "var(--kg-muted)" }}>Effective Date: December 2026</p>
          </div>
          <Link href="/" className="text-xs text-emerald-500 hover:underline">← Back to Sign in</Link>
        </div>

        <section className="space-y-2">
          <h2 className="font-semibold text-base">1. Authorized Business Use</h2>
          <p style={{ color: "var(--kg-muted)" }}>
            KARGO is a B2B Warehouse Management &amp; Workforce Operations platform. Each Owner is responsible for
            managing their assigned staff accounts, roles (Gate, Supervisor, Manager), and operational approvals.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-base">2. Subscriptions &amp; Seat Limits</h2>
          <p style={{ color: "var(--kg-muted)" }}>
            New workspaces receive a 3-use Free Trial. Continued access is governed by the active subscription tier
            (Tier 1–4), including seat limits, warehouse hub limits, and enabled modules.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-base">3. Account Security &amp; Auditability</h2>
          <p style={{ color: "var(--kg-muted)" }}>
            Owners and Managers must maintain active Two-Factor Authentication (2FA). Stock ledger entries and
            security audit logs are append-only to preserve operational integrity.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-base">4. Availability &amp; Support</h2>
          <p style={{ color: "var(--kg-muted)" }}>
            We aim for high availability and provide self-service organization backups so your warehouse records
            always remain accessible to you.
          </p>
        </section>
      </article>
    </main>
  );
}
