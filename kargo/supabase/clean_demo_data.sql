-- Pre-Launch Full Cleanup Script (Database + Supabase Auth Users)
-- Temporarily disables immutable triggers during cleanup, truncates all tables, clears auth.users, then re-enables triggers.

begin;

alter table if exists stock_ledger disable trigger user;
alter table if exists security_audit_logs disable trigger user;

do $$
declare
  v_tables text[] := array[
    'auth_handoff_codes',
    'security_audit_logs',
    'email_verifications',
    'payment_orders',
    'shift_requests',
    'salary_payments',
    'attendance_logs',
    'employee_payroll_config',
    'stock_boxes',
    'serialized_labels',
    'stock_transfers',
    'stock_ledger',
    'current_stock',
    'warehouse_shelves',
    'staff_invites',
    'materials',
    'categories',
    'owner_subscriptions',
    'warehouses',
    'profiles'
  ];
  v_existing text := '';
  t text;
begin
  foreach t in array v_tables loop
    if to_regclass('public.' || t) is not null then
      if v_existing <> '' then
        v_existing := v_existing || ', ';
      end if;
      v_existing := v_existing || quote_ident(t);
    end if;
  end loop;

  if v_existing <> '' then
    execute 'truncate table ' || v_existing || ' restart identity cascade';
  end if;
end $$;

delete from auth.users;

alter table if exists stock_ledger enable trigger user;
alter table if exists security_audit_logs enable trigger user;

commit;
