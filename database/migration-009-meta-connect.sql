-- 009 Meta instant connect: OAuth state, pending channels, deletion requests.
alter table channels drop constraint if exists channels_status_check;
alter table channels add constraint channels_status_check check (status in ('not_connected','pending','connected','disconnected','error'));
create unique index if not exists idx_channels_workspace_type on channels(workspace_id,type);
create table if not exists meta_oauth_states (
  state_hash bytea primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  channel text not null check (channel in ('whatsapp','facebook','instagram')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_meta_oauth_states_expiry on meta_oauth_states(expires_at);
alter table meta_oauth_states enable row level security;
drop policy if exists tenant on meta_oauth_states;
create policy tenant on meta_oauth_states using (workspace_id=(select app_workspace_id()) or (select app_is_company_admin())) with check (workspace_id=(select app_workspace_id()) or (select app_is_company_admin()));
create table if not exists data_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  meta_user_id text,
  status text not null default 'received' check (status in ('received','processing','completed','rejected')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table data_deletion_requests enable row level security;
drop policy if exists staff_only on data_deletion_requests;
create policy staff_only on data_deletion_requests using ((select app_is_company_admin())) with check ((select app_is_company_admin()));
grant select,insert,update,delete on meta_oauth_states to climeam_app;
grant select,insert,update on data_deletion_requests to climeam_app;
insert into schema_migrations(name) values ('009_meta_connect.sql') on conflict do nothing;
