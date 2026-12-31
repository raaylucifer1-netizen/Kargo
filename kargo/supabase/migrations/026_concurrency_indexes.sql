-- Composite indexes for high-concurrency multi-tenant queries
create index if not exists idx_profiles_owner_role on profiles (owner_id, role);
create index if not exists idx_warehouses_owner on warehouses (owner_id);
create index if not exists idx_attendance_user_date on attendance_logs (user_id, work_date desc);
create index if not exists idx_stock_boxes_wh_status on stock_boxes (warehouse_id, status, gate_at desc);

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'stock_ledger' and column_name = 'created_at') then
    execute 'create index if not exists idx_stock_ledger_wh_created on stock_ledger (warehouse_id, created_at desc)';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'security_audit_logs' and column_name = 'created_at') then
    execute 'create index if not exists idx_security_audit_owner_created on security_audit_logs (owner_id, created_at desc)';
  end if;
end $$;
