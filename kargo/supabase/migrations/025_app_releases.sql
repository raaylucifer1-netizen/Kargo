-- KARGO App Releases & Automated OTA / APK Update Metadata
create table if not exists app_releases (
  id uuid primary key default gen_random_uuid(),
  platform text not null default 'android' check (platform in ('android', 'ios', 'all')),
  version text not null,
  version_code int not null default 1,
  update_type text not null default 'ota' check (update_type in ('ota', 'apk')),
  bundle_url text,
  apk_url text,
  sha256 text,
  release_notes text not null default '',
  force_update boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_app_releases_active on app_releases (platform, is_active, created_at desc);

alter table app_releases enable row level security;
