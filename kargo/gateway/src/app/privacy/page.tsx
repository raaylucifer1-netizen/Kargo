import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen p-6 sm:p-10">
      <ThemeToggle />
      <article
        className="mx-auto max-w-3xl rounded-2xl border p-6 sm:p-8 space-y-5 text-sm leading-relaxed"
        style={{ backgroundColor: "var(--kg-panel)", borderColor: "var(--kg-border)" }}
      >
        <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: "var(--kg-border)" }}>
          <div>
            <h1 className="font-mono text-xl font-bold tracking-wider">KARGO — Privacy Policy</h1>
            <p className="text-xs" style={{ color: "var(--kg-muted)" }}>Effective Date: December 2026</p>
          </div>
          <Link href="/" className="text-xs text-emerald-500 hover:underline">← Back to Sign in</Link>
        </div>

        <section className="space-y-2">
          <h2 className="font-semibold text-base">1. Data Ownership &amp; Tenant Isolation</h2>
          <p style={{ color: "var(--kg-muted)" }}>
            Each business workspace (Owner ecosystem) owns 100% of its warehouse inventory, serialized labels,
            stock movements, and staff records. Data is strictly isolated per organization ID (`owner_id`) and is
            never shared with, sold to, or visible to other customers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-base">2. Data We Collect</h2>
          <p style={{ color: "var(--kg-muted)" }}>
            We collect only operational data required to run your warehouse and workforce operations: account email,
            role assignment, warehouse hub details, SKU/stock transactions, attendance logs, and security audit logs
            (IP address &amp; timestamps for 2FA and staff changes).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-base">3. Security &amp; Access Controls</h2>
          <p style={{ color: "var(--kg-muted)" }}>
            All traffic is encrypted in transit via TLS. Owner and Manager portals enforce Two-Factor Authentication
            (TOTP 2FA), public auth forms are protected by Cloudflare Turnstile and distributed rate limiting, and
            staff deletion requires Owner password + 2FA authorization.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-base">4. Data Export &amp; Deletion</h2>
          <p style={{ color: "var(--kg-muted)" }}>
            Owners can export a complete JSON/CSV backup of their organization&apos;s data at any time from the
            Owner dashboard or request full workspace deletion.
          </p>
        </section>
      </article>
    </main>
  );
}
