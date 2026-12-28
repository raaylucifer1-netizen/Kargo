-- Optional Pre-Launch Cleanup Script
-- Run ONLY when you are ready to wipe all test/demo accounts and start 100% clean before onboarding real clients.
-- WARNING: This deletes all rows from KARGO tables. Keep your schema, triggers, and RLS policies intact.

begin;

truncate table
  auth_handoff_codes,
  security_audit_logs,
  email_verifications,
  payment_orders,
  shift_swap_requests,
  salary_payments,
  attendance_logs,
  employee_payroll_config,
  stock_boxes,
  serialized_labels,
  stock_transfers,
  stock_ledger,
  current_stock,
  warehouse_shelves,
  staff_invites,
  materials,
  categories,
  owner_subscriptions,
  warehouses,
  profiles
restart identity cascade;

-- Note: To also remove test auth users, delete them in Supabase Dashboard -> Authentication -> Users.

commit;
