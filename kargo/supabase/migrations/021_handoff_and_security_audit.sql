-- 1. Short-lived one-time handoff codes (replaces tokens in browser URL hash)
create table if not exists auth_handoff_codes (
  code text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_handoff_expires on auth_handoff_codes (expires_at);
alter table auth_handoff_codes enable row level security;

-- 2. Immutable Security Audit Trail per Owner ecosystem
create table if not exists security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  actor_id uuid references profiles(id) on delete set null,
  actor_name text,
  action text not null,
  target_id text,
  target_label text,
  ip_address text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_security_audit_owner on security_audit_logs (owner_id, created_at desc);

create or replace function forbid_security_audit_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'security_audit_logs is append-only';
end;
$$;

drop trigger if exists trg_security_audit_no_update on security_audit_logs;
create trigger trg_security_audit_no_update
  before update on security_audit_logs
  for each row execute function forbid_security_audit_mutation();

drop trigger if exists trg_security_audit_no_delete on security_audit_logs;
create trigger trg_security_audit_no_delete
  before delete on security_audit_logs
  for each row execute function forbid_security_audit_mutation();

alter table security_audit_logs enable row level security;

drop policy if exists owner_read_security_audit on security_audit_logs;
create policy owner_read_security_audit on security_audit_logs
  for select using (owner_id = auth.uid());
