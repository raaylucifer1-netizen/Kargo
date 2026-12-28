"use client";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, stamp } from "@/lib/api";

interface AuditEntry {
  id: string;
  actor_name: string | null;
  action: string;
  target_label: string | null;
  ip_address: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

const ACTION_COLOR: Record<string, string> = {
  STAFF_CREATED: "border-ok/40 text-ok",
  STAFF_UPDATED: "border-line text-ink",
  STAFF_DELETED: "border-warn/50 text-warn",
  STAFF_DELETE_FAILED: "border-crit/50 text-crit",
  INVITE_CREATED: "border-ok/40 text-ok",
  PLAN_UPGRADED: "border-ok/40 text-ok",
};

export default function SecurityAuditPanel() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    api
      .get<AuditEntry[]>("/api/auth/security-logs")
      .then(setLogs)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="panel space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <ShieldAlert size={16} className="text-ok" /> Security Audit Trail
          </h2>
          <p className="text-xs text-muted">
            Immutable record of staff additions, deletions, failed 2FA/password checks, and plan changes.
          </p>
        </div>
        <button type="button" className="btn min-h-[34px] px-3 text-xs" onClick={load} disabled={loading}>
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="text-xs text-crit">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              {["Time", "Event", "Actor", "Target", "IP Address", "Details"].map((h) => (
                <th key={h} className="th">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-field">
                <td className="td num text-xs text-muted whitespace-nowrap">{stamp(log.created_at)}</td>
                <td className="td">
                  <span className={`num inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${ACTION_COLOR[log.action] ?? "border-line text-muted"}`}>
                    {log.action}
                  </span>
                </td>
                <td className="td text-xs font-medium">{log.actor_name ?? "Owner"}</td>
                <td className="td text-xs">{log.target_label ?? "—"}</td>
                <td className="td num text-xs text-muted">{log.ip_address ?? "—"}</td>
                <td className="td num text-[11px] text-muted">
                  {Object.keys(log.metadata ?? {}).length > 0 ? JSON.stringify(log.metadata) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && logs.length === 0 && (
          <p className="p-3 text-xs text-muted">No security events recorded yet.</p>
        )}
      </div>
    </section>
  );
}
