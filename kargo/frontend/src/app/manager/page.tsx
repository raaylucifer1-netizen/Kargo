"use client";
import { Camera, PackagePlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import AppShell from "@/components/layout/AppShell";
import KpiCard from "@/components/ui/KpiCard";
import BarcodeScannerModal from "@/components/shared/BarcodeScannerModal";
import LedgerHistoryTable from "@/components/manager/LedgerHistoryTable";
import LiveInventoryTable from "@/components/manager/LiveInventoryTable";
import ManagerEmployeesPanel from "@/components/manager/ManagerEmployeesPanel";
import MaterialModal from "@/components/manager/MaterialModal";
import ProductLookupModal from "@/components/supervisor/ProductLookupModal";
import ReplenishmentPanel from "@/components/manager/ReplenishmentPanel";
import TransfersPanel from "@/components/manager/TransfersPanel";
import { api, query, today } from "@/lib/api";
import { useStock } from "@/lib/useStock";
import type { LedgerPage } from "@/types/wms";

function Operations() {
  const { stock, materials, live, version, reload, error } = useStock();
  const [tab, setTab] = useState<"inventory" | "replenishment" | "transfers" | "ledger" | "employees">("inventory");
  const [modal, setModal] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lookupCode, setLookupCode] = useState<string | null>(null);
  const [counts, setCounts] = useState({ in: 0, out: 0 });

  useEffect(() => {
    const count = (txn_type: string) =>
      api.get<LedgerPage>(`/api/stock/ledger${query({ txn_type, start_date: today(), page_size: 1 })}`).then((p) => p.total);
    Promise.all([count("IN"), count("OUT")]).then(([i, o]) => setCounts({ in: i, out: o })).catch(() => {});
  }, [version]);

  const low = stock.filter((s) => s.is_low_stock).length;
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <KpiCard label="Total active SKUs" value={materials.length} />
        <KpiCard label="Low-stock alerts" value={low} tone={low ? "text-crit" : "text-ink"} />
        <div className="col-span-2 sm:col-span-1">
          <KpiCard label="Today IN / OUT entries" value={<><span className="text-ok">{counts.in}</span> / <span className="text-out">{counts.out}</span></>} />
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-crit">{error}</p>}
      <div data-tour="mgr-tabs" className="flex gap-1.5 overflow-x-auto pb-1">
        {(["inventory", "replenishment", "transfers", "ledger", "employees"] as const).map((t) => (
          <button key={t} className={`btn capitalize text-xs ${tab === t ? "border-ink" : "text-muted"}`} onClick={() => setTab(t)}>
            {t === "employees" ? "Employees List" : t}
          </button>
        ))}
        <button data-tour="mgr-employees-btn" className={`btn ml-auto text-xs ${tab === "employees" ? "border-ok text-ok" : ""}`} onClick={() => setTab("employees")}><Users size={14} /> Employees</button>
        <button data-tour="mgr-scan-btn" className="btn text-xs" onClick={() => setScanning(true)}><Camera size={14} /> Scan</button>
        <button data-tour="mgr-materials-btn" className="btn text-xs" onClick={() => setModal(true)}><PackagePlus size={14} /> Materials</button>
      </div>
      {tab === "inventory" && <LiveInventoryTable rows={stock} live={live} />}
      <ReplenishmentPanel version={version} onDispatched={reload} showTable={tab === "replenishment"} />
      {tab === "transfers" && <TransfersPanel materials={materials} onChanged={reload} />}
      {tab === "ledger" && <LedgerHistoryTable materials={materials} version={version} />}
      {tab === "employees" && <ManagerEmployeesPanel />}
      {modal && <MaterialModal materials={materials} onClose={() => setModal(false)} onSaved={reload} />}
      {scanning && (
        <BarcodeScannerModal
          onDetected={(code) => { setScanning(false); setLookupCode(code); }}
          onClose={() => setScanning(false)}
        />
      )}
      {lookupCode && (
        <ProductLookupModal
          code={lookupCode}
          materials={materials}
          onClose={() => setLookupCode(null)}
        />
      )}
    </>
  );
}

export default function ManagerPage() {
  return <AppShell title="Operations"><Operations /></AppShell>;
}
