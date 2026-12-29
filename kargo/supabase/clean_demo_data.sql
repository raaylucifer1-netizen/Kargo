-- Pre-Launch Full Cleanup Script (Database + Supabase Auth Users)
-- Safely skips any optional table that has not been migrated yet.

begin;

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

commit;
