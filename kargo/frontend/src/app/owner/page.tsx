"use client";
import { Building2, Download, SlidersHorizontal, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import AppShell, { useSession } from "@/components/layout/AppShell";
import DeadStockPanel from "@/components/owner/DeadStockPanel";
import LocationsModal from "@/components/owner/LocationsModal";
import OwnerAnalyticsPanel from "@/components/owner/OwnerAnalyticsPanel";
import OwnerEmployeesPanel from "@/components/owner/OwnerEmployeesPanel";
import SecurityAuditPanel from "@/components/owner/SecurityAuditPanel";
import StaffModal from "@/components/owner/StaffModal";
import StockAdjustmentModal from "@/components/owner/StockAdjustmentModal";
import LedgerHistoryTable from "@/components/manager/LedgerHistoryTable";
import TransfersPanel from "@/components/manager/TransfersPanel";
import { api, today } from "@/lib/api";
import { useStock } from "@/lib/useStock";

type Tab = "overview" | "employees" | "transfers" | "audit" | "security";

function Control() {
  const { warehouses: allLocations } = useSession();
  const warehouses = allLocations.filter((w) => w.location_type !== "store");
  const [tab, setTab] = useState<Tab>("overview");
  const [warehouseId, setWarehouse] = useState("");
  const [modal, setModal] = useState(false);
  const [locModal, setLocModal] = useState(false);
  const [staffModal, setStaffModal] = useState(false);
  const [empVersion, setEmpVersion] = useState(0);
  const { stock, materials, version, reload, error } = useStock(warehouseId || undefined);

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select className="input sm:max-w-xs" value={warehouseId} onChange={(e) => setWarehouse(e.target.value)} aria-label="Warehouse">
          <option value="">All Warehouses</option>
          {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.location}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex sm:flex-wrap">
          <button data-tour="owner-employees-btn" className={`btn text-xs sm:text-sm ${tab === "employees" ? "border-ok text-ok" : ""}`} onClick={() => setTab("employees")}><Users size={15} /> Employees List</button>
          <button data-tour="owner-add-staff-btn" className="btn text-xs sm:text-sm" onClick={() => setStaffModal(true)}><UserPlus size={15} /> Add Staff</button>
          <button data-tour="owner-hubs-btn" className="btn text-xs sm:text-sm" onClick={() => setLocModal(true)}><Building2 size={15} /> Hubs</button>
          <button data-tour="owner-adjust-btn" className="btn border-warn text-warn text-xs sm:text-sm" onClick={() => setModal(true)}><SlidersHorizontal size={15} /> Adjust</button>
          <button
            data-tour="owner-backup-btn"
            className="btn border-ok/50 text-ok text-xs sm:text-sm"
            onClick={() => api.download("/api/auth/export-backup", `kargo-backup-${today()}.json`)}
            title="Download full organization backup (JSON)"
          >
            <Download size={15} /> Backup
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {([
          ["overview", "Overview & Profit"],
          ["employees", "Employees List"],
          ["transfers", "Transfers"],
          ["audit", "Activity Log"],
          ["security", "Security Log"],
        ] as const).map(([key, label]) => (
          <button key={key} className={`btn ${tab === key ? "border-ink" : "text-muted"}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="text-sm text-crit">{error}</p>}

      {tab === "overview" && (
        <div className="space-y-4">
          <OwnerAnalyticsPanel warehouseId={warehouseId || undefined} version={version} />
          <DeadStockPanel warehouseId={warehouseId || undefined} version={version} />
        </div>
      )}
      {tab === "employees" && (
        <OwnerEmployeesPanel
          key={empVersion}
          locations={warehouses}
          warehouseFilter={warehouseId || undefined}
          onAddClick={() => setStaffModal(true)}
        />
      )}
      {tab === "transfers" && <TransfersPanel materials={materials} onChanged={reload} />}
      {tab === "audit" && <LedgerHistoryTable materials={materials} warehouseId={warehouseId || undefined} version={version} />}
      {tab === "security" && <SecurityAuditPanel />}

      {locModal && (
        <LocationsModal locations={warehouses} onClose={() => setLocModal(false)} onCreated={() => window.location.reload()} />
      )}
      {staffModal && (
        <StaffModal
          locations={warehouses}
          onClose={() => { setStaffModal(false); setEmpVersion((v) => v + 1); }}
        />
      )}
      {modal && (
        <StockAdjustmentModal warehouses={warehouses} materials={materials} stock={stock}
          initialWarehouse={warehouseId || undefined} onClose={() => setModal(false)} onSaved={reload} />
      )}
    </>
  );
}

export default function OwnerPage() {
  return <AppShell title="Activity Log"><Control /></AppShell>;
}
