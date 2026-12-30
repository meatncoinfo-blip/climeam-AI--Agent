-- Climeam AI Agent & CRM 0.5.1
-- One-time Supabase SQL Editor migration for a fresh project.
-- Target verified by parent: climeam-ai-agent, ref omfbfzliwmkguhdbuwtc, Singapore, Healthy, no migrations yet.
-- Run once in Supabase Dashboard > SQL Editor as the project owner/postgres role.
-- This file creates 66 application tables plus schema_migrations, applies migrations 002-007,
-- loads plan rows only, and records migrations 001-007. It does not load demo workspaces.
--
-- IMPORTANT climeam_app password handling:
-- This migration creates climeam_app as NOLOGIN with no password, so no secret is stored in this file.
-- Grants and row-level-security policies can be created for a NOLOGIN role.
-- Before backend deployment, the owner must set a strong password through a secure channel, for example
-- in Supabase SQL Editor only (do not commit the real value):
--   alter role climeam_app with login password 'REPLACE_WITH_STRONG_PASSWORD_FROM_PASSWORD_MANAGER';
-- Then store the resulting limited DATABASE_URL only in Cloudflare secrets / server secret storage.
-- Never use the Supabase owner/postgres connection string in the API. The API refuses powerful roles.
-- Verify custom-role login through the chosen Supabase direct/pooler connection before production use.
--
-- Safety guard: this script stops if it looks already applied or if public.plans already exists.
-- Whole migration is one transaction: on error, changes roll back.

begin;

do $$
begin
  if to_regclass('public.plans') is not null then
    raise exception 'Stop: public.plans already exists. This one-time 0.5.1 migration may already be applied.';
  end if;
  if to_regclass('public.schema_migrations') is not null then
    raise exception 'Stop: public.schema_migrations already exists. Check applied migrations before running.';
  end if;
end $$;

create table schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'climeam_app') then
    create role climeam_app nologin nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  else
    alter role climeam_app nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  end if;
end $$;

-- ===== database/schema.sql (migration 001) =====
-- Climeam AI Agent + CRM database schema (Postgres)
-- Starter schema for developer review. Run migrations in order in production.
-- Rule: every client-owned table has workspace_id. API must always filter by workspace_id.
create extension if not exists pgcrypto with schema public;
create extension if not exists pg_trgm with schema public;
create extension if not exists citext with schema public;

create table plans (
  id uuid primary key default gen_random_uuid(),
  key text unique not null check (key in ('starter','growth','pro')),
  name text not null,
  price_usd_monthly numeric(10,2) not null,
  conversations_per_month int not null,
  crm_level text not null check (crm_level in ('simple','standard','advanced')),
  team_seats int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table users (
  id uuid primary key default gen_random_uuid(),
  email citext unique not null,
  password_hash text,
  full_name text,
  is_company_admin boolean not null default false,
  email_verified_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table workspaces (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  industry text,
  country text,
  subdomain text unique not null,
  custom_domain text unique,
  logo_url text,
  brand_colour text,
  status text not null default 'trial' check (status in ('trial','active','past_due','paused','cancelled')),
  plan_key text not null references plans(key),
  auto_reply_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table team_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('owner','admin','agent','viewer')),
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  plan_key text not null references plans(key),
  status text not null check (status in ('trialing','active','past_due','cancelled','paused')),
  provider text check (provider in ('stripe','bkash','nagad','local_gateway','manual')),
  provider_customer_id text,
  provider_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  next_billing_date timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table service_access (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  service_key text not null,
  allowed boolean not null,
  source text not null default 'admin_override' check (source in ('plan','admin_override','add_on')),
  changed_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, service_key)
);
create table usage_ledger (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  period_start timestamptz not null,
  period_end timestamptz not null,
  conversation_limit int not null,
  conversations_used int not null default 0,
  ai_replies_used int not null default 0,
  wallet_balance_usd numeric(12,4) not null default 0,
  daily_average numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  type text not null check (type in ('top_up','whatsapp_charge','marketing_charge','refund','adjustment')),
  amount_usd numeric(12,4) not null,
  balance_after_usd numeric(12,4),
  reference text,
  created_at timestamptz not null default now()
);
create table channels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  type text not null check (type in ('whatsapp','facebook','instagram','website','tiktok','telegram','email')),
  external_id text,
  display_name text,
  status text not null default 'not_connected' check (status in ('not_connected','connected','disconnected','error')),
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, type, external_id)
);
create table contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text,
  phone text,
  email text,
  channel text,
  stage text not null default 'new',
  assigned_to uuid references users(id),
  notes text,
  custom_fields jsonb not null default '{}'::jsonb,
  last_contact_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  colour text,
  unique (workspace_id, name)
);
create table contact_tags (
  contact_id uuid not null references contacts(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (contact_id, tag_id)
);
create table groups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  rules jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  channel_id uuid references channels(id) on delete set null,
  channel text not null,
  status text not null default 'open' check (status in ('open','ai_handled','needs_human','resolved','paused')),
  ai_paused boolean not null default false,
  ai_replies_count int not null default 0,
  counted_conversations int not null default 0,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('customer','ai','human','system')),
  body text,
  media_url text,
  provider_message_id text,
  ai_decision text,
  ai_confidence numeric(5,4),
  created_at timestamptz not null default now()
);
create table pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  position int not null,
  unique (workspace_id, position)
);
create table deals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  stage_id uuid references pipeline_stages(id) on delete set null,
  title text not null,
  value numeric(12,2),
  currency text default 'USD',
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  assigned_to uuid references users(id),
  title text not null,
  due_at timestamptz,
  status text not null default 'open' check (status in ('open','done','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table products_services (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  description text,
  price numeric(12,2),
  currency text default 'USD',
  stock_status text,
  image_url text,
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table faqs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  question text not null,
  answer text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null,
  source_type text check (source_type in ('upload','paste','website','price_list')),
  file_url text,
  extracted_text text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table bookings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  service_name text,
  staff_name text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  status text not null default 'confirmed' check (status in ('confirmed','rescheduled','cancelled','completed','no_show')),
  source_channel text,
  external_calendar_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  source_channel text,
  external_order_id text,
  status text not null default 'pending',
  subtotal numeric(12,2) not null default 0,
  delivery_charge numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  currency text default 'USD',
  payment_status text default 'unpaid',
  delivery_address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products_services(id) on delete set null,
  name text not null,
  quantity numeric(10,3) not null default 1,
  unit_price numeric(12,2) not null default 0
);
create table automations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  trigger_type text not null,
  config jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table chatbot_flows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  definition jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table message_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  channel text not null,
  name text not null,
  body text not null,
  approval_status text default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  channel text not null,
  template_id uuid references message_templates(id) on delete set null,
  audience_rules jsonb not null default '{}'::jsonb,
  status text not null default 'draft',
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  subscription_id uuid references subscriptions(id) on delete set null,
  amount numeric(12,2) not null,
  currency text default 'USD',
  status text not null default 'open',
  provider_invoice_id text,
  issued_at timestamptz,
  due_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create table payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  invoice_id uuid references invoices(id) on delete set null,
  provider text,
  provider_payment_id text,
  amount numeric(12,2) not null,
  currency text default 'USD',
  status text not null,
  created_at timestamptz not null default now()
);
create table integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  type text not null check (type in ('woocommerce','shopify','custom_ecommerce','google_calendar','courier','payment','api','webhook')),
  status text not null default 'not_connected',
  config jsonb not null default '{}'::jsonb,
  secret_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  subject text not null,
  body text,
  status text not null default 'open',
  priority text default 'normal',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table alerts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces(id) on delete cascade,
  type text not null,
  message text not null,
  severity text default 'info',
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces(id) on delete set null,
  actor_user_id uuid references users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  ip_address inet,
  created_at timestamptz not null default now()
);
create index idx_workspaces_status on workspaces(status);
create index idx_team_members_workspace on team_members(workspace_id);
create index idx_subscriptions_workspace on subscriptions(workspace_id);
create index idx_service_access_workspace on service_access(workspace_id);
create index idx_usage_workspace_period on usage_ledger(workspace_id, period_start, period_end);
create index idx_contacts_workspace_stage on contacts(workspace_id, stage);
create index idx_contacts_workspace_phone on contacts(workspace_id, phone);
create index idx_conversations_workspace_status on conversations(workspace_id, status, last_message_at desc);
create index idx_messages_conversation_created on messages(conversation_id, created_at);
create index idx_bookings_workspace_starts on bookings(workspace_id, starts_at);
create index idx_orders_workspace_created on orders(workspace_id, created_at desc);
create index idx_tasks_workspace_due on tasks(workspace_id, status, due_at);
create index idx_audit_workspace_created on audit_logs(workspace_id, created_at desc);
create index idx_alerts_workspace_resolved on alerts(workspace_id, resolved_at);

-- ===== database/migrations/002_security_and_accounts.sql =====
-- 002: real accounts, saved preferences, languages, and database-level client separation.
-- Adds only. No table, column or row is removed. The runner applies it in one transaction,
-- so if existing data breaks a new rule, nothing changes and the error names the rule.

-- ---------- Accounts and sessions ----------
alter table users add column if not exists mfa_secret_enc text;
alter table users add column if not exists mfa_enabled_at timestamptz;
alter table users add column if not exists mfa_last_step bigint;
alter table users add column if not exists password_changed_at timestamptz;
alter table users add column if not exists disabled_at timestamptz;

create table sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea unique not null,               -- SHA-256 of the cookie. The cookie itself is never stored.
  user_id uuid not null references users(id) on delete cascade,
  workspace_id uuid references workspaces(id) on delete set null,
  mfa_pending boolean not null default false,
  mfa_verified_at timestamptz,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index idx_sessions_user on sessions(user_id);
create index idx_sessions_expires on sessions(expires_at);

create table recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  code_hash bytea not null,
  used_at timestamptz,
  unique (user_id, code_hash)
);

create table auth_attempts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('login','mfa','register','token')),
  email_key bytea,                                -- SHA-256 of the email, so failed logins do not store addresses
  ip_address inet,
  succeeded boolean not null default false,
  created_at timestamptz not null default now()
);
create index idx_auth_attempts_email on auth_attempts(kind, email_key, created_at desc);
create index idx_auth_attempts_ip on auth_attempts(kind, ip_address, created_at desc);

create table one_time_links (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea unique not null,
  kind text not null check (kind in ('invite','password_reset')),
  user_id uuid references users(id) on delete cascade,
  workspace_id uuid references workspaces(id) on delete cascade,
  email citext,
  role text check (role in ('admin','agent','viewer')),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  check ((kind='invite' and workspace_id is not null and email is not null and role is not null)
      or (kind='password_reset' and user_id is not null))
);
create index idx_one_time_links_workspace on one_time_links(workspace_id) where used_at is null;

create table user_preferences (
  user_id uuid primary key references users(id) on delete cascade,
  language text not null default 'en',
  palette text not null default 'climeam',
  color_mode text not null default 'system' check (color_mode in ('light','dark','system')),
  timezone text,
  notifications jsonb not null default '{}'::jsonb,
  dashboard jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- Languages managed by company admins ----------
create table languages (
  code text primary key check (code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  enabled boolean not null default true,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table translations (
  language_code text not null references languages(code) on delete cascade,
  source text not null,
  target text not null,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (language_code, source)
);

-- ---------- CRM additions ----------
create table contact_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null,
  author_id uuid references users(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);
create index idx_contact_notes_contact on contact_notes(workspace_id, contact_id, created_at desc);
create index idx_contacts_workspace_created on contacts(workspace_id, created_at desc);
create index idx_conversations_contact on conversations(contact_id);
create index idx_deals_workspace on deals(workspace_id);
create index idx_tasks_contact on tasks(contact_id);
create index idx_bookings_contact on bookings(contact_id);
create index idx_orders_contact on orders(contact_id);
create index idx_order_items_order on order_items(order_id);
create index idx_contact_tags_tag on contact_tags(tag_id);
create index idx_team_members_user on team_members(user_id);

-- The two link tables had no workspace_id. Add it, fill it from the parent, then require it.
alter table contact_tags add column workspace_id uuid;
update contact_tags ct set workspace_id = c.workspace_id from contacts c where c.id = ct.contact_id;
alter table order_items add column workspace_id uuid;
update order_items oi set workspace_id = o.workspace_id from orders o where o.id = oi.order_id;

create function fill_child_workspace() returns trigger language plpgsql as $$
begin
  if new.workspace_id is null then
    if tg_table_name = 'contact_tags' then
      select workspace_id into new.workspace_id from contacts where id = new.contact_id;
    else
      select workspace_id into new.workspace_id from orders where id = new.order_id;
    end if;
  end if;
  return new;
end $$;
create trigger contact_tags_workspace before insert on contact_tags for each row execute function fill_child_workspace();
create trigger order_items_workspace before insert on order_items for each row execute function fill_child_workspace();
alter table contact_tags alter column workspace_id set not null;
alter table order_items alter column workspace_id set not null;

-- ---------- A record can only link to records of the same client ----------
alter table contacts add constraint contacts_ws_id unique (workspace_id, id);
alter table channels add constraint channels_ws_id unique (workspace_id, id);
alter table conversations add constraint conversations_ws_id unique (workspace_id, id);
alter table pipeline_stages add constraint pipeline_stages_ws_id unique (workspace_id, id);
alter table tags add constraint tags_ws_id unique (workspace_id, id);
alter table orders add constraint orders_ws_id unique (workspace_id, id);
alter table products_services add constraint products_services_ws_id unique (workspace_id, id);
alter table message_templates add constraint message_templates_ws_id unique (workspace_id, id);
alter table subscriptions add constraint subscriptions_ws_id unique (workspace_id, id);
alter table invoices add constraint invoices_ws_id unique (workspace_id, id);

alter table conversations add constraint conversations_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete set null (contact_id);
alter table conversations add constraint conversations_channel_same_ws foreign key (workspace_id, channel_id) references channels(workspace_id, id) on delete set null (channel_id);
alter table messages add constraint messages_conversation_same_ws foreign key (workspace_id, conversation_id) references conversations(workspace_id, id) on delete cascade;
alter table deals add constraint deals_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete set null (contact_id);
alter table deals add constraint deals_stage_same_ws foreign key (workspace_id, stage_id) references pipeline_stages(workspace_id, id) on delete set null (stage_id);
alter table tasks add constraint tasks_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete set null (contact_id);
alter table bookings add constraint bookings_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete set null (contact_id);
alter table orders add constraint orders_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete set null (contact_id);
alter table campaigns add constraint campaigns_template_same_ws foreign key (workspace_id, template_id) references message_templates(workspace_id, id) on delete set null (template_id);
alter table invoices add constraint invoices_subscription_same_ws foreign key (workspace_id, subscription_id) references subscriptions(workspace_id, id) on delete set null (subscription_id);
alter table payments add constraint payments_invoice_same_ws foreign key (workspace_id, invoice_id) references invoices(workspace_id, id) on delete set null (invoice_id);
alter table contact_notes add constraint contact_notes_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete cascade;
alter table contact_tags add constraint contact_tags_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete cascade;
alter table contact_tags add constraint contact_tags_tag_same_ws foreign key (workspace_id, tag_id) references tags(workspace_id, id) on delete cascade;
alter table order_items add constraint order_items_order_same_ws foreign key (workspace_id, order_id) references orders(workspace_id, id) on delete cascade;
alter table order_items add constraint order_items_product_same_ws foreign key (workspace_id, product_id) references products_services(workspace_id, id) on delete set null (product_id);
-- Work can only be assigned to a member of that client's team.
alter table contacts add constraint contacts_assignee_is_member foreign key (workspace_id, assigned_to) references team_members(workspace_id, user_id) on delete set null (assigned_to);
alter table tasks add constraint tasks_assignee_is_member foreign key (workspace_id, assigned_to) references team_members(workspace_id, user_id) on delete set null (assigned_to);

-- ---------- updated_at stays correct without help from the code ----------
create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
do $$ declare t text; begin
  for t in select c.table_name from information_schema.columns c
           join information_schema.tables b using (table_schema, table_name)
           where c.table_schema='public' and c.column_name='updated_at' and b.table_type='BASE TABLE' loop
    execute format('create trigger %I before update on %I for each row execute function touch_updated_at()', t||'_touch', t);
  end loop;
end $$;

-- ---------- Row level security ----------
-- The API sets these values inside each transaction. With no value set, every client table reads as empty.
create function app_workspace_id() returns uuid language sql stable as
  $$ select nullif(current_setting('app.workspace_id', true), '')::uuid $$;
create function app_user_id() returns uuid language sql stable as
  $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create function app_is_company_admin() returns boolean language sql stable as
  $$ select coalesce(current_setting('app.company_admin', true), '') = 'on' $$;

do $$ declare t text; begin
  for t in select c.table_name from information_schema.columns c
           join information_schema.tables b using (table_schema, table_name)
           where c.table_schema='public' and c.column_name='workspace_id' and b.table_type='BASE TABLE'
             and c.table_name not in ('sessions','one_time_links','audit_logs','team_members') loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I using (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()))
      with check (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()))', t);
  end loop;
end $$;

alter table workspaces enable row level security;
create policy tenant on workspaces
  using (id = (select app_workspace_id()) or (select app_is_company_admin())
      or id in (select workspace_id from team_members where user_id = (select app_user_id())))
  with check (id = (select app_workspace_id()) or (select app_is_company_admin()));

-- A user may read their own memberships before a workspace is chosen. Changes need the workspace.
alter table team_members enable row level security;
create policy tenant on team_members
  using (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()))
  with check (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()));
create policy own_memberships on team_members for select using (user_id = (select app_user_id()));

-- Audit log: anyone's action can be added, only admins and the client itself can read, nobody can change it.
alter table audit_logs enable row level security;
create policy audit_insert on audit_logs for insert with check (true);
create policy audit_read on audit_logs for select
  using (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()));

-- ===== database/migrations/003_app_role_grants.sql =====
-- 003: rights of the login that the API uses (climeam_app). It owns nothing and cannot skip row level security.
-- database/migrate.js creates the role first and sets its password from APP_DB_PASSWORD.
grant usage on schema public to climeam_app;
grant select, insert, update, delete on all tables in schema public to climeam_app;
grant usage, select on all sequences in schema public to climeam_app;
revoke insert, update, delete on plans from climeam_app;
revoke update, delete on audit_logs from climeam_app;
revoke delete on users, workspaces, invoices, payments, wallet_transactions, usage_ledger from climeam_app;
revoke all on schema_migrations from climeam_app;

-- ===== database/migrations/004_live_backend.sql =====
-- 004: live website chat, AI connection, credits, bookings, orders, customer invoices, ERP/CRM links, Climeam billing.
-- Adds only. No table, column or row is removed. Secret values are stored encrypted (AES-256-GCM) by the API.

-- ---------- What Climeam can set for one customer ----------
alter table workspaces add column if not exists currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$');
alter table workspaces add column if not exists timezone text not null default 'UTC';
alter table workspaces add column if not exists team_seats_override int check (team_seats_override between 1 and 1000);
alter table workspaces add column if not exists crm_level_override text check (crm_level_override in ('simple','standard','advanced'));
alter table workspaces add column if not exists admin_note text;

-- ---------- What the AI agent knows ----------
create table agent_profiles (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  agent_name text not null default 'Assistant',
  tone text not null default 'friendly' check (tone in ('friendly','short','warm')),
  greeting text not null default 'Hello. How can we help you today?',
  about text not null default '',
  address text not null default '',
  phone text not null default '',
  delivery_info text not null default '',
  delivery_fee numeric(12,2) not null default 0 check (delivery_fee >= 0),
  free_delivery_over numeric(12,2) check (free_delivery_over >= 0),
  payment_info text not null default '',
  extra_rules text not null default '',
  handover_rule text not null default 'complaints' check (handover_rule in ('complaints','complaints_price')),
  health_rules boolean not null default false,      -- clinic: general questions and booking only, never medical advice
  hours jsonb not null default '{"mon":["09:00","18:00"],"tue":["09:00","18:00"],"wed":["09:00","18:00"],"thu":["09:00","18:00"],"fri":["09:00","18:00"]}'::jsonb,
  slot_minutes int not null default 30 check (slot_minutes between 5 and 480),
  slot_capacity int not null default 1 check (slot_capacity between 1 and 500),
  ai_model text not null default 'claude-haiku-5-5',
  ai_monthly_limit_usd numeric(10,2) not null default 5 check (ai_monthly_limit_usd >= 0),
  use_own_key boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table products_services add column if not exists kind text not null default 'service' check (kind in ('service','product'));
alter table products_services add column if not exists duration_minutes int;
alter table products_services add column if not exists unit text;
alter table products_services add column if not exists active boolean not null default true;

-- ---------- Website chat ----------
create table chat_widgets (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  public_key text unique not null,                  -- names the widget in the page code. It is not a secret.
  enabled boolean not null default true,
  allowed_origins text[] not null default '{}',     -- the only websites that may show this chat
  title text not null default 'Chat with us',
  colour text not null default '#2860F5' check (colour ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table chat_visitors (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  conversation_id uuid not null,
  token_hash bytea unique not null,
  origin text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  constraint chat_visitors_conversation_same_ws foreign key (workspace_id, conversation_id) references conversations(workspace_id, id) on delete cascade
);
alter table conversations add column if not exists external_user_id text;   -- the person's id on WhatsApp, Messenger or Instagram
alter table conversations add column if not exists state jsonb not null default '{}'::jsonb;
alter table conversations add column if not exists human_reason text;
create unique index if not exists conversations_external_user on conversations(workspace_id, channel, external_user_id) where external_user_id is not null;
alter table messages add column if not exists author_id uuid references users(id) on delete set null;
alter table messages add column if not exists delivery text check (delivery in ('sent','failed','not_connected'));
create unique index if not exists messages_provider_id on messages(workspace_id, provider_message_id) where provider_message_id is not null;

-- One row is one 24-hour window. counted = 1 for up to 10 AI replies, 2 for up to 20, and so on.
create table conversation_windows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  conversation_id uuid not null,
  contact_id uuid,
  channel text not null,
  started_at timestamptz not null default now(),
  ai_replies int not null default 0,
  counted int not null default 0,
  constraint windows_conversation_same_ws foreign key (workspace_id, conversation_id) references conversations(workspace_id, id) on delete cascade,
  constraint windows_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete set null (contact_id)
);
create index idx_windows_lookup on conversation_windows(workspace_id, conversation_id, started_at desc);
create index idx_windows_contact on conversation_windows(workspace_id, contact_id, started_at desc);
alter table contacts add column if not exists opt_in_at timestamptz;
alter table contacts add column if not exists opted_out_at timestamptz;
alter table contacts add column if not exists address text;

create table ai_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  conversation_id uuid,
  provider text not null,
  model text not null,
  input_tokens int not null default 0,
  cached_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12,6) not null default 0,
  own_key boolean not null default false,           -- true: the client pays the provider, so this is not a Climeam cost
  created_at timestamptz not null default now()
);
create index idx_ai_usage_month on ai_usage(workspace_id, created_at);

-- ---------- Secrets ----------
create table workspace_secrets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  value_enc text not null,
  hint text not null,                               -- the last 4 characters, the only part ever shown again
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);
create table platform_secrets (
  name text primary key,
  value_enc text not null,
  hint text not null,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------- Bookings and orders ----------
alter table bookings add column if not exists notes text;
alter table bookings add column if not exists reference text;
alter table bookings add column if not exists party_size int;
alter table bookings add column if not exists reminder_at timestamptz;
alter table bookings add constraint bookings_ws_id unique (workspace_id, id);
alter table orders add column if not exists reference text;
alter table orders add column if not exists discount numeric(12,2) not null default 0;
alter table orders add column if not exists tax numeric(12,2) not null default 0;
alter table orders add column if not exists notes text;
alter table orders add column if not exists payment_method text;
alter table orders add column if not exists cod_confirmed_at timestamptz;
create table counters (                             -- one number line per workspace and kind, so numbers never repeat
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('invoice','order','booking')),
  next_value int not null default 1001,
  primary key (workspace_id, kind)
);

-- ---------- Invoices a client sends to its own customers ----------
create table invoice_settings (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  prefix text not null default 'INV',
  auto_from_order boolean not null default true,
  tax_label text not null default 'VAT' check (tax_label in ('VAT','GST','Tax')),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  due_days int not null default 7 check (due_days between 0 and 365),
  business_address text not null default '',
  tax_id text not null default '',
  footer text not null default 'Thank you for your business.',
  updated_at timestamptz not null default now()
);
create table customer_invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  number text not null,
  contact_id uuid,
  order_id uuid,
  booking_id uuid,
  customer_name text not null,
  phone text, email text, address text,
  currency text not null default 'USD',
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0 check (discount >= 0),
  tax_label text not null default 'VAT',
  tax_rate numeric(5,2) not null default 0,
  tax_amount numeric(12,2) not null default 0,
  delivery_charge numeric(12,2) not null default 0 check (delivery_charge >= 0),
  total numeric(12,2) not null default 0 check (total >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  status text not null default 'draft' check (status in ('draft','sent','partially_paid','paid','cancelled','refunded')), -- "overdue" is worked out from the due date
  issue_date date not null default current_date,
  due_date date not null default current_date,
  notes text,
  sent_at timestamptz,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, number),
  unique (workspace_id, id),
  constraint customer_invoices_contact_same_ws foreign key (workspace_id, contact_id) references contacts(workspace_id, id) on delete set null (contact_id),
  constraint customer_invoices_order_same_ws foreign key (workspace_id, order_id) references orders(workspace_id, id) on delete set null (order_id),
  constraint customer_invoices_booking_same_ws foreign key (workspace_id, booking_id) references bookings(workspace_id, id) on delete set null (booking_id)
);
create unique index customer_invoices_one_per_order on customer_invoices(workspace_id, order_id) where order_id is not null and status <> 'cancelled';
create index idx_customer_invoices_list on customer_invoices(workspace_id, created_at desc);
create table customer_invoice_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  invoice_id uuid not null,
  position int not null default 0,
  name text not null,
  quantity numeric(10,3) not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  constraint customer_invoice_items_same_ws foreign key (workspace_id, invoice_id) references customer_invoices(workspace_id, id) on delete cascade
);
create index idx_customer_invoice_items on customer_invoice_items(workspace_id, invoice_id, position);
create table customer_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  invoice_id uuid not null,
  amount numeric(12,2) not null check (amount <> 0),  -- a refund is a negative amount
  method text not null default 'cash',
  note text,
  recorded_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint customer_invoice_payments_same_ws foreign key (workspace_id, invoice_id) references customer_invoices(workspace_id, id) on delete cascade
);
create index idx_customer_invoice_payments on customer_invoice_payments(workspace_id, invoice_id);

-- ---------- ERP and CRM links ----------
create table erp_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  system text not null check (system in ('hubspot','salesforce','zoho','gohighlevel','odoo','erpnext','sap','custom')),
  label text not null,
  direction text not null default 'to_erp' check (direction in ('to_erp','from_erp','two_way')),
  base_url text,
  settings jsonb not null default '{}'::jsonb,      -- not secret: database name, user name, location id
  field_map jsonb not null default '{}'::jsonb,
  objects text[] not null default '{contacts}',
  status text not null default 'not_tested' check (status in ('not_tested','connected','error','disconnected')),
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, system)
);
create table erp_links (                            -- remembers which record is which on the other side
  workspace_id uuid not null references workspaces(id) on delete cascade,
  connection_id uuid not null,
  object text not null,
  local_id uuid not null,
  external_id text not null,
  synced_hash text,
  synced_at timestamptz not null default now(),
  primary key (connection_id, object, local_id),
  constraint erp_links_same_ws foreign key (workspace_id, connection_id) references erp_connections(workspace_id, id) on delete cascade
);
create index idx_erp_links_external on erp_links(connection_id, object, external_id);
create table erp_sync_log (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  connection_id uuid not null,
  direction text not null check (direction in ('out','in','test')),
  object text,
  ok boolean not null,
  records int not null default 0,
  message text,
  created_at timestamptz not null default now(),
  constraint erp_sync_log_same_ws foreign key (workspace_id, connection_id) references erp_connections(workspace_id, id) on delete cascade
);
create index idx_erp_sync_log on erp_sync_log(workspace_id, connection_id, created_at desc);

-- ---------- Climeam billing its clients ----------
create table coupons (
  code text primary key check (code ~ '^[A-Z0-9_-]{3,30}$'),
  percent_off numeric(5,2) not null check (percent_off > 0 and percent_off <= 100),
  active boolean not null default true,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table billing_profiles (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  company_name text not null default '',
  billing_email text not null default '',
  address text not null default '',
  tax_id text not null default '',
  payment_method_status text not null default 'none' check (payment_method_status in ('none','manual','card_on_file')),
  auto_billing boolean not null default true,
  auto_top_up boolean not null default false,
  top_up_max_packs int not null default 1 check (top_up_max_packs between 1 and 20),
  coupon_code text references coupons(code) on delete set null,
  updated_at timestamptz not null default now()
);
alter table invoices add column if not exists number text;
alter table invoices add column if not exists kind text not null default 'subscription' check (kind in ('subscription','credit_pack','wallet','other'));
alter table invoices add column if not exists lines jsonb not null default '[]'::jsonb;
alter table invoices add column if not exists subtotal numeric(12,2);
alter table invoices add column if not exists discount numeric(12,2) not null default 0;
alter table invoices add column if not exists tax_label text;
alter table invoices add column if not exists tax_rate numeric(5,2) not null default 0;
alter table invoices add column if not exists tax_amount numeric(12,2) not null default 0;
alter table invoices add column if not exists period_start timestamptz;
alter table invoices add column if not exists period_end timestamptz;
alter table invoices add column if not exists plan_key text;
alter table invoices add column if not exists note text;
alter table invoices add column if not exists bill_to jsonb not null default '{}'::jsonb;
create unique index if not exists invoices_number on invoices(number) where number is not null;
-- The same period can never be billed twice, even if two workers run at once.
create unique index if not exists invoices_one_per_period on invoices(workspace_id, period_start) where kind = 'subscription' and status <> 'void' and period_start is not null;
create unique index if not exists payments_provider_id on payments(provider, provider_payment_id) where provider_payment_id is not null;
create sequence platform_invoice_number start 1001;

create table emails (                               -- every email is written here first, then sent by the worker
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces(id) on delete cascade,
  sender text not null check (sender in ('climeam','client')),
  kind text not null,
  to_email text not null,
  subject text not null,
  html text not null,
  body_text text not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','not_connected')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  dedupe_key text unique,
  error text,
  attachment jsonb,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index idx_emails_queue on emails(status, next_attempt_at);
create index idx_emails_workspace on emails(workspace_id, created_at desc);

-- ---------- Small tools of the client app ----------
create table quick_replies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create table onboarding_marks (                     -- only the steps a person must tick by hand
  workspace_id uuid not null references workspaces(id) on delete cascade,
  item text not null,
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, item)
);
create table sales_enquiries (                      -- messages from the public "Contact us" form
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  business text,
  message text not null,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table support_tickets add column if not exists created_by uuid references users(id) on delete set null;
alter table campaigns add column if not exists body text;
-- AI, chat and billing steps can now also be limited per visitor address.
alter table auth_attempts drop constraint if exists auth_attempts_kind_check;
alter table auth_attempts add constraint auth_attempts_kind_check check (kind in ('login','mfa','register','token','contact','chat_start'));
-- New accounts start in light mode.
alter table user_preferences alter column color_mode set default 'light';

-- ---------- updated_at, client separation and rights for the new tables ----------
do $$ declare t text; begin
  foreach t in array array['agent_profiles','chat_widgets','invoice_settings','customer_invoices','erp_connections','billing_profiles','platform_secrets','platform_settings','onboarding_marks'] loop
    execute format('create trigger %I before update on %I for each row execute function touch_updated_at()', t||'_touch', t);
  end loop;
  foreach t in array array['agent_profiles','chat_widgets','chat_visitors','conversation_windows','ai_usage','workspace_secrets','counters','invoice_settings','customer_invoices',
      'customer_invoice_items','customer_invoice_payments','erp_connections','erp_links','erp_sync_log','billing_profiles','emails','quick_replies','onboarding_marks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I using (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()))
      with check (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()))', t);
  end loop;
  foreach t in array array['platform_secrets','platform_settings','coupons','sales_enquiries'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy staff_only on %I using ((select app_is_company_admin())) with check ((select app_is_company_admin()))', t);
  end loop;
end $$;
-- Currency, tax and sender name are needed when a client's own action makes a Climeam invoice. They hold no secret.
create policy billing_readable on platform_settings for select using (key = 'billing');
create policy anyone_can_write on sales_enquiries for insert with check (true);

grant select, insert, update, delete on agent_profiles, chat_widgets, chat_visitors, conversation_windows, ai_usage, workspace_secrets, platform_secrets, platform_settings, counters,
  invoice_settings, customer_invoices, customer_invoice_items, customer_invoice_payments, erp_connections, erp_links, erp_sync_log, coupons, billing_profiles, emails,
  quick_replies, onboarding_marks, sales_enquiries to climeam_app;
grant usage, select on all sequences in schema public to climeam_app;
-- Money records and usage cannot be removed by the API. A wrong invoice is cancelled, not deleted.
revoke delete on customer_invoices, customer_invoice_payments, ai_usage from climeam_app;
revoke update on customer_invoice_payments, ai_usage from climeam_app;

-- ===== database/migrations/005_inbox_read_state.sql =====
-- 005: the team can see which chats have new customer messages. The mark belongs to the workspace, because the inbox is shared.
alter table conversations add column if not exists team_read_at timestamptz;
-- Chats from before this change start as read, so nobody opens an inbox full of old "new" messages.
update conversations set team_read_at = now() where team_read_at is null;

-- ===== database/migrations/006_customize.sql =====
-- 006: staff can change texts, menus, notices, contact details and colours, and can open a client's workspace to help.
-- Every save is a new row, so an older version can always be brought back. The newest row is the one in use.
create table customizations (
  id bigint generated always as identity primary key,
  scope text not null check (scope in ('site','client')),
  workspace_id uuid references workspaces(id) on delete cascade,  -- empty: for everybody
  value jsonb not null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (scope = 'client' or workspace_id is null)
);
create index idx_customizations_newest on customizations(scope, workspace_id, id desc);
alter table customizations enable row level security;
create policy staff_only on customizations using ((select app_is_company_admin())) with check ((select app_is_company_admin()));
-- The website is public. A client reads the settings for everybody and its own, never those of another client.
create policy readable on customizations for select using (scope = 'site' or workspace_id is null or workspace_id = (select app_workspace_id()));
grant select, insert, delete on customizations to climeam_app;
grant usage, select on all sequences in schema public to climeam_app;

-- A staff visit belongs to one sign-in, ends by itself after one hour, and is written to the client's own activity log.
alter table sessions add column if not exists visit_workspace_id uuid references workspaces(id) on delete set null;
alter table sessions add column if not exists visit_until timestamptz;

-- ===== database/migrations/007_payments.sql =====
-- 007: PayPal and Payoneer beside card payment. One row for each payment that a client started outside Stripe.
create table payment_attempts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  provider text not null check (provider in ('paypal','payoneer')),
  provider_id text,                                   -- the PayPal order, or the reference that the client typed for Payoneer
  status text not null default 'open' check (status in ('open','requested','reported','done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index idx_payment_attempts_paypal on payment_attempts(provider_id) where provider = 'paypal';
create index idx_payment_attempts_invoice on payment_attempts(invoice_id);
create trigger payment_attempts_touch before update on payment_attempts for each row execute function touch_updated_at();
alter table payment_attempts enable row level security;
create policy tenant on payment_attempts using (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()))
  with check (workspace_id = (select app_workspace_id()) or (select app_is_company_admin()));
grant select, insert, update on payment_attempts to climeam_app;
-- The same payment of a provider can be saved only once.
create unique index if not exists idx_payments_provider_once on payments(provider, provider_payment_id) where provider in ('stripe','paypal') and provider_payment_id is not null and status = 'succeeded';

-- ===== database/seed.sql: plans only, no demo workspaces =====
insert into plans (key, name, price_usd_monthly, conversations_per_month, crm_level, team_seats) values
  ('starter','Starter',49,300,'simple',2),
  ('growth','Growth',99,1000,'standard',5),
  ('pro','Pro',199,2000,'advanced',15)
on conflict (key) do update set name=excluded.name, price_usd_monthly=excluded.price_usd_monthly,
  conversations_per_month=excluded.conversations_per_month, crm_level=excluded.crm_level, team_seats=excluded.team_seats;

-- Record exactly what this combined file applied.
insert into schema_migrations(name) values
  ('001_initial_schema.sql'),
  ('002_security_and_accounts.sql'),
  ('003_app_role_grants.sql'),
  ('004_live_backend.sql'),
  ('005_inbox_read_state.sql'),
  ('006_customize.sql'),
  ('007_payments.sql')
on conflict (name) do nothing;

-- Supabase Data API safety: this app uses its own backend role, not anon/authenticated PostgREST access.
-- Remove broad public API role access if those roles exist. service_role is managed by Supabase and bypasses RLS;
-- never expose service_role to browser/client code.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon;
    revoke all on all sequences in schema public from anon;
    revoke all on all functions in schema public from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on all tables in schema public from authenticated;
    revoke all on all sequences in schema public from authenticated;
    revoke all on all functions in schema public from authenticated;
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'alter default privileges in schema public revoke all on tables from anon';
    execute 'alter default privileges in schema public revoke all on sequences from anon';
    execute 'alter default privileges in schema public revoke all on functions from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'alter default privileges in schema public revoke all on tables from authenticated';
    execute 'alter default privileges in schema public revoke all on sequences from authenticated';
    execute 'alter default privileges in schema public revoke all on functions from authenticated';
  end if;
end $$;

commit;

-- Verification result shown by Supabase SQL Editor after successful run.
select
  (select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE') as public_tables,
  (select count(*) from plans) as plans,
  (select count(*) from schema_migrations) as migrations_recorded,
  (select rolcanlogin from pg_roles where rolname='climeam_app') as climeam_app_can_login;
