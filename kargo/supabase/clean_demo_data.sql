-- Pre-Launch Full Cleanup Script (Database + Supabase Auth Users)
-- Run ONLY when you are ready to wipe ALL test/demo accounts and start 100% clean before onboarding real clients.
-- Why: Deleting directly from Supabase Auth Dashboard fails with "Database error deleting user"
-- because public tables (stock_ledger, stock_boxes, warehouses, profiles) reference auth.users / profiles.
-- Truncating public tables FIRST inside this transaction lets auth.users delete cleanly with zero FK errors.

begin;

truncate table
  auth_handoff_codes,
  security_audit_logs,
  email_verifications,
  payment_orders,
  shift_requests,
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

-- Now all auth.users can be removed cleanly without foreign-key errors:
delete from auth.users;

commit;
