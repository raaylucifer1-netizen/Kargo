-- Super-Admin role, Vault credentials, and Front-Loaded Quarterly Billing (40% Q1 / 35% Q2 / 25% Q3 / 0% Q4)

-- 1. Allow 'super_admin' role in profiles
alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check
  check (role in ('gate', 'supervisor', 'manager', 'owner', 'cashier', 'super_admin'));

-- 2. Extend owner_subscriptions & payment_orders for front-loaded quarterly billing
alter table owner_subscriptions
  add column if not exists billing_cycle text not null default 'monthly'
    check (billing_cycle in ('monthly', 'annual', 'quarterly_annual')),
  add column if not exists installment_stage int not null default 1,
  add column if not exists amount_paid_inr numeric(12,2) not null default 0,
  add column if not exists amount_remaining_inr numeric(12,2) not null default 0,
  add column if not exists next_due_at timestamptz;

alter table payment_orders drop constraint if exists payment_orders_billing_cycle_check;
alter table payment_orders add constraint payment_orders_billing_cycle_check
  check (billing_cycle in ('monthly', 'annual', 'quarterly_annual'));

-- 3. Layer 2 Super-Admin Vault (hashed secondary username + password)
create table if not exists super_admin_vault (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null unique references auth.users(id) on delete cascade,
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table super_admin_vault enable row level security;
