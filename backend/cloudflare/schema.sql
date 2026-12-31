-- Climeam AI Agent D1 schema (Cloudflare). The Worker also creates these
-- tables automatically on first request, so running this file is optional
-- but recommended for a clean, visible database setup.
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE COLLATE NOCASE,password_hash TEXT,full_name TEXT,is_company_admin INTEGER DEFAULT 0,password_changed_at TEXT,mfa_secret TEXT,mfa_enabled_at TEXT,temporary_password_until TEXT,disabled_at TEXT,last_login_at TEXT,preferences TEXT DEFAULT '{}',created_at TEXT,updated_at TEXT);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE,user_id TEXT,workspace_id TEXT,visit_workspace_id TEXT,visit_until TEXT,mfa_pending INTEGER DEFAULT 0,mfa_verified_at TEXT,ip_address TEXT,user_agent TEXT,expires_at TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY,business_name TEXT,subdomain TEXT UNIQUE,plan_key TEXT,status TEXT,data TEXT DEFAULT '{}',created_at TEXT,updated_at TEXT);
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY,workspace_id TEXT,user_id TEXT,role TEXT,created_at TEXT,UNIQUE(workspace_id,user_id));
CREATE TABLE IF NOT EXISTS docs(collection TEXT,workspace_id TEXT,id TEXT,data TEXT,created_at TEXT,updated_at TEXT,PRIMARY KEY(collection,id));
CREATE INDEX IF NOT EXISTS docs_ws ON docs(collection,workspace_id,created_at);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,data TEXT,updated_at TEXT);
CREATE TABLE IF NOT EXISTS counters(workspace_id TEXT,kind TEXT,next_value INTEGER,PRIMARY KEY(workspace_id,kind));
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,workspace_id TEXT,actor_user_id TEXT,action TEXT,detail TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY,kind TEXT,email_key TEXT,ip_address TEXT,succeeded INTEGER DEFAULT 0,created_at TEXT);
CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY,kind TEXT,token_hash TEXT UNIQUE,user_id TEXT,workspace_id TEXT,email TEXT,role TEXT,expires_at TEXT,used_at TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS oauth_states(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE,workspace_id TEXT,user_id TEXT,channel TEXT,expires_at TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS visitors(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE,workspace_id TEXT,contact_id TEXT,conversation_id TEXT,expires_at TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS recovery_codes(id TEXT PRIMARY KEY,user_id TEXT,code_hash TEXT,used_at TEXT);
