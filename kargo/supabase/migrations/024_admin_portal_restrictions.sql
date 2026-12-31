-- Allow 'suspended' status and per-portal access restrictions from KARGO Admin Vault
alter table owner_subscriptions drop constraint if exists owner_subscriptions_status_check;
alter table owner_subscriptions add constraint owner_subscriptions_status_check
  check (status in ('trialing', 'active', 'past_due', 'cancelled', 'suspended'));

alter table owner_subscriptions
  add column if not exists restricted_portals text[] not null default '{}';
