"use client";
import { Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, stamp } from "@/lib/api";
import type { Role } from "@/types/wms";

interface StaffRow {
  id: string;
  employee_code?: string | null;
  full_name: string;
  email: string | null;
  role: Role;
  last_sign_in_at: string | null;
  warehouses?: { name: string } | null;
}

export default function ManagerEmployeesPanel() {
  const [employees, setEmployees] = useState<StaffRow[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api.get<StaffRow[]>("/api/auth/staff").then(setEmployees).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const shown = employees.filter((e) => {
    if (roleFilter && e.role !== roleFilter) return false;
    if (search && !`${e.employee_code ?? ""} ${e.full_name} ${e.email ?? ""}`.toLowerCase().includes(search.toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <section className="panel space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Users size={16} className="text-ok" /> Warehouse Employees Directory
        </div>
        <input
          className="input sm:ml-auto max-w-xs"
          placeholder="Search ID, name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="input max-w-[160px]" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
          <option value="">All Roles</option>
          <option value="gate">Gate (Level 1)</option>
          <option value="supervisor">Supervisor (Level 2)</option>
          <option value="manager">Manager</option>
        </select>
        <span className="num text-xs text-muted">{shown.length} employees</span>
      </div>

      {error && <p role="alert" className="text-xs text-crit">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              {["Emp ID", "Name", "Login Email", "Role", "Assigned Warehouse", "Last Login"].map((h) => (
                <th key={h} className="th">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((emp) => (
              <tr key={emp.id} className="hover:bg-field">
                <td className="td num text-xs text-ok">{emp.employee_code ?? "—"}</td>
                <td className="td font-medium">{emp.full_name}</td>
                <td className="td num text-xs text-muted">{emp.email ?? "—"}</td>
                <td className="td">
                  <span className="num rounded border border-line bg-field px-2 py-0.5 text-[11px] uppercase">
                    {emp.role}
                  </span>
                </td>
                <td className="td text-xs text-muted">{emp.warehouses?.name ?? "All Sites"}</td>
                <td className="td num text-xs text-muted">{emp.last_sign_in_at ? stamp(emp.last_sign_in_at) : "Never"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="p-3 text-sm text-muted">No matching employees found.</p>}
      </div>
    </section>
  );
}
