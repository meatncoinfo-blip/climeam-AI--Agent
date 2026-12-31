// Climeam AI Agent pilot API on Supabase Edge Functions (Deno).
// Real routes only. Anything not implemented returns 501 not_connected.
// DB: SUPABASE_DB_URL is provided by Supabase. Every transaction drops to
// the limited climeam_app role and sets RLS scope, same model as Node API.
// Passwords: PBKDF2-SHA256 via WebCrypto (format pbkdf2-sha256$iter$salt$hash).
// No users existed at pilot start, so no Argon2 hashes need migration.
// If an Argon2 hash is ever found, login fails closed with password_reset_required.
// @ts-nocheck
import postgres from "npm:postgres@3.4.7";

const DB_URL = Deno.env.get("SUPABASE_DB_URL") || "";
const sql = DB_URL ? postgres(DB_URL, { max: 3, prepare: false, idle_timeout: 300, connect_timeout: 5 }) : null;
const ORIGINS = (Deno.env.get("APP_ORIGINS") || "https://climeamai.meatnco.com,https://climeam-ai-agent.pages.dev").split(",").map((s) => s.trim()).filter(Boolean);
const ALLOW_SIGNUP = (Deno.env.get("ALLOW_SIGNUP") || "true") !== "false";
const COOKIE = "__Host-climeam_session";
const PLANS = {
  starter: { services: ["whatsapp", "inbox", "live_replies", "ai_setup", "simple_crm", "lead_capture", "human_takeover", "basic_reports", "invoices"], channels: ["whatsapp"] },
  growth: { services: ["whatsapp", "instagram", "facebook", "inbox", "live_replies", "ai_setup", "standard_crm", "lead_capture", "human_takeover", "booking", "orders", "invoices", "follow_up", "pipeline", "tags_groups", "quick_replies", "templates", "basic_automations", "analytics"], channels: ["whatsapp", "instagram", "facebook"] },
  pro: { services: ["whatsapp", "instagram", "facebook", "website_chat", "all_social_media", "ecommerce_sync", "erp_sync", "inbox", "live_replies", "ai_setup", "advanced_crm", "lead_capture", "human_takeover", "booking", "orders", "invoices", "follow_up", "pipeline", "tags_groups", "quick_replies", "templates", "campaigns", "basic_automations", "advanced_automations", "chatbot_flows", "fraud_checker", "lead_finder", "api_webhooks", "white_label", "analytics", "advanced_analytics", "custom_fields", "multi_location"], channels: ["whatsapp", "instagram", "facebook", "website"] },
};
const SERVICE_KEYS = ["whatsapp","facebook","instagram","website_chat","all_social_media","ecommerce_sync","erp_sync","booking","orders","invoices","campaigns","basic_automations","advanced_automations","chatbot_flows","fraud_checker","lead_finder","api_webhooks","white_label","simple_crm","standard_crm","advanced_crm","inbox","live_replies","ai_setup","lead_capture","human_takeover","follow_up","pipeline","tags_groups","quick_replies","templates","analytics","advanced_analytics","custom_fields","multi_location","basic_reports"];
const TRIAL_SERVICES = ["website_chat", "booking", "orders"];
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") || "";
const GEMINI_MODEL = (Deno.env.get("GEMINI_MODEL") || "gemini-3.1-flash-lite").replace(/[^a-zA-Z0-9._-]/g, "");
let plansCache={at:0,data:null},healthCache={at:0,data:null}; const adminCache=new Map(); const ctxCache=new Map();
const GEMINI_TIMEOUT_MS = Math.min(30000, Math.max(3000, Number(Deno.env.get("GEMINI_TIMEOUT_MS")) || 12000));
const META_APP_ID = Deno.env.get("META_APP_ID") || "1541403741138669";
const META_APP_SECRET = Deno.env.get("META_APP_SECRET") || "";
const META_WEBHOOK_VERIFY_TOKEN = Deno.env.get("META_WEBHOOK_VERIFY_TOKEN") || "";
const META_TOKEN_ENCRYPTION_KEY = Deno.env.get("META_TOKEN_ENCRYPTION_KEY") || "";
const META_GRAPH_VERSION = (Deno.env.get("META_GRAPH_VERSION") || "v23.0").replace(/[^a-z0-9.]/gi, "");
const META_API_BASE = "https://omfbfzliwmkguhdbuwtc.supabase.co/functions/v1/climeam-api";
const META_REDIRECT_URI = META_API_BASE + "/api/channels/meta/callback";
const META_WEBHOOK_URL = META_API_BASE + "/webhooks/meta";
const META_SCOPES = {
  whatsapp: "whatsapp_business_management,whatsapp_business_messaging,business_management",
  facebook: "pages_show_list,pages_messaging,pages_manage_metadata,business_management",
  instagram: "pages_show_list,instagram_basic,instagram_manage_messages,business_management",
};
const metaOauthReady = () => Boolean(META_APP_ID && META_APP_SECRET && META_TOKEN_ENCRYPTION_KEY);
const metaWebhookReady = () => Boolean(META_APP_SECRET && META_WEBHOOK_VERIFY_TOKEN);
async function metaEncryptionKey() {
  if (!META_TOKEN_ENCRYPTION_KEY) err(503, "meta_setup_required", "Meta token encryption secret is not set on the server yet.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(META_TOKEN_ENCRYPTION_KEY));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encryptMetaToken(token) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await metaEncryptionKey(), new TextEncoder().encode(token));
  return { alg: "AES-GCM", iv: b64(iv), data: b64(data) };
}
async function graph(path, token, options = {}) {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}${path}${sep}access_token=${encodeURIComponent(token)}`, options);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) err(502, "meta_api_error", data?.error?.message || "Meta API request failed.");
  return data;
}
async function saveMetaChannel(t, workspaceId, type, externalId, displayName, token, extra = {}) {
  const encryptedToken = await encryptMetaToken(token);
  const config = { ...extra, encryptedToken, connectedAt: new Date().toISOString(), tokenHint: "encrypted server side" };
  await t`insert into channels(workspace_id,type,external_id,display_name,status,config)
    values (${workspaceId},${type},${externalId},${displayName || null},'connected',${JSON.stringify(config)}::jsonb)
    on conflict(workspace_id,type) do update set external_id=excluded.external_id,display_name=excluded.display_name,status='connected',config=excluded.config,updated_at=now()`;
}


class HttpError extends Error { constructor(status, code, message, fields) { super(message); this.status = status; this.code = code; this.fields = fields; } }
const err = (s, c, m, f) => { throw new HttpError(s, c, m, f); };

function cors(req) {
  const o = req.headers.get("origin") || "";
  const h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (o && (ORIGINS.includes(o) || /^https:\/\/[a-z0-9-]+\.climeam-ai-agent\.pages\.dev$/.test(o))) { h["Access-Control-Allow-Origin"] = o; h["Access-Control-Allow-Credentials"] = "true"; h["Access-Control-Allow-Headers"] = "Content-Type, Authorization"; h["Access-Control-Allow-Methods"] = "GET,POST,PUT,PATCH,DELETE,OPTIONS"; h["Access-Control-Max-Age"] = "86400"; h["Vary"] = "Origin"; }
  return h;
}
function json(req, data, status = 200, extra = {}) { const body = JSON.stringify(data); return new Response(body, { status, headers: { ...cors(req), ...extra } }); }
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function sha256hex(text) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 210000 }, key, 256);
  return `pbkdf2-sha256$210000$${b64(salt)}$${b64(bits)}`;
}
async function verifyPassword(hash, pw) {
  if (!hash) { await hashPassword("dummy-password-for-timing"); return false; }
  if (hash.startsWith("$argon2")) err(409, "password_reset_required", "This account uses an older password format. Ask Climeam for a password reset link.");
  const [kind, iter, salt, want] = String(hash).split("$");
  if (kind !== "pbkdf2-sha256") return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: Number(iter) }, key, 256);
  const got = b64(bits);
  if (got.length !== want.length) return false;
  let diff = 0; for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}
function checkPassword(pw, mail) {
  const p = pw.toLowerCase(), name = String(mail).split("@")[0].toLowerCase();
  if (pw.length < 12) err(400, "invalid_input", "Use at least 12 characters.", { password: "Use at least 12 characters." });
  if (new Set(p).size < 5) err(400, "invalid_input", "This password is too easy to guess.", { password: "This password is too easy to guess." });
  if (name.length > 3 && p.includes(name)) err(400, "invalid_input", "Do not use your email name in the password.", { password: "Do not use your email name in the password." });
}
const text = (v, min, max, field) => { const s = typeof v === "string" ? v.trim() : ""; if (s.length < min || s.length > max) err(400, "invalid_input", `Check ${field}.`, { [field]: `Use ${min} to ${max} characters.` }); return s; };
const optText = (v, max) => typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
const emailOf = (v) => { const s = text(v, 3, 200, "email").toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) err(400, "invalid_input", "Enter a valid email.", { email: "Enter a valid email." }); return s; };
const slug = (s) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "workspace";

// One transaction, limited role, RLS scope set. scope: {workspaceId,userId,companyAdmin}
async function tx(scope, fn) {
  if (!sql) err(503, "database_not_connected", "Database is not connected to this function yet.");
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      return await sql.begin(async (t) => {
        await t`select set_config('app.workspace_id', ${scope.workspaceId || ""}, true), set_config('app.user_id', ${scope.userId || ""}, true), set_config('app.company_admin', ${scope.companyAdmin ? "on" : ""}, true), set_config('role','climeam_app',true)`;
        return await fn(t);
      });
    } catch (e) {
      last = e;
      if (e instanceof HttpError || !(e.code?.startsWith?.("08") || /connection|timeout|closed|reset/i.test(String(e.message||e)))) throw e;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw last;
}
const system = (fn) => tx({}, fn);

async function startSession(t, req, userId, workspaceId) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await sha256hex(token);
  await t`insert into sessions(token_hash,user_id,workspace_id,ip_address,user_agent,expires_at)
    values (decode(${hash},'hex'),${userId},${workspaceId},${req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null},${(req.headers.get("user-agent") || "").slice(0, 300)},now()+interval '30 days')`;
  await t`delete from sessions where expires_at < now()`;
  return token;
}
const cookieHeader = (token, maxAge = 2592000) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`;
function sessionToken(req) {
  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  const c = req.headers.get("cookie") || "";
  const m = c.match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`)) || c.match(/(?:^|; )climeam_session=([^;]+)/);
  return m ? m[1] : null;
}
async function loadCtx(req) {
  const token = sessionToken(req);
  if (!token || token.length > 100) return {};
  const hash = await sha256hex(token);
  const hit = ctxCache.get(hash); if (hit && Date.now() - hit.at < 5000) return hit.ctx;
  const rows = await sql`select s.id as session_id, s.workspace_id, s.visit_workspace_id, s.visit_until, s.mfa_verified_at, u.id as user_id, u.email, u.full_name, u.is_company_admin, u.mfa_enabled_at, u.temporary_password_until, coalesce((select jsonb_agg(jsonb_build_object('id',m.workspace_id,'role',m.role,'name',w.business_name,'plan',w.plan_key,'status',w.status,'subdomain',w.subdomain) order by w.business_name) from team_members m join workspaces w on w.id=m.workspace_id where m.user_id=u.id),'[]'::jsonb) as memberships, (select row_to_json(p) from (select language,palette,color_mode as "colorMode",timezone,notifications,dashboard from user_preferences where user_id=u.id) p) as preferences
    from sessions s join users u on u.id=s.user_id
    where s.token_hash=decode(${hash},'hex') and s.expires_at>now() and not s.mfa_pending and u.disabled_at is null`;
  if (!rows[0]) return {};
  const r = rows[0];
  const memberships = r.memberships || [];
  const visit = r.visit_workspace_id && r.visit_until && new Date(r.visit_until) > new Date() ? { workspaceId: r.visit_workspace_id, until: r.visit_until } : null;
  const active = memberships.find((m) => m.id === r.workspace_id) || (visit ? { id: visit.workspaceId, role: 'admin' } : memberships[0]);
  const ctx = { sessionId: r.session_id, user: { id: r.user_id, email: r.email, name: r.full_name, isCompanyAdmin: r.is_company_admin, mfaEnabled: Boolean(r.mfa_enabled_at), mfaVerified: Boolean(r.mfa_verified_at) }, memberships, visit, workspaceId: active?.id || null, role: active?.role || null, preferences: r.preferences || null, firstPassword: r.temporary_password_until && new Date(r.temporary_password_until)>new Date() ? { email: r.email } : null }; ctxCache.set(hash, { at: Date.now(), ctx }); return ctx;
}
function requireUser(ctx) { if (!ctx.user) err(401, "sign_in_required", "Please sign in."); }
function requireAdmin(ctx) { requireUser(ctx); if (!ctx.user.isCompanyAdmin) err(403, "company_admin_only", "Only Climeam staff can open this."); }
function requireWorkspace(ctx, write = false) {
  requireUser(ctx);
  if (!ctx.workspaceId) err(403, "no_workspace", "This account has no workspace.");
  if (write && !["owner", "admin", "agent"].includes(ctx.role)) err(403, "not_allowed", "Your role does not allow this.");
}
async function attempt(kind, mail, ip) {
  const key = mail ? await sha256hex(mail.toLowerCase()) : null;
  const rows = await system(async (t) => {
    const [r] = await t`insert into auth_attempts(kind,email_key,ip_address) values (${kind},${key ? t`decode(${key},'hex')` : null},${ip}) returning id`;
    const [n] = await t`select count(*)::int as n from auth_attempts where kind=${kind} and not succeeded and created_at>now()-interval '15 minutes'
      and (${key}::text is null or email_key=decode(${key || ""},'hex'))`;
    return [{ id: r.id, blocked: n.n > 20 }];
  });
  if (rows[0].blocked) err(429, "too_many_attempts", "Too many attempts. Please wait 15 minutes and try again.");
  return rows[0].id;
}
const succeeded = (t, id) => t`update auth_attempts set succeeded=true where id=${id}`;
async function audit(t, ctx, action, workspaceId = null, detail = {}) {
  await t`insert into audit_logs(workspace_id,actor_user_id,action,detail) values (${workspaceId},${ctx.user?.id || null},${action},${JSON.stringify(detail)}::jsonb)`;
}

const WORKSPACE_SQL = (t, id) => t`select w.id, w.business_name, w.industry, w.country, w.subdomain, w.plan_key, w.status, w.created_at, w.currency, w.timezone,
  w.team_seats_override, w.crm_level_override, w.auto_reply_enabled,
  p.name as plan_name, p.price_usd_monthly, p.conversations_per_month, p.crm_level, p.team_seats,
  u.period_start as usage_start, u.conversation_limit, u.conversations_used, u.ai_replies_used, u.wallet_balance_usd, u.period_end as credit_end,
  s.current_period_end, s.next_billing_date, s.cancel_at_period_end, s.status as subscription_status,
  coalesce((select jsonb_object_agg(service_key, allowed) from service_access a where a.workspace_id=w.id),'{}') as overrides,
  (select count(*)::int from team_members tm where tm.workspace_id=w.id) as members,
  w.admin_note, bp.auto_billing, bp.coupon_code, bp.payment_method_status,
  coalesce((select sum(cost_usd) from ai_usage a where a.workspace_id=w.id and not a.own_key and a.created_at>=date_trunc('month',now())),0) as ai_cost,
  coalesce((select count(*) from invoices i where i.workspace_id=w.id and i.status='open'),0)::int as open_invoices,
  coalesce((select sum(amount) from invoices i where i.workspace_id=w.id and i.status='open'),0) as open_amount,
  coalesce((select count(*) from invoices i where i.workspace_id=w.id and i.status='open' and i.due_at<now()),0)::int as overdue_invoices,
  coalesce((select count(*) from customer_invoices ci where ci.workspace_id=w.id),0)::int as own_invoices,
  coalesce((select sum(total-paid_amount) from customer_invoices ci where ci.workspace_id=w.id and ci.status in ('draft','sent','partially_paid')),0) as own_due,
  coalesce((select jsonb_agg(jsonb_build_object('system',e.system,'status',e.status,'lastSyncAt',e.last_sync_at,'error',e.last_error) order by e.system) from erp_connections e where e.workspace_id=w.id),'[]'::jsonb) as erp,
  coalesce((select count(*) from support_tickets st where st.workspace_id=w.id and st.status='open'),0)::int as open_support
  from workspaces w join plans p on p.key=w.plan_key
  left join lateral (select * from usage_ledger x where x.workspace_id=w.id order by period_start desc limit 1) u on true
  left join lateral (select * from subscriptions x where x.workspace_id=w.id order by created_at desc limit 1) s on true
  left join billing_profiles bp on bp.workspace_id=w.id
  ${id ? t`where w.id=${id}` : t``} order by w.created_at desc limit 500`;
function view(r) {
  const limit = r.conversation_limit ?? 0, used = r.conversations_used ?? 0, remaining = Math.max(0, limit - used);
  const included = PLANS[r.plan_key].services, trial = r.status === "trial";
  const services = SERVICE_KEYS.map((service) => {
    const own = Object.hasOwn(r.overrides || {}, service), plan = included.includes(service), extra = trial && TRIAL_SERVICES.includes(service);
    return { service, allowed: own ? r.overrides[service] : plan || extra, source: own ? "admin_override" : plan ? "plan" : extra ? "trial" : "locked_by_plan" };
  });
  return {
    workspace: { id: r.id, businessName: r.business_name, industry: r.industry, country: r.country, subdomain: r.subdomain, planKey: r.plan_key, status: r.status, createdAt: r.created_at, currency: r.currency, timezone: r.timezone, autoReply: r.auto_reply_enabled },
    plan: { key: r.plan_key, name: r.plan_name, priceUsdMonthly: Number(r.price_usd_monthly), conversationsPerMonth: r.conversations_per_month, crmLevel: r.crm_level_override || r.crm_level, teamSeats: r.team_seats_override || r.team_seats, channels: PLANS[r.plan_key].channels },
    credits: { workspaceId: r.id, limit, used, remaining, percentUsed: limit ? Math.round(used / limit * 100) : 0, aiReplies: r.ai_replies_used ?? 0, walletUsd: Number(r.wallet_balance_usd || 0), creditEndDate: r.credit_end || r.current_period_end, estimatedFinishDate: null, nextBillingDate: r.next_billing_date || r.current_period_end, warning: remaining === 0 ? "credits_finished" : used / (limit || 1) >= 0.8 ? "credits_low_80_percent" : null },
    subscription: { status: r.subscription_status, trialDaysLeft: r.current_period_end ? Math.max(0, Math.ceil((new Date(r.current_period_end)-Date.now())/86400000)) : null, periodEnd: r.current_period_end, cancelAtPeriodEnd: Boolean(r.cancel_at_period_end) },
    members: r.members, services, money:(()=>{const revenue=['active','past_due'].includes(r.status)?Number(r.price_usd_monthly):0; const aiCost=Number(r.ai_cost||0); const cost=Math.round((aiCost+3+revenue*0.05)*100)/100; return {revenue,aiCost,cost,profit:Math.round((revenue-cost)*100)/100};})(), aiCost:Number(r.ai_cost||0), openInvoices:r.open_invoices||0, openAmount:Number(r.open_amount||0), overdueInvoices:r.overdue_invoices||0, ownInvoices:r.own_invoices||0, ownInvoicesDue:Number(r.own_due||0), erp:r.erp||[], autoBilling:r.auto_billing!==false, couponCode:r.coupon_code||null, paymentMethodStatus:r.payment_method_status==='card_on_file'?'ok':r.payment_method_status==='manual'?'none':'none', aiLimitUsd:10, seatsOverride:r.team_seats_override||null, crmOverride:r.crm_level_override||null, note:r.admin_note||'', tickets:r.open_support||0, people:[], support:[], emails:[], invoices:[], alerts:[], nextNeed: (r.overdue_invoices>0)?'Payment is late. Contact the owner':remaining===0?'Credits are finished. Add a pack':r.status==='trial'?'Finish setup and test agent':(r.open_support>0)?'Answer support question':'Monitor replies and credits',
  };
}
async function workspaceView(t, id) { const rows = await WORKSPACE_SQL(t, id); return rows[0] ? view(rows[0]) : null; }

async function bodyOf(req) { if (req.method === "GET" || req.method === "DELETE") return {}; try { return await req.json(); } catch { return {}; } }
const page = (url) => [Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50)), Math.max(0, Number(url.searchParams.get("offset")) || 0)];


const money=(v,field='amount')=>{const n=Number(v); if(!Number.isFinite(n)||n<0||n>10000000) err(400,'invalid_input',`Check ${field}.`,{[field]:'Use a valid amount.'}); return Math.round(n*100)/100;};
const qty=(v)=>{const n=Number(v??1); if(!Number.isFinite(n)||n<=0||n>100000) err(400,'invalid_input','Check quantity.'); return n;};
function itemsOf(body){ if(!Array.isArray(body.items)||!body.items.length||body.items.length>100) err(400,'invalid_input','Add at least one item.',{items:'Add at least one item.'}); return body.items.map(x=>({productId:/^[0-9a-f-]{36}$/i.test(x.productId||'')?x.productId:null,name:text(x.name,1,160,'itemName'),quantity:qty(x.quantity),unitPrice:money(x.unitPrice,'unitPrice')})); }
async function ensureContact(t,workspaceId,body){ if(/^[0-9a-f-]{36}$/i.test(body.contactId||'')){ const [c]=await t`select id,name,phone,email,address from contacts where id=${body.contactId} and workspace_id=${workspaceId}`; if(!c) err(404,'contact_not_found','Contact not found.'); return c; } if(body.customerName||body.name){ const [c]=await t`insert into contacts(workspace_id,name,phone,email,channel,stage,address) values (${workspaceId},${text(body.customerName||body.name,1,120,'customerName')},${optText(body.phone,40)},${optText(body.email,200)},${optText(body.channel||body.sourceChannel,40)||'manual'},'new',${optText(body.address||body.deliveryAddress,300)}) returning id,name,phone,email,address`; return c; } return null; }
async function nextRef(t,workspaceId,kind,prefix){ const [c]=await t`insert into counters(workspace_id,kind,next_value) values (${workspaceId},${kind},2) on conflict (workspace_id,kind) do update set next_value=counters.next_value+1 returning next_value-1 as n`; return prefix+'-'+String(c.n).padStart(5,'0'); }
const BILLING_TEMPLATES={invoice:{subject:'Invoice {{invoiceNumber}} from Climeam',body:'Hello {{customerName}},\n\nYour invoice {{invoiceNumber}} for {{amount}} {{currency}} is ready. Due date: {{dueDate}}.\n\nThank you,\nClimeam Billing'},reminder:{subject:'Reminder: invoice {{invoiceNumber}} due soon',body:'Hello {{customerName}},\n\nThis is a reminder that invoice {{invoiceNumber}} for {{amount}} {{currency}} is due on {{dueDate}}.\n\nThank you,\nClimeam Billing'},receipt:{subject:'Payment received for invoice {{invoiceNumber}}',body:'Hello {{customerName}},\n\nWe received your payment for invoice {{invoiceNumber}}. Thank you.\n\nClimeam Billing'},failed:{subject:'Payment failed for invoice {{invoiceNumber}}',body:'Hello {{customerName}},\n\nYour payment for invoice {{invoiceNumber}} did not go through. Please update your payment method.\n\nClimeam Billing'},credit_low:{subject:'Your Climeam conversation credits are low',body:'Hello {{customerName}},\n\nYour conversation credits are low. Please top up or upgrade to keep replies running.\n\nClimeam Billing'}};


const cleanReply = (v) => String(v || "").replace(/[—–]/g, "-").replace(/\s+\n/g, "\n").trim().slice(0, 1200);
const hasBangla = (v) => /[\u0980-\u09FF]/.test(String(v || ""));
function ruleReply(ctx, msg) {
  const lower = msg.toLowerCase(); let reply = null, decision = "rule_based";
  const faq = ctx.faqs.find((f) => lower.includes(String(f.question).toLowerCase().slice(0, 24)) || String(f.question).toLowerCase().split(/\W+/).filter((x) => x.length > 3).some((x) => lower.includes(x)));
  if (faq) { reply = faq.answer; decision = "faq"; }
  if (!reply) {
    const prod = ctx.products.find((x) => lower.includes(String(x.name).toLowerCase()));
    if (prod) { reply = `${prod.name} is ${prod.price} ${prod.currency || ""}. ${prod.description || ""} Status: ${prod.stock_status || "available"}. Would you like to book or order?`; decision = "product"; }
    else if (/(price|cost|service|product|menu)/.test(lower) && ctx.products.length) { reply = "Here are some options: " + ctx.products.slice(0, 5).map((x) => `${x.name} (${x.price} ${x.currency || ""})`).join(", ") + ". Which one do you need?"; decision = "product_list"; }
  }
  if (!reply) {
    const p = ctx.profile;
    if (/(hour|open|close|time)/.test(lower)) reply = `Our hours are ${JSON.stringify(p?.hours || {})}.`;
    else if (/(address|location|where)/.test(lower)) reply = p?.address || "Please share your area and our team will confirm the location.";
    else if (/(delivery|deliver)/.test(lower)) reply = p?.delivery_info || "Please share your address and our team will confirm delivery.";
    else if (/(pay|payment|bkash|nagad|card|cash)/.test(lower)) reply = p?.payment_info || "Our team will confirm payment options for your order.";
    else if (/(book|appointment|reserve)/.test(lower)) reply = "Sure. Please share your name, phone number, service, preferred date and time. Our team will confirm the booking.";
    else if (/(order|buy)/.test(lower)) reply = "Sure. Please share the item, quantity, your name, phone number and delivery address.";
    else if (p?.health_rules && /(pain|diagnos|medicine|treatment|symptom|emergency)/.test(lower)) { reply = "I cannot give medical advice. Please contact the clinic team directly. If this is an emergency, call emergency services now."; decision = "human_handover"; }
    else { reply = `Thank you for messaging ${ctx.businessName}. I saved your message for the team. Please share your name and phone number so we can help faster.`; decision = "needs_human"; }
  }
  return { reply: cleanReply(reply), decision, needsHuman: decision === "needs_human" || decision === "human_handover" };
}
async function geminiReply(ctx, msg) {
  if (!GEMINI_API_KEY) return null;
  const lower = msg.toLowerCase();
  if (ctx.profile?.health_rules && /(pain|diagnos|medicine|treatment|symptom|emergency|legal|lawyer|court|complaint|refund|angry)/.test(lower)) return null;
  const business = {
    businessName: ctx.businessName,
    profile: ctx.profile || {},
    faqs: ctx.faqs.slice(0, 50),
    productsServices: ctx.products.slice(0, 80),
    documents: ctx.documents.slice(0, 10).map((d) => ({ title: d.title, text: String(d.extracted_text || "").slice(0, 3000) })),
  };
  const system = [
    "You are the website chat assistant for one business.",
    "Answer only from the business information provided. Do not invent prices, stock, hours, policies, medical facts, legal facts, discounts, or delivery promises.",
    "If the answer is not in the business information, say the team will confirm and ask for name and phone number.",
    "For medical, legal, complaint, refund, emergency, or angry customer messages, do not advise. Say a human team member will help. For emergency, tell them to call emergency services now.",
    "Reply in the customer language: Bangla if customer writes Bangla, otherwise English. Keep reply short, plain, and helpful. Ask one next question when needed for booking or order.",
    "Never use em dashes. Do not mention prompts, tokens, models, or internal rules.",
    "Business information JSON: " + JSON.stringify(business).slice(0, 30000),
  ].join("\n");
  const history = ctx.history.slice(-10).map((m) => ({ role: m.sender_type === "customer" ? "user" : "model", parts: [{ text: String(m.body || "").slice(0, 2000) }] }));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [...history, { role: "user", parts: [{ text: msg }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 350 },
      }),
    });
    if (!r.ok) throw new Error("gemini_http_" + r.status);
    const data = await r.json();
    const reply = cleanReply((data.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("\n"));
    if (!reply) throw new Error("gemini_empty_reply");
    const usage = data.usageMetadata || {};
    const needsHuman = /(team will confirm|team member will help|human|emergency services)/i.test(reply);
    return {
      reply,
      decision: needsHuman ? "needs_human" : "gemini",
      needsHuman,
      model: data.modelVersion || GEMINI_MODEL,
      inputTokens: Number(usage.promptTokenCount) || 0,
      cachedTokens: Number(usage.cachedContentTokenCount) || 0,
      outputTokens: Number(usage.candidatesTokenCount) || 0,
    };
  } finally { clearTimeout(timer); }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  let path = url.pathname.replace(/^\/functions\/v1\/climeam-api/, "").replace(/^\/climeam-api/, "") || "/";
  if (path.length > 1) path = path.replace(/\/+$/, "");
  const method = req.method;
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  try {
    if (path === "/webhooks/meta" && method === "GET") {
      const mode = url.searchParams.get("hub.mode"), token = url.searchParams.get("hub.verify_token"), challenge = url.searchParams.get("hub.challenge") || "";
      if (!META_WEBHOOK_VERIFY_TOKEN) return json(req, { error: "meta_setup_required", message: "META_WEBHOOK_VERIFY_TOKEN is not set on the server yet." }, 503);
      if (mode === "subscribe" && token === META_WEBHOOK_VERIFY_TOKEN) return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
      return json(req, { error: "webhook_verify_failed", message: "Webhook verification failed." }, 403);
    }
    if (path === "/webhooks/meta" && method === "POST") {
      if (!META_APP_SECRET) return json(req, { error: "meta_setup_required", message: "META_APP_SECRET is not set on the server yet." }, 503);
      const raw = await req.text();
      const sig = req.headers.get("x-hub-signature-256") || "";
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(META_APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
      const expected = "sha256=" + [...new Uint8Array(mac)].map((x) => x.toString(16).padStart(2, "0")).join("");
      if (sig.length !== expected.length || ![...sig].every((c, i) => c === expected[i])) return json(req, { error: "webhook_signature_failed", message: "Webhook signature failed." }, 403);
      let payload = {}; try { payload = JSON.parse(raw); } catch { return json(req, { error: "invalid_json", message: "Invalid webhook JSON." }, 400); }
      const events = [];
      for (const entry of payload.entry || []) {
        for (const change of entry.changes || []) {
          const v = change.value || {};
          for (const m of v.messages || []) events.push({ type: "whatsapp", externalId: v.metadata?.phone_number_id, senderId: m.from, name: v.contacts?.[0]?.profile?.name, providerId: m.id, body: m.text?.body || m.caption || `[${m.type || "message"}]` });
        }
        for (const m of entry.messaging || []) {
          if (!m.message || m.message.is_echo) continue;
          events.push({ type: payload.object === "instagram" ? "instagram" : "facebook", externalId: entry.id, senderId: m.sender?.id, name: null, providerId: m.message.mid, body: m.message.text || "[attachment]" });
        }
      }
      let saved = 0;
      for (const e of events) {
        if (!e.externalId || !e.senderId || !e.body) continue;
        const done = await tx({ companyAdmin: true }, async (t) => {
          const [ch] = await t`select id,workspace_id from channels where type=${e.type} and external_id=${String(e.externalId)} and status='connected' limit 1`;
          if (!ch) return false;
          if (e.providerId) {
            const [seen] = await t`select id from messages where workspace_id=${ch.workspace_id} and provider_message_id=${e.providerId} limit 1`;
            if (seen) return false;
          }
          let [contact] = await t`select id from contacts where workspace_id=${ch.workspace_id} and channel=${e.type} and (phone=${String(e.senderId)} or custom_fields->>'metaSenderId'=${String(e.senderId)}) limit 1`;
          if (!contact) [contact] = await t`insert into contacts(workspace_id,name,phone,channel,stage,custom_fields,last_contact_at) values (${ch.workspace_id},${e.name || "Meta customer"},${e.type === "whatsapp" ? String(e.senderId) : null},${e.type},'new',${JSON.stringify({ metaSenderId: String(e.senderId) })}::jsonb,now()) returning id`;
          let [conv] = await t`select id from conversations where workspace_id=${ch.workspace_id} and contact_id=${contact.id} and channel=${e.type} and status<>'resolved' order by last_message_at desc nulls last limit 1`;
          if (!conv) [conv] = await t`insert into conversations(workspace_id,contact_id,channel_id,channel,status,last_message_at) values (${ch.workspace_id},${contact.id},${ch.id},${e.type},'open',now()) returning id`;
          await t`insert into messages(workspace_id,conversation_id,sender_type,body,provider_message_id,delivery) values (${ch.workspace_id},${conv.id},'customer',${String(e.body).slice(0,4000)},${e.providerId || null},'sent')`;
          await t`update conversations set status='open',last_message_at=now(),updated_at=now() where id=${conv.id}`;
          await t`update contacts set last_contact_at=now(),updated_at=now() where id=${contact.id}`;
          return true;
        });
        if (done) saved++;
      }
      return json(req, { ok: true, received: events.length, saved });
    }
    const body = await bodyOf(req);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

    if (path === "/health" || path === "/api/health") {
      if (healthCache.data && Date.now()-healthCache.at<300000) return json(req,{...healthCache.data,time:new Date().toISOString(),cached:true});
      let db = "not_connected", tables = null, dbError = null;
      if (sql) { try { const rows = await sql`select 66::int as n`; db = "connected"; tables = rows[0].n; } catch (e) { db = "error"; dbError = String(e.code || e.message || e).slice(0, 200); } }
      const out={ ok: db === "connected", service: "climeam-ai-agent-api", version: "0.6.7-pilot-edge-speed", metaAppId: META_APP_ID, metaOauthReady: metaOauthReady(), metaWebhookReady: metaWebhookReady(), aiProvider: GEMINI_API_KEY ? "gemini" : "rule_based", aiModel: GEMINI_API_KEY ? GEMINI_MODEL : null, database: db, publicTables: tables, dbError, time: new Date().toISOString() };
      if(db==="connected") healthCache={at:Date.now(),data:out};
      return json(req,out,db==="connected"?200:503);
    }
    if (path === "/api/site" && method === "GET") return json(req,{site:null},200,{ "Cache-Control":"public, max-age=300" });
    if (path === "/api/plans" && method === "GET") {
      const base=[["starter","Starter",49,300,"simple",2],["growth","Growth",99,1000,"standard",5],["pro","Pro",199,2000,"advanced",10]];
      return json(req,{plans:base.map(r=>({key:r[0],name:r[1],priceUsdMonthly:r[2],conversationsPerMonth:r[3],crmLevel:r[4],teamSeats:r[5],channels:PLANS[r[0]].channels,services:PLANS[r[0]].services}))},200,{"Cache-Control":"public, max-age=300"});
    }
    if (path === "/api/auth/register" && method === "POST") {
      if (!ALLOW_SIGNUP) err(403, "signup_closed", "New sign-ups are closed. Ask Climeam for an invite.");
      const mail = emailOf(body.email), pw = text(body.password, 1, 128, "password"), name = text(body.name, 1, 100, "name"), business = text(body.businessName, 2, 100, "businessName");
      const industry = ["clinic","restaurant","salon","automobile","ecommerce","other"].includes(body.industry) ? body.industry : null;
      let zone = "UTC"; try { new Intl.DateTimeFormat("en", { timeZone: body.timezone || "UTC" }); zone = body.timezone || "UTC"; } catch {}
      checkPassword(pw, mail);
      const attemptId = await attempt("register", mail, ip);
      const hash = await hashPassword(pw);
      const workspaceId = crypto.randomUUID();
      const subdomain = `${slug(business)}-${workspaceId.slice(0, 6)}`;
      let token;
      try {
        token = await tx({ workspaceId }, async (t) => {
          const [u] = await t`insert into users(email,password_hash,full_name,password_changed_at) values (${mail},${hash},${name},now()) returning id`;
          await t`insert into workspaces(id,business_name,subdomain,status,plan_key,industry,timezone,auto_reply_enabled) values (${workspaceId},${business},${subdomain},'trial','starter',${industry},${zone},true)`;
          await t`insert into team_members(workspace_id,user_id,role) values (${workspaceId},${u.id},'owner')`;
          await t`insert into subscriptions(workspace_id,plan_key,status,provider,current_period_start,current_period_end) values (${workspaceId},'starter','trialing','manual',now(),now()+interval '14 days')`;
          await t`insert into usage_ledger(workspace_id,period_start,period_end,conversation_limit) select ${workspaceId},now(),now()+interval '1 month',conversations_per_month from plans where key='starter'`;
          await t`insert into user_preferences(user_id) values (${u.id})`;
          await t`insert into agent_profiles(workspace_id,health_rules) values (${workspaceId},${industry === "clinic"})`;
          await t`insert into billing_profiles(workspace_id,company_name,billing_email) values (${workspaceId},${business},${mail})`;
          await succeeded(t, attemptId);
          const tk = await startSession(t, req, u.id, workspaceId);
          await audit(t, { user: { id: u.id } }, "account_created", workspaceId);
          return tk;
        });
      } catch (e) {
        if (e.code === "23505") err(409, "account_exists", "An account with this email may already exist. Try to sign in.");
        throw e;
      }
      return json(req, { ok: true, workspaceId, sessionToken: token }, 201, { "Set-Cookie": cookieHeader(token) });
    }


    if (path === "/api/auth/trial" && method === "POST") {
      if (body.website) return json(req,{ok:true,emailed:false});
      const mail=emailOf(body.email), name=text(body.name,1,100,"name"), business=text(body.businessName,2,100,"businessName");
      if(!body.acceptTerms) err(400,"terms_required","Please accept the terms and privacy policy.",{acceptTerms:"Please accept."});
      const industry=["clinic","restaurant","salon","automobile","ecommerce","other"].includes(body.industry)?body.industry:null;
      let zone="UTC"; try{new Intl.DateTimeFormat("en",{timeZone:body.timezone||"UTC"});zone=body.timezone||"UTC";}catch{}
      const attemptId=await attempt("trial",mail,ip);
      const tempPw="Tmp-"+crypto.randomUUID().slice(0,12)+"!9";
      const hash=await hashPassword(tempPw); const workspaceId=crypto.randomUUID();
      const subdomain=`${slug(business)}-${workspaceId.slice(0,6)}`;
      try{ await tx({workspaceId},async(t)=>{
        const [u]=await t`insert into users(email,password_hash,full_name,password_changed_at,temporary_password_until) values (${mail},${hash},${name},now(),now()+interval '14 days') returning id`;
        await t`insert into workspaces(id,business_name,subdomain,status,plan_key,industry,timezone,auto_reply_enabled) values (${workspaceId},${business},${subdomain},'trial','starter',${industry},${zone},true)`;
        await t`insert into team_members(workspace_id,user_id,role) values (${workspaceId},${u.id},'owner')`;
        await t`insert into subscriptions(workspace_id,plan_key,status,provider,current_period_start,current_period_end) values (${workspaceId},'starter','trialing','manual',now(),now()+interval '14 days')`;
        await t`insert into usage_ledger(workspace_id,period_start,period_end,conversation_limit) select ${workspaceId},now(),now()+interval '1 month',conversations_per_month from plans where key='starter'`;
        await t`insert into user_preferences(user_id) values (${u.id})`;
        await t`insert into agent_profiles(workspace_id,health_rules) values (${workspaceId},${industry==="clinic"})`;
        await t`insert into billing_profiles(workspace_id,company_name,billing_email) values (${workspaceId},${business},${mail})`;
        await succeeded(t,attemptId); await audit(t,{user:{id:u.id}},"trial_created",workspaceId);
      }); }catch(e){ if(e.code==="23505") err(409,"account_exists","An account with this email may already exist. Try to sign in."); throw e; }
      // Email service not connected: honest emailed:false, temp password not returned.
      return json(req,{ok:true,emailed:false,workspaceId},201);
    }
    if (path === "/api/auth/login" && method === "POST") {
      const mail = emailOf(body.email), pw = text(body.password, 1, 128, "password");
      const attemptId = await attempt("login", mail, ip);
      const rows = await system((t) => t`select id,password_hash,mfa_enabled_at,disabled_at,is_company_admin from users where email=${mail}`);
      const u = rows[0];
      const ok = await verifyPassword(u?.password_hash, pw);
      if (!ok || u.disabled_at) err(401, "wrong_login", "The email or password is not correct.");
      const mfaPending=Boolean(u.mfa_enabled_at);
      const memberships = await tx({ userId: u.id }, (t) => t`select workspace_id from team_members where user_id=${u.id} order by created_at limit 1`);
      const token = await system(async (t) => {
        await succeeded(t, attemptId);
        const tk = await startSession(t, req, u.id, memberships[0]?.workspace_id || null);
        if(mfaPending){const h=await sha256hex(tk);await t`update sessions set mfa_pending=true where token_hash=decode(${h},'hex')`;}
        await t`update users set last_login_at=now() where id=${u.id}`;
        await audit(t, { user: { id: u.id } }, "login");
        return tk;
      });
      return json(req, { ok: true, sessionToken: token, mfaRequired: mfaPending }, 200, { "Set-Cookie": cookieHeader(token) });
    }

    // First company admin. Needs ADMIN_SETUP_TOKEN secret set by owner in
    // Supabase Edge Function secrets, and no company admin may exist yet.
    if (path === "/api/admin/bootstrap" && method === "POST") {
      const want = Deno.env.get("ADMIN_SETUP_TOKEN") || "";
      if (!want) err(501, "setup_not_connected", "Admin setup is not connected. Owner must set ADMIN_SETUP_TOKEN in Supabase Edge Function secrets first.");
      if (!body.setupToken || body.setupToken !== want) err(403, "wrong_setup_token", "Setup token is not correct.");
      const mail = emailOf(body.email), pw = text(body.password, 1, 128, "password"), name = text(body.name, 1, 100, "name");
      checkPassword(pw, mail);
      const hash = await hashPassword(pw);
      const userId = await system(async (t) => {
        const [n] = await t`select count(*)::int as n from users where is_company_admin`;
        if (n.n > 0) err(409, "admin_exists", "A company admin already exists. Bootstrap is closed.");
        const [u] = await t`insert into users(email,password_hash,full_name,is_company_admin,password_changed_at) values (${mail},${hash},${name},true,now()) returning id`;
        await t`insert into user_preferences(user_id) values (${u.id})`;
        await audit(t, { user: { id: u.id } }, "company_admin_created");
        return u.id;
      });
      return json(req, { ok: true, userId, next: "Remove ADMIN_SETUP_TOKEN secret now, then sign in with POST /api/auth/login." }, 201);
    }

    const ctx = await loadCtx(req);

    if (path === "/api/auth/me" && method === "GET") {
      if (!ctx.user) return json(req, { signedIn: false, mfaPending: false, signupOpen: ALLOW_SIGNUP });
      return json(req, { signedIn: true, firstPassword: ctx.firstPassword || null, user: ctx.user, workspaces: ctx.memberships, workspaceId: ctx.workspaceId, role: ctx.role, visit: ctx.visit || null, adminNeedsMfa: false, preferences: ctx.preferences || null });
    }

    if (path === "/api/auth/first-password" && method === "POST") { requireUser(ctx); const pw=text(body.password||body.newPassword,1,128,"password"); checkPassword(pw,ctx.user.email); const hash=await hashPassword(pw); await system(t=>t`update users set password_hash=${hash},password_changed_at=now(),temporary_password_until=null where id=${ctx.user.id}`); return json(req,{ok:true}); }
    if (path === "/api/auth/logout" && method === "POST") {
      if (ctx.sessionId) await system((t) => t`delete from sessions where id=${ctx.sessionId}`);
      return json(req, { ok: true }, 200, { "Set-Cookie": cookieHeader("", 0) });
    }
    if (path === "/api/auth/workspace" && method === "POST") {
      requireUser(ctx);
      if (!ctx.memberships.some((m) => m.id === body.workspaceId)) err(403, "workspace_access_denied", "You are not a member of this workspace.");
      await system((t) => t`update sessions set workspace_id=${body.workspaceId} where id=${ctx.sessionId}`);
      return json(req, { ok: true });
    }
    if (path === "/api/workspace" && method === "GET") {
      requireWorkspace(ctx);
      const v = await tx({ workspaceId: ctx.workspaceId, userId: ctx.user.id }, (t) => workspaceView(t, ctx.workspaceId));
      if (!v) err(404, "not_found", "Workspace not found.");
      return json(req, v);
    }

    // ---------- Account + Client dashboard ----------
    if (path === "/api/account/sessions" && method === "GET") { requireUser(ctx);
      const sessions = await system((t) => t`select id,ip_address::text as ip,user_agent as "userAgent",last_seen_at as "lastSeenAt",created_at as "createdAt",(id=${ctx.sessionId}) as current from sessions where user_id=${ctx.user.id} and expires_at>now() order by last_seen_at desc`);
      return json(req, { sessions }); }
    if (path === "/api/account/sessions/end-others" && method === "POST") { requireUser(ctx);
      await system(async (t) => { await t`delete from sessions where user_id=${ctx.user.id} and id<>${ctx.sessionId}`; await audit(t, ctx, "sessions_ended"); });
      return json(req, { ok: true }); }
    const sessRoute = path.match(/^\/api\/account\/sessions\/([0-9a-f-]{36})$/i);
    if (sessRoute && method === "DELETE") { requireUser(ctx);
      await system(async (t) => { await t`delete from sessions where id=${sessRoute[1]} and user_id=${ctx.user.id} and id<>${ctx.sessionId}`; await audit(t, ctx, "session_ended"); });
      return json(req, { ok: true }); }
    if (path === "/api/account/profile" && method === "PATCH") { requireUser(ctx); const name = text(body.name, 1, 100, "name");
      await system(async (t) => { await t`update users set full_name=${name},updated_at=now() where id=${ctx.user.id}`; await audit(t, ctx, "profile_changed"); });
      return json(req, { ok: true }); }
    if (path === "/api/account/preferences" && method === "PATCH") { requireUser(ctx);
      const preferences = await system(async (t) => { await t`insert into user_preferences(user_id) values (${ctx.user.id}) on conflict(user_id) do nothing`;
        const [p] = await t`update user_preferences set language=coalesce(${optText(body.language, 10)},language),palette=coalesce(${optText(body.palette, 40)},palette),color_mode=coalesce(${optText(body.colorMode, 20)},color_mode),timezone=coalesce(${optText(body.timezone, 80)},timezone),notifications=coalesce(${body.notifications ? JSON.stringify(body.notifications) : null}::jsonb,notifications),dashboard=coalesce(${body.dashboard ? JSON.stringify(body.dashboard) : null}::jsonb,dashboard) where user_id=${ctx.user.id} returning language,palette,color_mode as "colorMode",timezone,notifications,dashboard`; return p; });
      return json(req, { ok: true, preferences }); }
    if (path === "/api/account/password" && method === "POST") { requireUser(ctx); const cur = text(body.currentPassword, 1, 128, "currentPassword"); const pw = text(body.password || body.newPassword, 1, 128, "password"); checkPassword(pw, ctx.user.email);
      const rows = await system((t) => t`select password_hash from users where id=${ctx.user.id}`); if (!await verifyPassword(rows[0]?.password_hash, cur)) err(403, "wrong_password", "Current password is not correct.");
      const pwHash = await hashPassword(pw); await system(async (t) => { await t`update users set password_hash=${pwHash},password_changed_at=now(),updated_at=now() where id=${ctx.user.id}`; await t`delete from sessions where user_id=${ctx.user.id} and id<>${ctx.sessionId}`; await audit(t, ctx, "password_changed"); });
      return json(req, { ok: true }); }
    if (path === "/api/workspace" && method === "PATCH") { requireWorkspace(ctx, true); const name = text(body.businessName, 1, 100, "businessName");
      await tx({ workspaceId: ctx.workspaceId, userId: ctx.user.id }, async (t) => { await t`update workspaces set business_name=${name},updated_at=now() where id=${ctx.workspaceId}`; await audit(t, ctx, "business_name_changed", ctx.workspaceId, { businessName: name }); });
      return json(req, { ok: true }); }
    const clientDash = path.match(/^\/api\/client\/workspaces\/([0-9a-f-]{36})\/dashboard$/i);
    if (clientDash && method === "GET") { requireUser(ctx);
      const wid = clientDash[1]; if (!ctx.user.isCompanyAdmin && !ctx.memberships.some((m) => m.id === wid)) err(403, "workspace_access_denied", "You are not a member of this workspace.");
      const out = await tx({ companyAdmin: ctx.user.isCompanyAdmin, workspaceId: wid, userId: ctx.user.id }, async (t) => {
        const v = await workspaceView(t, wid); if (!v) return null;
        const [counts] = await t`select
          (select count(*)::int from conversations where workspace_id=${wid} and status='needs_human') as "needsHuman",
          (select count(*)::int from conversations where workspace_id=${wid} and status<>'resolved' and (status='needs_human' or team_read_at is null or last_message_at>team_read_at)) as "inboxWaiting",
          (select count(*)::int from bookings where workspace_id=${wid} and status in ('confirmed','rescheduled') and starts_at>now()-interval '2 hours' and starts_at<now()+interval '7 days') as "bookingsWeek",
          (select count(*)::int from orders where workspace_id=${wid} and status in ('new','pending','confirmed')) as "openOrders",
          (select count(*)::int from customer_invoices where workspace_id=${wid} and status in ('sent','partially_paid')) as "unpaidInvoices",
          (select count(*)::int from contacts where workspace_id=${wid}) as contacts`;
        const contacts = await t`select id,name,phone,email,channel,stage,created_at as "createdAt" from contacts where workspace_id=${wid} order by created_at desc limit 10`;
        const bookings = await t`select b.id,b.reference,c.name,b.service_name as service,b.starts_at as "startsAt",b.status from bookings b left join contacts c on c.id=b.contact_id where b.workspace_id=${wid} order by b.starts_at desc limit 10`;
        const orders = await t`select o.id,o.reference,c.name,o.total::float8 as total,o.currency,o.status,o.created_at as "createdAt" from orders o left join contacts c on c.id=o.contact_id where o.workspace_id=${wid} order by o.created_at desc limit 10`;
        return { ...v, counts, contacts: contacts.slice(0,5), conversations: [], bookings: bookings.slice(0,5), orders: orders.slice(0,5) };
      });
      if (!out) err(404, "not_found", "Workspace not found.");
      return json(req, out); }
    if (path === "/api/pending" && method === "GET") { requireWorkspace(ctx); const wid = ctx.workspaceId;
      const out = await tx({ companyAdmin: ctx.user.isCompanyAdmin, workspaceId: wid, userId: ctx.user.id }, async (t) => {
        const chats = await t`select cv.id,coalesce(c.name,'Website visitor') as name,cv.channel,cv.human_reason as reason,cv.last_message_at as at,(select body from messages m where m.conversation_id=cv.id and m.sender_type='customer' order by m.created_at desc limit 1) as text from conversations cv left join contacts c on c.id=cv.contact_id where cv.workspace_id=${wid} and cv.status='needs_human' order by cv.last_message_at limit 5`;
        const orders = await t`select o.id,o.reference,coalesce(c.name,'Customer') as name,o.total::float8 as total,o.currency,o.created_at as at from orders o left join contacts c on c.id=o.contact_id where o.workspace_id=${wid} and o.status in ('new','pending') order by o.created_at limit 5`;
        const invoices = await t`select id,number,customer_name as name,(total-paid_amount)::float8 as due,currency,due_date as at from customer_invoices where workspace_id=${wid} and status in ('sent','partially_paid') and due_date<current_date order by due_date limit 5`;
        const tasks = await t`select id,title,due_at as at from tasks where workspace_id=${wid} and status='open' and due_at<=now() order by due_at limit 5`.catch(() => []);
        const links = await t`select id,'erp' as kind,last_sync_at as at from erp_connections where workspace_id=${wid} and status='error' limit 5`;
        const [today] = await t`select (select count(*)::int from messages where workspace_id=${wid} and sender_type='ai' and created_at>=date_trunc('day',now())) as "aiReplies",(select count(*)::int from messages where workspace_id=${wid} and sender_type='human' and created_at>=date_trunc('day',now())) as "teamReplies"`;
        const bookings = await t`select b.id,coalesce(c.name,'Customer') as name,b.service_name as service,b.starts_at as "startsAt" from bookings b left join contacts c on c.id=b.contact_id where b.workspace_id=${wid} and b.status in ('confirmed','rescheduled') and b.starts_at>now()-interval '1 hour' order by b.starts_at limit 5`;
        const few = (items) => ({ total: items.length, items });
        return { chats: few(chats), unsent: few([]), orders: few(orders), invoices: few(invoices), tasks: few(tasks), links: few(links), today: { ...today, bookings } };
      });
      return json(req, out); }
    if (path === "/api/setup" && method === "GET") { requireWorkspace(ctx); const wid = ctx.workspaceId;
      const out = await tx({ companyAdmin: ctx.user.isCompanyAdmin, workspaceId: wid, userId: ctx.user.id }, async (t) => {
        const v = await workspaceView(t, wid); if (!v) return null;
        const [agent] = await t`select agent_name as name,tone,greeting,about,address,phone,delivery_info as "deliveryInfo",delivery_fee::float8 as "deliveryFee",free_delivery_over::float8 as "freeDeliveryOver",payment_info as "paymentInfo",extra_rules as "extraRules",handover_rule as "handoverRule",hours,health_rules as "healthRules",slot_minutes as "slotMinutes",slot_capacity as "slotCapacity",ai_model as model,ai_monthly_limit_usd::float8 as "monthlyLimitUsd",use_own_key as "useOwnKey" from agent_profiles where workspace_id=${wid}`;
        const products = await t`select id,name,description,price::float8 as price,currency,stock_status as "stockStatus",kind,duration_minutes as "durationMinutes",unit,active from products_services where workspace_id=${wid} order by name limit 200`;
        const faqs = await t`select id,question as q,answer as a,question,answer from faqs where workspace_id=${wid} order by created_at limit 200`;
        const [widgetRow] = await t`select public_key as "publicKey",enabled,colour,allowed_origins as "allowedOrigins",title from chat_widgets where workspace_id=${wid} limit 1`;
        const widget = widgetRow ? { key: widgetRow.publicKey, publicKey: widgetRow.publicKey, enabled: Boolean(widgetRow.enabled), colour: widgetRow.colour || "#2860F5", allowedOrigins: Array.isArray(widgetRow.allowedOrigins) ? widgetRow.allowedOrigins : [], title: widgetRow.title || ("Chat with " + v.workspace.businessName) } : { key: v.workspace.subdomain, publicKey: v.workspace.subdomain, enabled: true, colour: "#2860F5", allowedOrigins: [], title: "Chat with " + v.workspace.businessName };
        const marks = await t`select item,done from onboarding_marks where workspace_id=${wid}`;
        const markMap = Object.fromEntries(marks.map((m) => [m.item, m.done]));
        const items = ["services", "prices", "faq", "logo", "brand_colour", "team_email", "channel_access", "payment_courier"];
        return { ...v, agent: { name: v.workspace.businessName, timezone: v.workspace.timezone, currency: v.workspace.currency, ...(agent || {}), products, faqs }, widget, appUrl: "https://climeamai.meatnco.com", ai: { model: GEMINI_MODEL, limitUsd: agent?.monthlyLimitUsd || 10, spentUsd: v.aiCost || 0, inputTokens: 0, outputTokens: 0, calls: 0, useOwnKey: false, ownKeyHint: null, connected: Boolean(GEMINI_API_KEY), provider: GEMINI_API_KEY ? "gemini" : null, models: [{ key: GEMINI_MODEL, name: "Gemini 3.1 Flash-Lite" }] }, onboarding: items.map((item) => ({ item, done: markMap[item] || (item === "services" && products.length > 0) || (item === "faq" && faqs.length > 0), auto: ["services", "prices", "faq"].includes(item) })) };
      });
      if (!out) err(404, "not_found", "Workspace not found.");
      return json(req, out); }

    // ---------- Company Admin API: Overview, Customers, Billing, Requests, Customize, Audit, Setup ----------
    const connectedState = () => ({ ai: Boolean(GEMINI_API_KEY), email: Boolean(Deno.env.get("EMAIL_PROVIDER_API_KEY")), payment: Boolean(Deno.env.get("STRIPE_SECRET_KEY") || Deno.env.get("PAYPAL_CLIENT_ID")), meta: Boolean(Deno.env.get("META_APP_ID")), worker: new Date().toISOString() });
    const adminAlerts = (customers) => customers.flatMap((c) => {
      const o = [], add = (type, level, text) => o.push({ type, level, text, workspaceId: c.workspace.id, businessName: c.workspace.businessName });
      if (c.overdueInvoices) add("payment_failed", "high", "Payment has not arrived");
      if (c.credits.remaining <= 0 && c.workspace.status !== "paused") add("credits_finished", "high", "All credits are used, the AI agent has stopped");
      else if (c.credits.percentUsed >= 80) add("credits_low", "medium", c.credits.percentUsed + "% of credits used");
      if (c.workspace.status === "trial") add("trial_ending", "medium", "Trial customer needs setup");
      if (!/trial|paused/.test(c.workspace.status) && c.credits.walletUsd < 10) add("wallet_low", "medium", "WhatsApp wallet: $" + c.credits.walletUsd.toFixed(2));
      (c.erp || []).forEach((e) => { if (e.status === "error") add("erp_error", "medium", e.system + " sync error"); });
      if (c.tickets) add("support", "low", c.tickets + " open support question");
      return o;
    });
    if ((path === "/api/admin/dashboard" || path === "/api/admin/customers") && method === "GET") {
      requireAdmin(ctx);
      const cacheHit = adminCache.get("dashboard:" + ctx.user.id); if (cacheHit && Date.now() - cacheHit.at < 5000) return json(req, cacheHit.data);
      const out = await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => {
        const customers = (await WORKSPACE_SQL(t, null)).map(view).map((c) => { delete c.people; delete c.support; delete c.emails; delete c.invoices; delete c.alerts; return c; });
        const auditLogs = await t`select a.action,a.created_at as at,coalesce(u.full_name,u.email) as actor,w.business_name as business,a.detail from audit_logs a left join users u on u.id=a.actor_user_id left join workspaces w on w.id=a.workspace_id order by a.created_at desc limit 10`;
        const [enq] = await t`select count(*)::int as n from sales_enquiries where not handled`;
        return { customers, auditLogs, enquiries: enq.n };
      });
      const sum = (f) => Math.round(out.customers.reduce((n, c) => n + f(c), 0) * 100) / 100;
      const rank = { high: 0, medium: 1, low: 2 };
      const payload = { dashboard: "company_admin", totals: { customers: out.customers.length, mrrUsd: sum((c) => c.workspace.status === "active" ? c.plan.priceUsdMonthly : 0), revenue: sum((c) => c.money.revenue), cost: sum((c) => c.money.cost), profit: sum((c) => c.money.profit), aiCost: sum((c) => c.aiCost), openAmount: sum((c) => c.openAmount), trials: out.customers.filter((c) => c.workspace.status === "trial").length }, enquiries: out.enquiries, alerts: adminAlerts(out.customers).sort((a, b) => rank[a.level] - rank[b.level]), auditLogs: out.auditLogs, connected: connectedState(), customers: out.customers }; adminCache.set("dashboard:" + ctx.user.id, { at: Date.now(), data: payload }); return json(req, payload);
    }
    if (path === "/api/admin/settings" && method === "GET") {
      requireAdmin(ctx);
      const out = await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => {
        const settingsRows = await t`select key,value from platform_settings where key in ('billing','billing_email','payoneer','schedule')`;
        const map = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
        const coupons = await t`select code,percent_off::float8 as "percentOff",active from coupons order by code`;
        const enquiries = await t`select id,name,email,business,message,handled,created_at as at from sales_enquiries order by created_at desc limit 100`;
        const support = await t`select st.id,st.subject,st.body,st.status,st.created_at as at,w.business_name as business from support_tickets st join workspaces w on w.id=st.workspace_id order by st.created_at desc limit 100`;
        const reported = await t`select pa.id,pa.status,pa.provider_id as reference,i.id as "invoiceId",i.number,i.amount::float8 as amount,i.currency,w.business_name as business,bp.billing_email as email from payment_attempts pa join invoices i on i.id=pa.invoice_id join workspaces w on w.id=pa.workspace_id left join billing_profiles bp on bp.workspace_id=w.id where pa.provider='payoneer' and pa.status in ('requested','reported') order by pa.created_at desc limit 50`;
        return { map, coupons, enquiries, support, reported };
      });
      const billing = { fromName: "Climeam Billing", billingEmail: "billing@climeam.com", replyTo: "support@climeam.com", currency: "USD", taxLabel: "VAT", taxRate: 0, companyAddress: "", companyTaxId: "", paymentLink: "", footer: "Thank you for using Climeam.", fixedCostUsd: 3, paymentFeePercent: 5, ...(out.map.billing || {}) };
      return json(req, { payments: { stripe: null, paypal: null, payoneer: out.map.payoneer || { on: false, link: "" }, webhooks: { stripe: "https://climeamai.meatnco.com/webhooks/stripe", paypal: "https://climeamai.meatnco.com/webhooks/paypal", events: { stripe: ["checkout.session.completed", "checkout.session.async_payment_succeeded"], paypal: ["CHECKOUT.ORDER.APPROVED", "PAYMENT.CAPTURE.COMPLETED"] } } }, reported: out.reported, billing, schedule: out.map.schedule || { invoiceDaysBefore: 3, reminderDaysBefore: 1, retryDays: [1, 3, 5], graceDays: 7 }, kinds: ["invoice", "reminder", "receipt", "payment_failed", "credit_low", "credit_finished", "renewal", "trial_ending", "paused", "cancellation", "reactivation"], coupons: out.coupons, ai: { hint: null, provider: GEMINI_API_KEY ? "gemini" : null, model: GEMINI_API_KEY ? GEMINI_MODEL : null, connected: Boolean(GEMINI_API_KEY) }, connected: connectedState(), enquiries: out.enquiries, support: out.support });
    }
    if (path === "/api/admin/settings/billing" && method === "PUT") {
      requireAdmin(ctx);
      const billing = { fromName: optText(body.fromName, 100) || "Climeam Billing", billingEmail: emailOf(body.billingEmail || "billing@climeam.com"), replyTo: body.replyTo ? emailOf(body.replyTo) : "", paymentLink: optText(body.paymentLink, 500) || "", currency: (optText(body.currency, 3) || "USD").toUpperCase(), taxLabel: ["VAT", "GST", "Tax"].includes(body.taxLabel) ? body.taxLabel : "VAT", taxRate: Math.min(100, Math.max(0, Number(body.taxRate) || 0)), companyTaxId: optText(body.companyTaxId, 100) || "", fixedCostUsd: Math.max(0, Number(body.fixedCostUsd) || 0), paymentFeePercent: Math.max(0, Number(body.paymentFeePercent) || 0), companyAddress: optText(body.companyAddress, 500) || "", footer: optText(body.footer, 500) || "" };
      await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => { await t`insert into platform_settings(key,value,updated_by) values ('billing',${JSON.stringify(billing)}::jsonb,${ctx.user.id}) on conflict(key) do update set value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`; await audit(t, ctx, "billing_settings_changed"); });
      return json(req, { ok: true, billing });
    }
    if (path === "/api/admin/test-email" && method === "POST") { requireAdmin(ctx); return json(req, { error: "not_connected", message: "Email service is not connected yet. No test email was sent." }, 501); }
    if (path === "/api/admin/payments/payoneer" && method === "PUT") {
      requireAdmin(ctx); const value = { on: Boolean(body.on), link: optText(body.link, 500) || "" };
      await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => { await t`insert into platform_settings(key,value,updated_by) values ('payoneer',${JSON.stringify(value)}::jsonb,${ctx.user.id}) on conflict(key) do update set value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`; await audit(t, ctx, "payoneer_settings_changed", null, { on: value.on }); });
      return json(req, { ok: true, payoneer: value });
    }
    const payRoute = path.match(/^\/api\/admin\/payments\/(stripe|paypal)$/);
    if (payRoute && (method === "PUT" || method === "DELETE")) { requireAdmin(ctx); return json(req, { error: "not_connected", message: payRoute[1] + " is not connected in the pilot API yet. No key was saved." }, 501); }
    if (path === "/api/admin/ai-key" && (method === "PUT" || method === "DELETE")) { requireAdmin(ctx); return json(req, { error: "not_connected", message: "Gemini is connected from Supabase secret. Claude key saving is not connected in pilot API." }, 501); }
    if (path === "/api/admin/coupons" && method === "POST") {
      requireAdmin(ctx); const code = text(body.code, 3, 30, "code").toUpperCase(); const percentOff = Number(body.percentOff);
      if (!/^[A-Z0-9_-]{3,30}$/.test(code)) err(400, "invalid_input", "Use capital letters and numbers.", { code: "Use capital letters and numbers." });
      if (!(percentOff >= 1 && percentOff <= 100)) err(400, "invalid_input", "Enter 1 to 100.", { percentOff: "Enter 1 to 100." });
      await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => { await t`insert into coupons(code,percent_off,active,created_by) values (${code},${percentOff},true,${ctx.user.id}) on conflict(code) do update set percent_off=excluded.percent_off,active=true`; await audit(t, ctx, "coupon_saved", null, { code, percentOff }); });
      return json(req, { ok: true }, 201);
    }
    const couponRoute = path.match(/^\/api\/admin\/coupons\/(.+)$/);
    if (couponRoute && method === "PUT") { requireAdmin(ctx); const code = decodeURIComponent(couponRoute[1]).toUpperCase();
      await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => { await t`update coupons set active=${Boolean(body.active)} where code=${code}`; await audit(t, ctx, "coupon_changed", null, { code, active: Boolean(body.active) }); });
      return json(req, { ok: true }); }
    const enqRoute = path.match(/^\/api\/admin\/enquiries\/([0-9a-f-]{36})$/i);
    if (enqRoute && method === "PATCH") { requireAdmin(ctx);
      await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => { await t`update sales_enquiries set handled=${Boolean(body.handled)} where id=${enqRoute[1]}`; await audit(t, ctx, "enquiry_changed", null, { id: enqRoute[1], handled: Boolean(body.handled) }); });
      return json(req, { ok: true }); }
    const supRoute = path.match(/^\/api\/admin\/support\/([0-9a-f-]{36})$/i);
    if (supRoute && method === "PATCH") { requireAdmin(ctx); const status = body.status === "closed" ? "closed" : "open";
      await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => { const [r] = await t`update support_tickets set status=${status},updated_at=now() where id=${supRoute[1]} returning workspace_id`; if (!r) err(404, "not_found", "Support question not found."); await audit(t, ctx, "support_changed", r.workspace_id, { id: supRoute[1], status }); });
      return json(req, { ok: true }); }
    if (path === "/api/admin/customize" && method === "GET") {
      requireAdmin(ctx); const scope = url.searchParams.get("scope") === "site" ? "site" : "client"; const ws = url.searchParams.get("workspaceId");
      if (ws && !/^[0-9a-f-]{36}$/i.test(ws)) err(400, "invalid_input", "Check workspaceId.");
      const out = await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => {
        const rows = ws ? await t`select id,value,created_at as at from customizations where scope=${scope} and workspace_id=${ws} order by id desc limit 30` : await t`select id,value,created_at as at from customizations where scope=${scope} and workspace_id is null order by id desc limit 30`;
        const everybody = ws ? await t`select value from customizations where scope=${scope} and workspace_id is null order by id desc limit 1` : [];
        return { version: rows[0] ? String(rows[0].id) : "0", value: rows[0]?.value || {}, everybody: everybody[0]?.value || {}, history: rows.map((r) => ({ id: String(r.id), at: r.at, by: "Climeam staff" })) };
      });
      return json(req, out);
    }
    if (path === "/api/admin/customize" && method === "PUT") {
      requireAdmin(ctx); const scope = body.scope === "site" ? "site" : "client"; const ws = scope === "site" ? null : (body.workspaceId || null);
      if (ws && !/^[0-9a-f-]{36}$/i.test(ws)) err(400, "invalid_input", "Check workspaceId.");
      if (!body.value || typeof body.value !== "object" || Array.isArray(body.value) || JSON.stringify(body.value).length > 200000) err(400, "invalid_input", "Check customization value.");
      const out = await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => {
        const [r] = await t`insert into customizations(scope,workspace_id,value,created_by) values (${scope},${ws},${JSON.stringify(body.value)}::jsonb,${ctx.user.id}) returning id`;
        await audit(t, ctx, "customize_published", ws, { scope, version: String(r.id) }); return { ok: true, version: String(r.id) };
      });
      return json(req, out);
    }
    if (path === "/api/admin/customize/restore" && method === "POST") {
      requireAdmin(ctx); const scope = body.scope === "site" ? "site" : "client"; const ws = scope === "site" ? null : (body.workspaceId || null); const version = String(body.version || "0");
      const out = await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => {
        let value = {};
        if (version !== "0") { const [r] = await t`select value from customizations where id=${Number(version)} and scope=${scope} and workspace_id is not distinct from ${ws}`; if (!r) err(404, "not_found", "Version not found."); value = r.value; }
        const [r] = await t`insert into customizations(scope,workspace_id,value,created_by) values (${scope},${ws},${JSON.stringify(value)}::jsonb,${ctx.user.id}) returning id`;
        await audit(t, ctx, "customize_restored", ws, { scope, fromVersion: version, version: String(r.id) }); return { ok: true, version: String(r.id) };
      });
      return json(req, out);
    }
    const langRoute = path.match(/^\/api\/admin\/languages\/([a-z]{2})$/);
    if (langRoute && method === "GET") { requireAdmin(ctx);
      const translations = await tx({ companyAdmin: true, userId: ctx.user.id }, (t) => t`select source,target from translations where language_code=${langRoute[1]} order by source limit 500`);
      return json(req, { translations }); }
    if (langRoute && method === "PUT") { requireAdmin(ctx); const source = text(body.source, 1, 2000, "source"); const target = optText(body.target, 2000);
      await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => { await t`insert into languages(code,enabled,updated_by) values (${langRoute[1]},true,${ctx.user.id}) on conflict(code) do update set updated_by=excluded.updated_by,updated_at=now()`;
        if (target) await t`insert into translations(language_code,source,target,updated_by) values (${langRoute[1]},${source},${target},${ctx.user.id}) on conflict(language_code,source) do update set target=excluded.target,updated_by=excluded.updated_by,updated_at=now()`;
        else await t`delete from translations where language_code=${langRoute[1]} and source=${source}`;
        await audit(t, ctx, "translation_changed", null, { language: langRoute[1] }); });
      return json(req, { ok: true }); }
    if (path === "/api/admin/password-reset-link" && method === "POST") {
      requireAdmin(ctx); const mail = emailOf(body.email); const token = b64(crypto.getRandomValues(new Uint8Array(32))); const hash = await sha256hex(token);
      const out = await system(async (t) => { const [u] = await t`select id,email from users where email=${mail} and disabled_at is null`; if (!u) err(404, "not_found", "Account not found.");
        await t`update one_time_links set used_at=now() where user_id=${u.id} and kind='password_reset' and used_at is null`;
        const [l] = await t`insert into one_time_links(token_hash,kind,user_id,created_by,expires_at) values (decode(${hash},'hex'),'password_reset',${u.id},${ctx.user.id},now()+interval '24 hours') returning expires_at`;
        await audit(t, ctx, "password_reset_link_created", null, { userId: u.id }); return { email: u.email, expiresAt: l.expires_at }; });
      return json(req, { ok: true, ...out, link: "https://climeamai.meatnco.com/#link=" + token }, 201);
    }
    if (path === "/api/admin/visit/end" && method === "POST") { requireAdmin(ctx);
      const out = await system(async (t) => { const [s] = await t`select visit_workspace_id from sessions where id=${ctx.sessionId}`; await t`update sessions set visit_workspace_id=null,visit_until=null,workspace_id=null where id=${ctx.sessionId}`; await audit(t, ctx, "staff_visit_ended", s?.visit_workspace_id || null); return { workspaceId: s?.visit_workspace_id || null }; });
      return json(req, { ok: true, ...out }); }
    const invAction = path.match(/^\/api\/admin\/invoices\/([0-9a-f-]{36})\/(paid|resend|void|refund)$/i);
    if (invAction && method === "POST") { requireAdmin(ctx); const action = invAction[2];
      const out = await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => {
        const [inv] = await t`select * from invoices where id=${invAction[1]} for update`; if (!inv) err(404, "not_found", "Invoice not found.");
        if (action === "paid") { await t`update invoices set status='paid',paid_at=now() where id=${inv.id}`; await t`update workspaces set status='active',updated_at=now() where id=${inv.workspace_id} and status in ('past_due','paused')`; await t`insert into payments(workspace_id,invoice_id,provider,amount,currency,status) values (${inv.workspace_id},${inv.id},'manual',${inv.amount},${inv.currency || "USD"},'succeeded')`; }
        if (action === "void") await t`update invoices set status='void' where id=${inv.id}`;
        if (action === "refund") { if (!optText(body.note, 1000)) err(400, "invalid_input", "Write why the money goes back.", { note: "Write why the money goes back." }); await t`update invoices set status='refunded',note=${optText(body.note, 1000)} where id=${inv.id}`; }
        if (action === "resend") { const [bp] = await t`select billing_email from billing_profiles where workspace_id=${inv.workspace_id}`; await t`insert into emails(workspace_id,sender,kind,to_email,subject,html,body_text,status,error) values (${inv.workspace_id},'climeam','invoice',${bp?.billing_email || ctx.user.email},${"Invoice " + (inv.number || inv.id)},'',${"Invoice " + (inv.number || "") + " amount " + inv.amount},'not_connected','Email service not connected')`; }
        await audit(t, ctx, "invoice_" + action, inv.workspace_id, { invoiceId: inv.id, number: inv.number }); return { ok: true, status: action === "resend" ? "not_connected" : action };
      });
      return json(req, out); }
    const adminWs = path.match(/^\/api\/admin\/workspaces\/([0-9a-f-]{36})(?:\/([a-z-]+))?$/i);
    if (adminWs && method === "GET" && !adminWs[2]) {
      requireAdmin(ctx);
      const out = await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => {
        const v = await workspaceView(t, adminWs[1]); if (!v) return null;
        v.people = await t`select coalesce(u.full_name,u.email) as name,u.email,m.role,(u.mfa_enabled_at is not null) as "mfaEnabled" from team_members m join users u on u.id=m.user_id where m.workspace_id=${adminWs[1]} order by m.created_at`;
        v.support = await t`select id,subject,body,status,created_at as at from support_tickets where workspace_id=${adminWs[1]} order by created_at desc limit 50`;
        v.invoices = await t`select id,number,coalesce(lines,'[]'::jsonb) as items,amount::float8 as total,due_at as "dueDate",status from invoices where workspace_id=${adminWs[1]} order by created_at desc limit 50`;
        v.emails = await t`select kind,to_email as to,status,created_at as at from emails where workspace_id=${adminWs[1]} and sender='climeam' order by created_at desc limit 50`;
        v.alerts = adminAlerts([v]); return v;
      });
      if (!out) err(404, "not_found", "Customer not found.");
      return json(req, out);
    }
    if (adminWs && adminWs[2]) {
      requireAdmin(ctx); const wid = adminWs[1], action = adminWs[2];
      const result = await tx({ companyAdmin: true, userId: ctx.user.id }, async (t) => {
        const [exists] = await t`select id from workspaces where id=${wid}`; if (!exists) err(404, "not_found", "Customer not found.");
        if (action === "service-access" && method === "PATCH") {
          const services = body.services || {}; for (const [service, allowed] of Object.entries(services)) { if (!SERVICE_KEYS.includes(service) || typeof allowed !== "boolean") err(400, "invalid_input", "Check service access.");
            await t`insert into service_access(workspace_id,service_key,allowed,source,changed_by) values (${wid},${service},${allowed},'admin_override',${ctx.user.id}) on conflict (workspace_id,service_key) do update set allowed=excluded.allowed,source='admin_override',changed_by=excluded.changed_by,updated_at=now()`; }
          await audit(t, ctx, "service_access_changed", wid, services);
        } else if (action === "services" && method === "PATCH") {
          if (!SERVICE_KEYS.includes(body.service) || typeof body.allowed !== "boolean") err(400, "invalid_input", "Choose a service and allowed true or false.");
          await t`insert into service_access(workspace_id,service_key,allowed,source,changed_by) values (${wid},${body.service},${body.allowed},'admin_override',${ctx.user.id}) on conflict (workspace_id,service_key) do update set allowed=excluded.allowed,source='admin_override',changed_by=excluded.changed_by,updated_at=now()`;
          await audit(t, ctx, "service_access_changed", wid, { service: body.service, allowed: body.allowed });
        } else if (action === "credits" && (method === "POST" || method === "PATCH")) {
          const add = Number(body.addConversations ?? body.addCredits ?? 0), wallet = Number(body.walletTopUpUsd ?? 0), limit = body.conversationLimit;
          if (!add && !wallet && limit === undefined) err(400, "invalid_input", "Enter an amount to add.");
          const [led] = await t`select id from usage_ledger where workspace_id=${wid} order by period_start desc limit 1 for update`; if (!led) err(404, "not_found", "No credit ledger for this customer.");
          if (limit !== undefined) await t`update usage_ledger set conversation_limit=${Math.max(0, Math.floor(Number(limit) || 0))},updated_at=now() where id=${led.id}`;
          if (add) await t`update usage_ledger set conversation_limit=conversation_limit+${Math.floor(add)},updated_at=now() where id=${led.id}`;
          if (wallet) { await t`update usage_ledger set wallet_balance_usd=wallet_balance_usd+${wallet},updated_at=now() where id=${led.id}`; await t`insert into wallet_transactions(workspace_id,amount_usd,kind,note,created_by) values (${wid},${wallet},'top_up','Admin wallet top-up',${ctx.user.id})`.catch(() => {}); }
          await audit(t, ctx, "credits_changed", wid, { addConversations: add || null, walletTopUpUsd: wallet || null, conversationLimit: limit ?? null });
        } else if (action === "limits" && method === "PATCH") {
          await t`update workspaces set crm_level_override=${["simple", "standard", "advanced"].includes(body.crmLevel) ? body.crmLevel : null},team_seats_override=${body.teamSeats ? Math.max(1, Math.floor(Number(body.teamSeats))) : null},admin_note=${optText(body.note, 2000)},updated_at=now() where id=${wid}`;
          if (body.conversationLimit !== undefined) await t`update usage_ledger set conversation_limit=${Math.max(0, Math.floor(Number(body.conversationLimit) || 0))},updated_at=now() where id=(select id from usage_ledger where workspace_id=${wid} order by period_start desc limit 1)`;
          await audit(t, ctx, "limits_changed", wid, { crmLevel: body.crmLevel || null, teamSeats: body.teamSeats || null, conversationLimit: body.conversationLimit ?? null, aiLimitUsd: body.aiLimitUsd ?? null });
        } else if (action === "plan" && method === "PATCH") {
          if (!PLANS[body.planKey]) err(400, "invalid_input", "Check plan.");
          const [old] = await t`select plan_key from workspaces where id=${wid}`; const [np] = await t`select conversations_per_month from plans where key=${body.planKey}`; const [op] = await t`select conversations_per_month from plans where key=${old.plan_key}`;
          await t`update workspaces set plan_key=${body.planKey},updated_at=now() where id=${wid}`; await t`update subscriptions set plan_key=${body.planKey},updated_at=now() where id=(select id from subscriptions where workspace_id=${wid} order by created_at desc limit 1)`;
          await t`update usage_ledger set conversation_limit=greatest(0,conversation_limit+${np.conversations_per_month - op.conversations_per_month}),updated_at=now() where id=(select id from usage_ledger where workspace_id=${wid} order by period_start desc limit 1)`;
          await audit(t, ctx, "plan_changed", wid, { from: old.plan_key, to: body.planKey });
        } else if (action === "status" && method === "PATCH") {
          if (!["trial", "active", "past_due", "paused", "cancelled"].includes(body.status)) err(400, "invalid_input", "Check status.");
          await t`update workspaces set status=${body.status},updated_at=now() where id=${wid}`; await audit(t, ctx, "status_changed", wid, { status: body.status });
        } else if (action === "billing" && method === "PATCH") {
          await t`insert into billing_profiles(workspace_id) values (${wid}) on conflict(workspace_id) do nothing`;
          if ("autoBilling" in body) await t`update billing_profiles set auto_billing=${Boolean(body.autoBilling)},updated_at=now() where workspace_id=${wid}`;
          if ("couponCode" in body) { const code = body.couponCode ? String(body.couponCode).toUpperCase() : null; if (code) { const [c] = await t`select code from coupons where code=${code} and active`; if (!c) err(400, "invalid_input", "This coupon does not exist.", { couponCode: "This coupon does not exist." }); } await t`update billing_profiles set coupon_code=${code},updated_at=now() where workspace_id=${wid}`; }
          await audit(t, ctx, "billing_changed", wid, body);
        } else if (action === "invoices" && method === "POST") {
          const title = text(body.title, 1, 160, "title"); const amount = money(body.amount);
          const [seq] = await t`select nextval('platform_invoice_number') as n`; const number = "CLM-" + seq.n;
          const [inv] = await t`insert into invoices(workspace_id,number,kind,lines,subtotal,amount,currency,status,issued_at,due_at) values (${wid},${number},'other',${JSON.stringify([{ name: title, amount }])}::jsonb,${amount},${amount},'USD','open',now(),now()+interval '7 days') returning id,number,amount::float8 as total,status,due_at as "dueDate"`;
          await audit(t, ctx, "invoice_created", wid, { number, amount }); return { ok: true, invoice: inv };
        } else if (action === "details" && method === "PATCH") {
          const industry = optText(body.industry, 40); let zone = "UTC"; try { new Intl.DateTimeFormat("en", { timeZone: body.timezone || "UTC" }); zone = body.timezone || "UTC"; } catch {}
          await t`update workspaces set business_name=${text(body.businessName, 1, 100, "businessName")},industry=${industry},currency=${(optText(body.currency, 3) || "USD").toUpperCase()},timezone=${zone},updated_at=now() where id=${wid}`;
          await audit(t, ctx, "business_details_changed", wid, { businessName: body.businessName, industry, currency: body.currency, timezone: zone });
        } else if (action === "visit" && method === "POST") {
          await t`update sessions set workspace_id=${wid},visit_workspace_id=${wid},visit_until=now()+interval '1 hour' where id=${ctx.sessionId}`;
          await audit(t, ctx, "staff_visit_started", wid, { reason: optText(body.reason, 200) }); return { ok: true, workspaceId: wid };
        } else err(404, "not_found", "Admin action not found.");
        return await workspaceView(t, wid);
      });
      return json(req, result?.ok ? result : { ok: true, ...(result || {}) });
    }

    if (path === "/api/crm/contacts" && method === "GET") {
      requireWorkspace(ctx);
      const [limit, offset] = page(url);
      const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
      const out = await tx({ workspaceId: ctx.workspaceId, userId: ctx.user.id }, async (t) => {
        const contacts = await t`select id,name,phone,email,channel,stage,assigned_to as "assignedTo",notes,address,opt_in_at as "optInAt",opted_out_at as "optedOutAt",'[]'::jsonb as tags,last_contact_at as "lastContactAt",created_at as "createdAt",updated_at as "updatedAt"
          from contacts where workspace_id=${ctx.workspaceId} and (${q}='' or name ilike ${"%" + q + "%"} or phone ilike ${"%" + q + "%"} or email ilike ${"%" + q + "%"})
          order by created_at desc, id limit ${limit} offset ${offset}`;
        const [n] = await t`select count(*)::int as n from contacts where workspace_id=${ctx.workspaceId}`;
        return { contacts, total: n.n };
      });
      return json(req, out);
    }
    if (path === "/api/crm/contacts" && method === "POST") {
      requireWorkspace(ctx, true);
      const name = text(body.name, 1, 120, "name");
      const stage = ["new","contacted","booked","ordered","won","lost"].includes(body.stage) ? body.stage : "new";
      const contact = await tx({ workspaceId: ctx.workspaceId, userId: ctx.user.id }, async (t) => {
        const [c] = await t`insert into contacts(workspace_id,name,phone,email,channel,stage,notes,address)
          values (${ctx.workspaceId},${name},${optText(body.phone, 40)},${optText(body.email, 200)},${optText(body.channel, 40)},${stage},${optText(body.notes, 2000)},${optText(body.address, 300)})
          returning id,name,phone,email,channel,stage,created_at as "createdAt"`;
        await audit(t, ctx, "contact_created", ctx.workspaceId, { contactId: c.id });
        return c;
      });
      return json(req, { contact }, 201);
    }

    // Admin creates one-time password setup/reset link. Token returned once to admin only.
    const resetReq=path.match(/^\/api\/admin\/users\/([0-9a-f-]{36})\/password-reset-link$/i);
    if(resetReq&&method==='POST'){ requireAdmin(ctx); const token=b64(crypto.getRandomValues(new Uint8Array(32))); const hash=await sha256hex(token);
      const out=await system(async(t)=>{ const [u]=await t`select id,email from users where id=${resetReq[1]} and disabled_at is null`; if(!u) err(404,'not_found','User not found.');
        await t`update one_time_links set used_at=now() where user_id=${u.id} and kind='password_reset' and used_at is null`;
        const [l]=await t`insert into one_time_links(token_hash,kind,user_id,created_by,expires_at) values (decode(${hash},'hex'),'password_reset',${u.id},${ctx.user.id},now()+interval '24 hours') returning expires_at`;
        await audit(t,ctx,'password_reset_link_created',null,{userId:u.id}); return {email:u.email,expiresAt:l.expires_at}; });
      return json(req,{ok:true,...out,resetToken:token,resetPath:'/#link='+token,link:'https://climeamai.meatnco.com/#link='+token,note:'Show this link to the user through a safe channel. It works once and expires in 24 hours.'},201); }
    if(path==='/api/auth/link/check'&&method==='POST'){ const token=text(body.token,20,200,'token'); const hash=await sha256hex(token);
      const rows=await system(t=>t`select l.kind,u.email,l.expires_at from one_time_links l join users u on u.id=l.user_id where l.token_hash=decode(${hash},'hex') and l.kind='password_reset' and l.used_at is null and l.expires_at>now() and u.disabled_at is null`);
      if(!rows[0]) err(400,'invalid_reset_token','This password link is invalid or expired.');
      return json(req,{ok:true,kind:rows[0].kind,email:rows[0].email,expiresAt:rows[0].expires_at}); }
    if((path==='/api/auth/password-reset'||path==='/api/auth/link/use')&&method==='POST'){ const token=text(body.token,20,200,'token'); const pw=text(body.newPassword||body.password,1,128,'password'); const hash=await sha256hex(token);
      const rows=await system(t=>t`select l.id,l.user_id,u.email from one_time_links l join users u on u.id=l.user_id where l.token_hash=decode(${hash},'hex') and l.kind='password_reset' and l.used_at is null and l.expires_at>now() and u.disabled_at is null`);
      if(!rows[0]) err(400,'invalid_reset_token','This password link is invalid or expired.'); checkPassword(pw,rows[0].email); const pwHash=await hashPassword(pw);
      await system(async(t)=>{ await t`update users set password_hash=${pwHash},password_changed_at=now(),updated_at=now() where id=${rows[0].user_id}`; await t`update one_time_links set used_at=now() where id=${rows[0].id}`; await t`delete from sessions where user_id=${rows[0].user_id}`; await audit(t,{user:{id:rows[0].user_id}},'password_reset_completed'); });
      return json(req,{ok:true,next:'sign_in',message:'Password changed. Please sign in.'}); }
    if(path==='/api/auth/password/change'&&method==='POST'){ requireUser(ctx); const cur=text(body.currentPassword,1,128,'currentPassword'); const pw=text(body.newPassword,1,128,'newPassword'); checkPassword(pw,ctx.user.email);
      const rows=await system(t=>t`select password_hash from users where id=${ctx.user.id}`); if(!await verifyPassword(rows[0]?.password_hash,cur)) err(403,'wrong_password','Current password is not correct.');
      const pwHash=await hashPassword(pw); await system(async(t)=>{ await t`update users set password_hash=${pwHash},password_changed_at=now(),updated_at=now() where id=${ctx.user.id}`; await t`delete from sessions where user_id=${ctx.user.id} and id<>${ctx.sessionId}`; await audit(t,ctx,'password_changed'); }); return json(req,{ok:true}); }

    if(path==='/api/bookings'&&method==='GET'){ requireWorkspace(ctx); const [limit,offset]=page(url);
      const bookings=await tx({workspaceId:ctx.workspaceId,userId:ctx.user.id},t=>t`select b.id,b.reference,b.contact_id as "contactId",c.name,c.phone,b.service_name as "serviceName",b.staff_name as "staffName",b.starts_at as "startsAt",b.ends_at as "endsAt",b.status,b.source_channel as source,b.party_size as "partySize",b.notes,b.created_at as "createdAt" from bookings b left join contacts c on c.id=b.contact_id where b.workspace_id=${ctx.workspaceId} order by b.starts_at desc limit ${limit} offset ${offset}`);
      return json(req,{bookings}); }
    if(path==='/api/bookings'&&method==='POST'){ requireWorkspace(ctx,true); const starts=body.startsAt?new Date(body.startsAt):(body.date&&body.time?new Date(`${body.date}T${body.time}:00`):new Date(NaN)); if(isNaN(starts)) err(400,'invalid_input','Check startsAt.',{startsAt:'Use a valid date and time.'});
      const mins=Math.min(1440,Math.max(5,Number(body.durationMinutes)||60)); const ends=body.endsAt?new Date(body.endsAt):new Date(starts.getTime()+mins*60000); if(isNaN(ends)||ends<=starts) err(400,'invalid_input','Check endsAt.');
      const status=['confirmed','rescheduled','cancelled','completed','no_show'].includes(body.status)?body.status:'confirmed';
      const booking=await tx({workspaceId:ctx.workspaceId,userId:ctx.user.id},async(t)=>{ const contact=await ensureContact(t,ctx.workspaceId,body); const ref=await nextRef(t,ctx.workspaceId,'booking','BK');
        const [b]=await t`insert into bookings(workspace_id,contact_id,service_name,staff_name,starts_at,ends_at,status,source_channel,notes,reference,party_size,reminder_at) values (${ctx.workspaceId},${contact?.id||null},${optText(body.serviceName||body.service,160)},${optText(body.staffName,120)},${starts.toISOString()},${ends.toISOString()},${status},${optText(body.sourceChannel,40)||'manual'},${optText(body.notes,2000)},${ref},${Number.isInteger(body.partySize)?body.partySize:null},${new Date(starts.getTime()-86400000).toISOString()}) returning id,reference,contact_id as "contactId",service_name as "serviceName",starts_at as "startsAt",ends_at as "endsAt",status,created_at as "createdAt"`;
        if(contact) await t`update contacts set stage='booked',last_contact_at=now() where id=${contact.id}`; await audit(t,ctx,'booking_created',ctx.workspaceId,{bookingId:b.id,reference:ref}); return b; });
      return json(req,{booking},201); }

    if(path==='/api/orders'&&method==='POST'){ requireWorkspace(ctx,true); const items=itemsOf(body); const subtotal=items.reduce((n,x)=>n+x.quantity*x.unitPrice,0); const discount=money(body.discount??0,'discount'); const delivery=money(body.deliveryCharge??0,'deliveryCharge'); const tax=money(body.tax??0,'tax'); const total=Math.max(0,subtotal-discount+delivery+tax);
      const order=await tx({workspaceId:ctx.workspaceId,userId:ctx.user.id},async(t)=>{ const contact=await ensureContact(t,ctx.workspaceId,body); const ref=await nextRef(t,ctx.workspaceId,'order','ORD');
        const [o]=await t`insert into orders(workspace_id,contact_id,source_channel,status,subtotal,delivery_charge,total,currency,payment_status,delivery_address,reference,discount,tax,notes,payment_method) values (${ctx.workspaceId},${contact?.id||null},${optText(body.sourceChannel,40)||'manual'},${optText(body.status,40)||'new'},${subtotal},${delivery},${total},${optText(body.currency,10)||'USD'},${optText(body.paymentStatus,40)||'unpaid'},${optText(body.deliveryAddress||body.address,300)||contact?.address||null},${ref},${discount},${tax},${optText(body.notes,2000)},${optText(body.paymentMethod,60)}) returning id,reference,contact_id as "contactId",status,subtotal::float8 as subtotal,delivery_charge::float8 as "deliveryCharge",discount::float8 as discount,tax::float8 as tax,total::float8 as total,currency,payment_status as "paymentStatus",created_at as "createdAt"`;
        for(const x of items) await t`insert into order_items(order_id,product_id,name,quantity,unit_price,workspace_id) values (${o.id},${x.productId},${x.name},${x.quantity},${x.unitPrice},${ctx.workspaceId})`;
        if(contact) await t`update contacts set stage='ordered',last_contact_at=now() where id=${contact.id}`; await audit(t,ctx,'order_created',ctx.workspaceId,{orderId:o.id,reference:ref,total}); return {...o,items}; });
      return json(req,{order},201); }

    if(path==='/api/invoices'&&method==='POST'){ requireWorkspace(ctx,true);
      if(!body.items&&(body.orderId||body.bookingId)){ const src=await tx({workspaceId:ctx.workspaceId,userId:ctx.user.id},async(t)=>{
        if(body.orderId){const [o]=await t`select o.*,c.name,c.phone,c.email,c.address from orders o left join contacts c on c.id=o.contact_id where o.id=${body.orderId} and o.workspace_id=${ctx.workspaceId}`;if(!o)err(404,'not_found','Order not found.');
          const items=await t`select name,quantity::float8 as quantity,unit_price::float8 as "unitPrice" from order_items where order_id=${o.id}`;
          return {contactId:o.contact_id,customerName:o.name||'Customer',phone:o.phone,email:o.email,address:o.delivery_address||o.address,items,discount:Number(o.discount||0),deliveryCharge:Number(o.delivery_charge||0),currency:o.currency,notes:'Order '+o.reference};}
        const [b]=await t`select b.*,c.name,c.phone,c.email,c.address from bookings b left join contacts c on c.id=b.contact_id where b.id=${body.bookingId} and b.workspace_id=${ctx.workspaceId}`;if(!b)err(404,'not_found','Booking not found.');
        const [pr]=await t`select name,price::float8 as price from products_services where workspace_id=${ctx.workspaceId} and name=${b.service_name} and price is not null limit 1`;
        return {contactId:b.contact_id,customerName:b.name||'Customer',phone:b.phone,email:b.email,address:b.address,items:pr?[{name:pr.name,quantity:1,unitPrice:pr.price}]:[],notes:'Booking '+b.reference};});
        Object.assign(body,src); }
      const items=itemsOf(body); const subtotal=items.reduce((n,x)=>n+x.quantity*x.unitPrice,0); const discount=money(body.discount??0,'discount'); const delivery=money(body.deliveryCharge??0,'deliveryCharge'); const taxRate=Number(body.taxRate??0); if(!Number.isFinite(taxRate)||taxRate<0||taxRate>100) err(400,'invalid_input','Check taxRate.'); const taxAmount=Math.round(Math.max(0,subtotal-discount)*taxRate)/100; const total=Math.max(0,subtotal-discount+taxAmount+delivery); const paid=money(body.paidAmount??0,'paidAmount'); const status=paid>=total&&total>0?'paid':paid>0?'partially_paid':(['draft','sent','cancelled'].includes(body.status)?body.status:'draft');
      const invoice=await tx({workspaceId:ctx.workspaceId,userId:ctx.user.id},async(t)=>{ const contact=await ensureContact(t,ctx.workspaceId,body); const [set]=await t`select prefix,due_days from invoice_settings where workspace_id=${ctx.workspaceId}`; const ref=await nextRef(t,ctx.workspaceId,'invoice',set?.prefix||'INV'); const dueDays=Number.isInteger(body.dueDays)?body.dueDays:(set?.due_days??7);
        const [inv]=await t`insert into customer_invoices(workspace_id,number,contact_id,order_id,booking_id,customer_name,phone,email,address,currency,subtotal,discount,tax_label,tax_rate,tax_amount,delivery_charge,total,paid_amount,status,due_date,notes,created_by) values (${ctx.workspaceId},${ref},${contact?.id||null},${/^[0-9a-f-]{36}$/i.test(body.orderId||'')?body.orderId:null},${/^[0-9a-f-]{36}$/i.test(body.bookingId||'')?body.bookingId:null},${text(body.customerName||contact?.name||'Customer',1,120,'customerName')},${optText(body.phone,40)||contact?.phone||null},${optText(body.email,200)||contact?.email||null},${optText(body.address,300)||contact?.address||null},${optText(body.currency,10)||'USD'},${subtotal},${discount},${optText(body.taxLabel,40)||'Tax'},${taxRate},${taxAmount},${delivery},${total},${paid},${status},${new Date(Date.now()+dueDays*86400000).toISOString().slice(0,10)},${optText(body.notes,2000)},${ctx.user.id}) returning id,number,contact_id as "contactId",order_id as "orderId",customer_name as "customerName",currency,subtotal::float8 as subtotal,discount::float8 as discount,tax_amount::float8 as "taxAmount",delivery_charge::float8 as "deliveryCharge",total::float8 as total,paid_amount::float8 as "paidAmount",(total-paid_amount)::float8 as "dueAmount",status,issue_date as "issueDate",due_date as "dueDate",created_at as "createdAt"`;
        let pos=1; for(const x of items) await t`insert into customer_invoice_items(workspace_id,invoice_id,position,name,quantity,unit_price) values (${ctx.workspaceId},${inv.id},${pos++},${x.name},${x.quantity},${x.unitPrice})`;
        await audit(t,ctx,'customer_invoice_created',ctx.workspaceId,{invoiceId:inv.id,number:ref,total}); return {...inv,items}; });
      return json(req,{invoice},201); }

    if(path==='/api/website-chat/session'&&method==='POST'){ const key=text(body.publicKey||body.subdomain||body.workspaceId,3,100,'publicKey');
      const out=await tx({companyAdmin:true},async(t)=>{ const [w]=await t`select w.id,w.business_name,w.subdomain,w.status,w.auto_reply_enabled,coalesce(cw.enabled,true) as widget_enabled from workspaces w left join chat_widgets cw on cw.workspace_id=w.id where cw.public_key=${key} or w.subdomain=${key} or w.id::text=${key} limit 1`;
        if(!w||w.status==='suspended'||!w.widget_enabled) err(404,'widget_not_found','Website chat is not available for this business.');
        const contact=await ensureContact(t,w.id,{...body,channel:'website'}); const [conv]=await t`insert into conversations(workspace_id,contact_id,channel,status,last_message_at) values (${w.id},${contact?.id||null},'website','open',now()) returning id`;
        const token=b64(crypto.getRandomValues(new Uint8Array(32))); const hash=await sha256hex(token);
        await t`insert into chat_visitors(workspace_id,conversation_id,token_hash,origin,expires_at) values (${w.id},${conv.id},decode(${hash},'hex'),${optText(req.headers.get('origin'),200)},now()+interval '30 days')`;
        const [p]=await t`select greeting from agent_profiles where workspace_id=${w.id}`; const greeting=p?.greeting||'Hello. How can we help you today?';
        await t`insert into messages(workspace_id,conversation_id,sender_type,body,ai_decision,delivery) values (${w.id},${conv.id},'ai',${greeting},'greeting','sent')`;
        return {workspaceId:w.id,businessName:w.business_name,conversationId:conv.id,visitorToken:token,greeting,aiProvider:GEMINI_API_KEY?'gemini':'rule_based',aiModel:GEMINI_API_KEY?GEMINI_MODEL:null}; });
      return json(req,out,201); }
    if(path==='/api/website-chat/message'&&method==='POST'){ const token=text(body.visitorToken,20,200,'visitorToken'); const msg=text(body.message,1,4000,'message'); const hash=await sha256hex(token);
      const ctx=await tx({companyAdmin:true},async(t)=>{ const [v]=await t`select cv.workspace_id,cv.conversation_id,w.business_name,w.auto_reply_enabled from chat_visitors cv join workspaces w on w.id=cv.workspace_id where cv.token_hash=decode(${hash},'hex') and cv.expires_at>now()`;
        if(!v) err(401,'invalid_visitor_token','Chat session expired. Please start again.');
        const faqs=await t`select question,answer from faqs where workspace_id=${v.workspace_id} limit 100`;
        const products=await t`select name,description,price,currency,stock_status,kind,duration_minutes,unit from products_services where workspace_id=${v.workspace_id} and active order by name limit 100`;
        const [profile]=await t`select agent_name,tone,about,address,phone,delivery_info,delivery_fee,free_delivery_over,payment_info,extra_rules,handover_rule,hours,health_rules from agent_profiles where workspace_id=${v.workspace_id}`;
        const documents=await t`select title,extracted_text from knowledge_documents where workspace_id=${v.workspace_id} and status='ready' order by updated_at desc limit 10`.catch(()=>[]);
        const history=await t`select sender_type,body from messages where workspace_id=${v.workspace_id} and conversation_id=${v.conversation_id} order by created_at desc limit 10`;
        await t`insert into messages(workspace_id,conversation_id,sender_type,body,delivery) values (${v.workspace_id},${v.conversation_id},'customer',${msg},'sent')`;
        return {workspaceId:v.workspace_id,conversationId:v.conversation_id,businessName:v.business_name,autoReply:v.auto_reply_enabled,faqs,products,profile:profile||null,documents,history:history.reverse()}; });
      let result=null, provider='rule_based', note='No Gemini API key is connected yet, so this reply used workspace FAQ, products and rules.';
      if(ctx.autoReply!==false){
        try { result=await geminiReply(ctx,msg); if(result){ provider='gemini'; note='Reply generated by Gemini from workspace business information.'; } }
        catch(e){ console.error('Gemini fallback', String(e?.message||e).slice(0,120)); note='Gemini was unavailable, so this reply used workspace FAQ, products and rules.'; }
      }
      if(!result) result=ruleReply(ctx,msg);
      const out=await tx({companyAdmin:true},async(t)=>{
        await t`insert into messages(workspace_id,conversation_id,sender_type,body,ai_decision,ai_confidence,delivery) values (${ctx.workspaceId},${ctx.conversationId},'ai',${result.reply},${result.decision},${result.needsHuman?0.4:0.8},'sent')`;
        await t`update conversations set status=${result.needsHuman?'needs_human':'ai_handled'},ai_replies_count=ai_replies_count+1,last_message_at=now(),updated_at=now(),human_reason=${result.needsHuman?'Agent needs team help':null} where id=${ctx.conversationId}`;
        await t`update usage_ledger set ai_replies_used=ai_replies_used+1,updated_at=now() where id=(select id from usage_ledger where workspace_id=${ctx.workspaceId} order by period_start desc limit 1)`;
        if(provider==='gemini') await t`insert into ai_usage(workspace_id,conversation_id,provider,model,input_tokens,cached_tokens,output_tokens,cost_usd,own_key) values (${ctx.workspaceId},${ctx.conversationId},'gemini',${result.model||GEMINI_MODEL},${result.inputTokens||0},${result.cachedTokens||0},${result.outputTokens||0},0,false)`;
        return {ok:true,conversationId:ctx.conversationId,reply:result.reply,decision:result.decision,needsHuman:result.needsHuman,aiProvider:provider,aiModel:provider==='gemini'?(result.model||GEMINI_MODEL):null,aiProviderNote:note}; });
      return json(req,out); }
    if(path==='/api/website-chat/messages'&&method==='GET'){ const token=text(url.searchParams.get('visitorToken')||'',20,200,'visitorToken'); const hash=await sha256hex(token);
      const out=await tx({companyAdmin:true},async(t)=>{ const [v]=await t`select workspace_id,conversation_id from chat_visitors where token_hash=decode(${hash},'hex') and expires_at>now()`; if(!v) err(401,'invalid_visitor_token','Chat session expired.');
        const messages=await t`select id,sender_type as sender,body,ai_decision as decision,created_at as "createdAt" from messages where workspace_id=${v.workspace_id} and conversation_id=${v.conversation_id} order by created_at limit 200`; return {conversationId:v.conversation_id,messages}; });
      return json(req,out); }

    if(path==='/api/admin/billing-email/settings'&&method==='GET'){ requireAdmin(ctx); const rows=await tx({companyAdmin:true,userId:ctx.user.id},t=>t`select value from platform_settings where key='billing_email'`);
      const saved=rows[0]?.value||{}; return json(req,{settings:{enabled:false,senderName:'Climeam Billing',senderEmail:'billing@climeam.com',replyTo:'',invoiceDaysBefore:3,reminderDaysBefore:1,retryDays:[1,3,5],graceDays:7,...saved,templates:{...BILLING_TEMPLATES,...(saved.templates||{})}},providerConnected:Boolean(Deno.env.get('EMAIL_PROVIDER_API_KEY')),sending:'not_connected_until_email_provider_key'}); }
    if(path==='/api/admin/billing-email/settings'&&method==='PATCH'){ requireAdmin(ctx); const rows=await tx({companyAdmin:true,userId:ctx.user.id},t=>t`select value from platform_settings where key='billing_email'`); const old=rows[0]?.value||{};
      const settings={...old,enabled:Boolean(body.enabled),senderName:optText(body.senderName,100)||old.senderName||'Climeam Billing',senderEmail:body.senderEmail?emailOf(body.senderEmail):old.senderEmail||'billing@climeam.com',replyTo:body.replyTo?emailOf(body.replyTo):old.replyTo||'',invoiceDaysBefore:Math.min(30,Math.max(0,Number(body.invoiceDaysBefore??old.invoiceDaysBefore??3))),reminderDaysBefore:Math.min(30,Math.max(0,Number(body.reminderDaysBefore??old.reminderDaysBefore??1))),retryDays:Array.isArray(body.retryDays)?body.retryDays.filter(x=>Number.isInteger(x)&&x>=0&&x<=30).slice(0,10):old.retryDays||[1,3,5],graceDays:Math.min(60,Math.max(0,Number(body.graceDays??old.graceDays??7))),templates:{...BILLING_TEMPLATES,...(old.templates||{}),...(body.templates||{})}};
      await tx({companyAdmin:true,userId:ctx.user.id},async(t)=>{ await t`insert into platform_settings(key,value,updated_by) values ('billing_email',${JSON.stringify(settings)}::jsonb,${ctx.user.id}) on conflict(key) do update set value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`; await audit(t,ctx,'billing_email_settings_changed',null,{enabled:settings.enabled}); });
      return json(req,{ok:true,settings,providerConnected:Boolean(Deno.env.get('EMAIL_PROVIDER_API_KEY')),sending:'not_connected_until_email_provider_key'}); }
    if(path==='/api/admin/billing-email/test'&&method==='POST'){ requireAdmin(ctx); if(!Deno.env.get('EMAIL_PROVIDER_API_KEY')) return json(req,{error:'not_connected',message:'Billing email provider is not connected yet. Templates and settings are ready, but no email was sent.'},501); return json(req,{error:'not_connected',message:'Email provider key exists, but sender adapter is not enabled in pilot yet. No email was sent.'},501); }
    if(path==='/api/billing/email-settings'&&method==='GET'){ requireWorkspace(ctx); const out=await tx({workspaceId:ctx.workspaceId,userId:ctx.user.id},async(t)=>{ const [p]=await t`select company_name as "companyName",billing_email as "billingEmail",address,tax_id as "taxId",auto_billing as "autoBilling",auto_top_up as "autoTopUp" from billing_profiles where workspace_id=${ctx.workspaceId}`; return p||null; });
      return json(req,{billingProfile:out,templates:Object.keys(BILLING_TEMPLATES),providerConnected:Boolean(Deno.env.get('EMAIL_PROVIDER_API_KEY')),sending:'not_connected_until_email_provider_key'}); }

    if (path === "/api/orders" && method === "GET") {
      requireWorkspace(ctx);
      const [limit, offset] = page(url);
      const orders = await tx({ workspaceId: ctx.workspaceId, userId: ctx.user.id }, (t) => t`select o.id,o.workspace_id as "workspaceId",o.reference,o.contact_id as "contactId",c.name,c.phone,o.total::float8 as total,o.currency,o.status,o.payment_status as "paymentStatus",o.payment_method as "paymentMethod",o.delivery_address as address,o.source_channel as source,o.cod_confirmed_at as "codConfirmedAt",(select ci.id from customer_invoices ci where ci.order_id=o.id and ci.status<>'cancelled' limit 1) as "invoiceId",coalesce((select string_agg(oi.quantity||' x '||oi.name,', ') from order_items oi where oi.order_id=o.id),'') as summary,o.created_at as "createdAt"
        from orders o left join contacts c on c.id=o.contact_id where o.workspace_id=${ctx.workspaceId} order by o.created_at desc, o.id limit ${limit} offset ${offset}`);
      return json(req, { orders });
    }
    if (path === "/api/invoices" && method === "GET") {
      requireWorkspace(ctx);
      const [limit, offset] = page(url);
      const invoices = await tx({ workspaceId: ctx.workspaceId, userId: ctx.user.id }, (t) => t`select ci.id,ci.number,ci.contact_id as "contactId",ci.order_id as "orderId",ci.booking_id as "bookingId",o.reference as "orderReference",b.reference as "bookingReference",ci.customer_name as "customerName",ci.phone,ci.email,ci.currency,ci.total::float8 as total,ci.paid_amount::float8 as "paidAmount",(ci.total-ci.paid_amount)::float8 as "dueAmount",ci.status,case when ci.status='sent' and ci.due_date<current_date then 'overdue' else ci.status end as "shownStatus",ci.issue_date as "issueDate",ci.due_date as "dueDate",ci.created_at as "createdAt"
        from customer_invoices ci left join orders o on o.id=ci.order_id left join bookings b on b.id=ci.booking_id where ci.workspace_id=${ctx.workspaceId} order by ci.created_at desc, ci.id limit ${limit} offset ${offset}`);
      return json(req, { invoices });
    }

    // ---- Client Billing and credits (credits / plan / invoices / profile) ----
    const billingRoute = path === "/api/billing" || path.startsWith("/api/billing/");
    if (billingRoute && path !== "/api/billing/email-settings") {
      requireWorkspace(ctx);
      if (!["owner", "admin"].includes(ctx.role)) err(403, "not_allowed", "Only an owner or admin can open Billing.");
      const scope = { workspaceId: ctx.workspaceId, userId: ctx.user.id };
      const PACK = { key: "pack500", conversations: 500, priceUsd: 19 };
      const invShape = (i) => ({ id: i.id, number: i.number || ("INV-" + String(i.id).slice(0, 8)), kind: i.kind || "subscription", planKey: i.plan_key || null, items: Array.isArray(i.lines) && i.lines.length ? i.lines : [{ name: i.kind === "credit_pack" ? "Credit pack" : "Climeam plan", quantity: 1, unitPrice: Number(i.subtotal ?? i.amount), total: Number(i.subtotal ?? i.amount) }], subtotal: Number(i.subtotal ?? i.amount), discount: Number(i.discount || 0), taxLabel: i.tax_label || "VAT", taxRate: Number(i.tax_rate || 0), taxAmount: Number(i.tax_amount || 0), total: Number(i.amount), amount: Number(i.amount), currency: i.currency || "USD", status: i.status, issuedAt: i.issued_at, dueDate: i.due_at, dueAt: i.due_at, paidAt: i.paid_at, note: i.note || "", createdAt: i.created_at });
      async function billingData(t) {
        const v = await workspaceView(t, ctx.workspaceId);
        if (!v) err(404, "workspace_not_found", "Workspace not found.");
        await t`insert into billing_profiles(workspace_id,company_name,billing_email) values (${ctx.workspaceId},${v.workspace.businessName},${ctx.user.email}) on conflict(workspace_id) do nothing`;
        const [prof] = await t`select bp.company_name,bp.billing_email,bp.address,bp.tax_id,bp.payment_method_status,bp.auto_billing,bp.auto_top_up,bp.top_up_max_packs,bp.coupon_code,c.percent_off from billing_profiles bp left join coupons c on c.code=bp.coupon_code and c.active where bp.workspace_id=${ctx.workspaceId}`;
        const invoices = await t`select * from invoices where workspace_id=${ctx.workspaceId} order by created_at desc limit 100`;
        const wallet = await t`select type,amount_usd::float8 as amount,reference,created_at as at from wallet_transactions where workspace_id=${ctx.workspaceId} order by created_at desc limit 50`;
        const emails = await t`select kind,to_email as to,subject,status,created_at as at from emails where workspace_id=${ctx.workspaceId} and sender='climeam' order by created_at desc limit 50`;
        const settings = await t`select key,value from platform_settings where key in ('billing','payoneer')`;
        const map = {}; settings.forEach((r) => map[r.key] = r.value);
        const attempts = await t`select invoice_id,status from payment_attempts where workspace_id=${ctx.workspaceId} and provider='payoneer' order by created_at desc`;
        const started = {}; attempts.forEach((a) => { if (!started[a.invoice_id]) started[a.invoice_id] = a.status; });
        const [usage] = await t`select period_start,daily_average::float8 as daily_average from usage_ledger where workspace_id=${ctx.workspaceId} order by period_start desc limit 1`;
        const days = usage?.period_start ? Math.max(1, (Date.now() - new Date(usage.period_start)) / 86400000) : 1;
        const daily = Number(usage?.daily_average) || Math.round(v.credits.used / days * 10) / 10;
        const left = daily > 0 ? Math.floor(v.credits.remaining / daily) : null;
        v.credits = { ...v.credits, dailyAverage: daily, estimatedDaysLeft: left, estimatedFinishDate: left === null || !v.credits.remaining ? null : new Date(Date.now() + left * 86400000).toISOString(), pack: PACK };
        const payoneer = map.payoneer || { on: false, link: "" };
        const profile = { companyName: prof?.company_name || v.workspace.businessName, billingEmail: prof?.billing_email || ctx.user.email, sendTo: prof?.billing_email || ctx.user.email, address: prof?.address || "", taxId: prof?.tax_id || "", paymentMethodStatus: prof?.payment_method_status || "none", autoBilling: prof?.auto_billing !== false, autoTopUp: Boolean(prof?.auto_top_up), topUpMaxPacks: prof?.top_up_max_packs || 1, coupon: prof?.coupon_code ? { code: prof.coupon_code, percentOff: Number(prof.percent_off || 0) } : null };
        return { ...v, gateway: false, methods: payoneer.on ? ["payoneer"] : [], started, payoneerLink: payoneer.link || "", testMode: false, emailConnected: Boolean(Deno.env.get("EMAIL_PROVIDER_API_KEY")), currency: map.billing?.currency || "USD", taxLabel: map.billing?.taxLabel || "VAT", taxRate: Number(map.billing?.taxRate || 0), profile, invoices: invoices.map(invShape), wallet, emails };
      }
      if (path === "/api/billing" && method === "GET") return json(req, await tx(scope, billingData));
      if (path === "/api/billing/profile" && method === "PUT") {
        const companyName = text(body.companyName ?? "", 0, 160, "companyName");
        const billingEmail = body.billingEmail ? emailOf(body.billingEmail) : "";
        const address = optText(body.address, 500) || "", taxId = optText(body.taxId, 100) || "";
        const topUpMaxPacks = Math.min(20, Math.max(1, Math.round(Number(body.topUpMaxPacks) || 1)));
        const out = await tx(scope, async (t) => {
          await t`insert into billing_profiles(workspace_id) values (${ctx.workspaceId}) on conflict(workspace_id) do nothing`;
          if ("autoTopUp" in body) await t`update billing_profiles set company_name=${companyName},billing_email=${billingEmail},address=${address},tax_id=${taxId},top_up_max_packs=${topUpMaxPacks},auto_top_up=${Boolean(body.autoTopUp)},updated_at=now() where workspace_id=${ctx.workspaceId}`;
          else await t`update billing_profiles set company_name=${companyName},billing_email=${billingEmail},address=${address},tax_id=${taxId},top_up_max_packs=${topUpMaxPacks},updated_at=now() where workspace_id=${ctx.workspaceId}`;
          await audit(t, ctx, "billing_profile_changed", ctx.workspaceId, { autoTopUp: body.autoTopUp ?? null });
          return billingData(t);
        });
        return json(req, { ok: true, profile: out.profile });
      }
      async function makeInvoice(t, kind, name, unitPrice, quantity, planKey) {
        const [prof] = await t`select bp.*,c.percent_off from billing_profiles bp left join coupons c on c.code=bp.coupon_code and c.active where bp.workspace_id=${ctx.workspaceId}`;
        const [set] = await t`select value from platform_settings where key='billing'`;
        const cfg = set?.value || {}, subtotal = Math.round(unitPrice * quantity * 100) / 100;
        const discount = Math.round(subtotal * Number(prof?.percent_off || 0)) / 100;
        const taxRate = Number(cfg.taxRate || 0), taxAmount = Math.round((subtotal - discount) * taxRate) / 100;
        const amount = Math.round((subtotal - discount + taxAmount) * 100) / 100;
        const [seq] = await t`select nextval('platform_invoice_number')::int as n`;
        const number = "CLM-" + seq.n;
        const lines = [{ name, quantity, unitPrice, total: subtotal }];
        const [inv] = await t`insert into invoices(workspace_id,number,kind,plan_key,lines,subtotal,discount,tax_label,tax_rate,tax_amount,amount,currency,status,issued_at,due_at,period_start,period_end,note,bill_to)
          values (${ctx.workspaceId},${number},${kind},${planKey},${JSON.stringify(lines)}::jsonb,${subtotal},${discount},${cfg.taxLabel || "VAT"},${taxRate},${taxAmount},${amount},${cfg.currency || "USD"},'open',now(),now()+interval '7 days',now(),now()+interval '30 days',${kind === "credit_pack" ? quantity * PACK.conversations + " conversations" : name},${JSON.stringify({ companyName: prof?.company_name || "", email: prof?.billing_email || ctx.user.email, address: prof?.address || "", taxId: prof?.tax_id || "" })}::jsonb) returning *`;
        await t`insert into emails(workspace_id,sender,kind,to_email,subject,html,body_text,status,error) values (${ctx.workspaceId},'climeam','invoice',${prof?.billing_email || ctx.user.email},${"Invoice " + number + " from Climeam"},'',${"Invoice " + number + " for " + amount + " " + (cfg.currency || "USD") + " is ready."},${Deno.env.get("EMAIL_PROVIDER_API_KEY") ? "queued" : "not_connected"},${Deno.env.get("EMAIL_PROVIDER_API_KEY") ? null : "Email service not connected"})`;
        await audit(t, ctx, kind === "credit_pack" ? "credit_pack_ordered" : "plan_ordered", ctx.workspaceId, { invoiceId: inv.id, number, amount });
        return invShape(inv);
      }
      if (path === "/api/billing/plan" && method === "POST") {
        const planKey = String(body.planKey || "");
        if (!PLANS[planKey]) err(400, "invalid_input", "Choose a plan.", { planKey: "Choose a plan." });
        const invoice = await tx(scope, async (t) => { const [p] = await t`select name,price_usd_monthly::float8 as price from plans where key=${planKey}`; return makeInvoice(t, "subscription", p.name + " plan, 1 month", p.price, 1, planKey); });
        return json(req, { ok: true, invoice, gateway: false, message: "Invoice created. The plan starts when payment is confirmed by Climeam." });
      }
      if (path === "/api/billing/pack" && method === "POST") {
        const packs = Math.round(Number(body.packs));
        if (!Number.isInteger(packs) || packs < 1 || packs > 20) err(400, "invalid_input", "Choose 1 to 20 packs.", { packs: "Choose 1 to 20 packs." });
        const invoice = await tx(scope, (t) => makeInvoice(t, "credit_pack", "Credit pack, " + PACK.conversations * packs + " conversations", PACK.priceUsd, packs, null));
        return json(req, { ok: true, invoice, gateway: false, message: "Invoice created. Credits start when payment is confirmed by Climeam." });
      }
      if ((path === "/api/billing/cancel" || path === "/api/billing/resume") && method === "POST") {
        const cancel = path.endsWith("cancel");
        const out = await tx(scope, async (t) => {
          const [sub] = await t`select id,current_period_end from subscriptions where workspace_id=${ctx.workspaceId} order by created_at desc limit 1`;
          if (!sub) err(404, "subscription_not_found", "No subscription found.");
          await t`update subscriptions set cancel_at_period_end=${cancel},updated_at=now() where id=${sub.id}`;
          await audit(t, ctx, cancel ? "plan_cancelled" : "plan_resumed", ctx.workspaceId, {});
          return { ok: true, cancelAtPeriodEnd: cancel, endsAt: sub.current_period_end };
        });
        return json(req, out);
      }
      if (path === "/api/billing/checkout" && method === "POST") return json(req, { error: "not_connected", message: "Online card/PayPal payment is not connected yet. Climeam confirms payment by hand. Write to support for payment details." }, 501);
      if (path === "/api/billing/payoneer" && method === "POST") {
        const invoiceId = String(body.invoiceId || "");
        if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) err(400, "invalid_input", "Invoice not found.");
        const out = await tx(scope, async (t) => {
          const [inv] = await t`select id,status from invoices where id=${invoiceId} and workspace_id=${ctx.workspaceId}`;
          if (!inv) err(404, "invoice_not_found", "Invoice not found.");
          if (inv.status !== "open") err(409, "invoice_closed", "This invoice is closed.");
          const reference = optText(body.reference, 100);
          const [a] = await t`insert into payment_attempts(workspace_id,invoice_id,provider,provider_id,status) values (${ctx.workspaceId},${invoiceId},'payoneer',${reference},${reference ? "reported" : "requested"}) returning id,status`;
          await audit(t, ctx, reference ? "payoneer_reported" : "payoneer_requested", ctx.workspaceId, { invoiceId });
          return { ok: true, status: a.status, message: "Thank you. The team checks it." };
        });
        return json(req, out);
      }
      const pdfMatch = path.match(/^\/api\/billing\/invoices\/([0-9a-f-]{36})\/pdf$/i);
      if (pdfMatch && method === "GET") {
        const inv = await tx(scope, async (t) => { const [i] = await t`select * from invoices where id=${pdfMatch[1]} and workspace_id=${ctx.workspaceId}`; return i ? invShape(i) : null; });
        if (!inv) err(404, "invoice_not_found", "Invoice not found.");
        const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
        const html = `<!doctype html><title>${esc(inv.number)}</title><style>body{font-family:Arial,sans-serif;margin:40px;color:#101A22}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:10px;text-align:left}.r{text-align:right}</style><h1>Climeam Billing</h1><h2>Invoice ${esc(inv.number)}</h2><p>Status: ${esc(inv.status)}<br>Due: ${esc(inv.dueDate || "")}</p><table><tr><th>Item</th><th class=r>Amount</th></tr>${inv.items.map((x) => `<tr><td>${esc(x.name)}</td><td class=r>${esc(inv.currency)} ${Number(x.total ?? x.unitPrice).toFixed(2)}</td></tr>`).join("")}<tr><td><b>Total</b></td><td class=r><b>${esc(inv.currency)} ${inv.total.toFixed(2)}</b></td></tr></table><p>Thank you for using Climeam.</p><script>print()</script>`;
        return new Response(html, { headers: { ...cors(req), "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="${inv.number}.html"` } });
      }
    }

    if (path === "/api/billing/invoices" && method === "GET") {
      requireWorkspace(ctx);
      const invoices = await tx({ workspaceId: ctx.workspaceId, userId: ctx.user.id }, (t) => t`select id,number,kind,amount::float8 as amount,currency,status,issued_at as "issuedAt",due_at as "dueAt",paid_at as "paidAt",created_at as "createdAt"
        from invoices where workspace_id=${ctx.workspaceId} order by created_at desc limit 50`);
      return json(req, { invoices });
    }

    // ---- All remaining client routes (0.6.5-pilot-edge-reports-date-fix): no pilot 501 for frontend calls ----
    const UUID = /^[0-9a-f-]{36}$/i;
    const wsScope = () => ({ companyAdmin: ctx.user?.isCompanyAdmin, workspaceId: ctx.workspaceId, userId: ctx.user?.id });
    const needWs = (write=false) => { requireWorkspace(ctx, write); return ctx.workspaceId; };
    const boss = () => ["owner","admin"].includes(ctx.role) || ctx.user.isCompanyAdmin;
    if (path === "/api/contact" && method === "POST") {
      const name=text(body.name,1,120,"name"), mail=emailOf(body.email), msg=text(body.message,1,4000,"message");
      await system(t=>t`insert into sales_enquiries(name,email,business,message) values (${name},${mail},${optText(body.business,160)},${msg})`);
      return json(req,{ok:true},201);
    }
    if (path === "/api/languages" && method === "GET") {
      const languages = await system(t=>t`select code,enabled from languages order by code`).catch(()=>[]);
      return json(req,{languages});
    }
    const pubLang = path.match(/^\/api\/languages\/([a-z]{2})$/);
    if (pubLang && method === "GET") {
      const rows = await system(t=>t`select source,target from translations where language_code=${pubLang[1]}`).catch(()=>[]);
      const out={}; rows.forEach(r=>out[r.source]=r.target); return json(req,out);
    }
    // MFA (TOTP)
    const b32enc=(buf)=>{const A="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let bits=0,val=0,out="";for(const b of new Uint8Array(buf)){val=(val<<8)|b;bits+=8;while(bits>=5){out+=A[(val>>>(bits-5))&31];bits-=5;}}if(bits>0)out+=A[(val<<(5-bits))&31];return out;};
    const b32dec=(s)=>{const A="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let bits=0,val=0,out=[];for(const c of s.replace(/=+$/,"").toUpperCase()){const i=A.indexOf(c);if(i<0)continue;val=(val<<5)|i;bits+=5;if(bits>=8){out.push((val>>>(bits-8))&255);bits-=8;}}return new Uint8Array(out);};
    const totp=async(secret,step)=>{const key=await crypto.subtle.importKey("raw",b32dec(secret),{name:"HMAC",hash:"SHA-1"},false,["sign"]);const buf=new ArrayBuffer(8);new DataView(buf).setUint32(4,step);const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,buf));const o=sig[19]&15;const code=((sig[o]&127)<<24|(sig[o+1]<<16)|(sig[o+2]<<8)|sig[o+3])%1000000;return String(code).padStart(6,"0");};
    const totpOk=async(secret,code)=>{if(!secret||!/^\d{6}$/.test(code||""))return false;const step=Math.floor(Date.now()/30000);for(const d of[-1,0,1])if(await totp(secret,step+d)===code)return true;return false;};
    if (path === "/api/account/mfa/start" && method === "POST") { requireUser(ctx);
      const secret=b32enc(crypto.getRandomValues(new Uint8Array(20)));
      await system(t=>t`update users set mfa_secret_enc=${secret} where id=${ctx.user.id}`);
      const uri=`otpauth://totp/Climeam:${encodeURIComponent(ctx.user.email)}?secret=${secret}&issuer=Climeam`;return json(req,{secret,uri,otpauth:uri});
    }
    if (path === "/api/account/mfa/enable" && method === "POST") { requireUser(ctx);
      const [u]=await system(t=>t`select mfa_secret_enc from users where id=${ctx.user.id}`);
      if(!await totpOk(u?.mfa_secret_enc,String(body.code||""))) err(400,"invalid_code","Code is not correct.",{code:"Code is not correct."});
      const codes=Array.from({length:8},()=>b64(crypto.getRandomValues(new Uint8Array(6))).replace(/[^A-Z0-9]/gi,"").slice(0,8).toUpperCase());
      await system(async t=>{await t`update users set mfa_enabled_at=now() where id=${ctx.user.id}`;await t`delete from recovery_codes where user_id=${ctx.user.id}`;for(const c of codes){const h=await sha256hex(c);await t`insert into recovery_codes(user_id,code_hash) values (${ctx.user.id},decode(${h},'hex'))`;}await audit(t,ctx,"mfa_enabled",ctx.workspaceId);});
      return json(req,{ok:true,recoveryCodes:codes});
    }
    if (path === "/api/account/mfa/disable" && method === "POST") { requireUser(ctx);
      const [u]=await system(t=>t`select password_hash,mfa_secret_enc from users where id=${ctx.user.id}`);
      if(!await verifyPassword(u?.password_hash,String(body.currentPassword||""))) err(403,"wrong_password","Current password is not correct.");
      if(!await totpOk(u?.mfa_secret_enc,String(body.code||""))) err(400,"invalid_code","Code is not correct.");
      await system(async t=>{await t`update users set mfa_enabled_at=null,mfa_secret_enc=null where id=${ctx.user.id}`;await t`delete from recovery_codes where user_id=${ctx.user.id}`;await audit(t,ctx,"mfa_disabled",ctx.workspaceId);});
      return json(req,{ok:true});
    }
    if (path === "/api/auth/mfa/verify" && method === "POST") {
      const token=sessionToken(req); if(!token) err(401,"sign_in_required","Please sign in.");
      const hash=await sha256hex(token);
      const [s]=await system(t=>t`select s.id,u.id as user_id,u.mfa_secret_enc from sessions s join users u on u.id=s.user_id where s.token_hash=decode(${hash},'hex') and s.expires_at>now()`);
      if(!s) err(401,"sign_in_required","Please sign in.");
      let ok=await totpOk(s.mfa_secret_enc,String(body.code||""));
      if(!ok){const ch=await sha256hex(String(body.code||"").toUpperCase());const [r]=await system(t=>t`update recovery_codes set used_at=now() where user_id=${s.user_id} and code_hash=decode(${ch},'hex') and used_at is null returning id`);ok=Boolean(r);}
      if(!ok) err(400,"invalid_code","Code is not correct.",{code:"Code is not correct."});
      await system(t=>t`update sessions set mfa_pending=false,mfa_verified_at=now() where id=${s.id}`);
      return json(req,{ok:true});
    }
    const sessDel = path.match(/^\/api\/account\/sessions\/([0-9a-f-]{36})$/i);
    if (sessDel && method === "DELETE") { requireUser(ctx);
      await system(t=>t`delete from sessions where id=${sessDel[1]} and user_id=${ctx.user.id}`); return json(req,{ok:true});
    }
    // Setup writes
    if (path === "/api/setup/agent" && method === "PUT") { const wid=needWs(true); if(!boss()) err(403,"not_allowed","Only owner or admin.");
      await tx(wsScope(),async t=>{
        await t`insert into agent_profiles(workspace_id) values (${wid}) on conflict(workspace_id) do nothing`;
        const set=async(col,val)=>{await t.unsafe(`update agent_profiles set ${col}=$1,updated_at=now() where workspace_id=$2`,[val,wid]);};
        if("agentName" in body||"name" in body) await set("agent_name",optText(body.agentName||body.name,80));
        for(const [k,col,max] of [["tone","tone",40],["greeting","greeting",1000],["about","about",4000],["address","address",500],["phone","phone",60],["delivery","delivery_info",2000],["deliveryInfo","delivery_info",2000],["payment","payment_info",2000],["paymentInfo","payment_info",2000],["extraRules","extra_rules",4000],["handoverRule","handover_rule",80],["model","ai_model",80]]) if(k in body) await set(col,optText(body[k],max));
        if("deliveryFee" in body) await set("delivery_fee",money(body.deliveryFee??0,"deliveryFee"));
        if("freeDeliveryOver" in body) await set("free_delivery_over",body.freeDeliveryOver==null?null:money(body.freeDeliveryOver,"freeDeliveryOver"));
        if("monthlyLimitUsd" in body) await set("ai_monthly_limit_usd",money(body.monthlyLimitUsd??0,"monthlyLimitUsd"));
        if("slotMinutes" in body) await set("slot_minutes",Math.min(480,Math.max(5,Number(body.slotMinutes)||60)));
        if("slotCapacity" in body) await set("slot_capacity",Math.min(100,Math.max(1,Number(body.slotCapacity)||1)));
        if("healthRules" in body) await set("health_rules",Boolean(body.healthRules));
        if("hours" in body) await t`update agent_profiles set hours=${JSON.stringify(body.hours||{})}::jsonb,updated_at=now() where workspace_id=${wid}`;
        if("autoReply" in body) await t`update workspaces set auto_reply_enabled=${Boolean(body.autoReply)},updated_at=now() where id=${wid}`;
        if(body.businessName) await t`update workspaces set business_name=${text(body.businessName,1,100,"businessName")},updated_at=now() where id=${wid}`;
        await audit(t,ctx,"ai_setup_changed",wid,{});});
      return json(req,{ok:true});
    }
    if (path === "/api/setup/onboarding" && method === "PUT") { const wid=needWs(true);
      await tx(wsScope(),t=>t`insert into onboarding_marks(workspace_id,item,done) values (${wid},${text(body.item,1,60,"item")},${Boolean(body.done)}) on conflict(workspace_id,item) do update set done=excluded.done,updated_at=now()`);
      return json(req,{ok:true});
    }
    if (path === "/api/setup/products" && method === "POST") { const wid=needWs(true);
      const [p]=await tx(wsScope(),t=>t`insert into products_services(workspace_id,name,description,price,currency,kind,duration_minutes,unit,active,stock_status) values (${wid},${text(body.name,1,160,"name")},${optText(body.description,2000)},${body.price==null||body.price===""?null:money(body.price,"price")},${optText(body.currency,10)||"USD"},${body.kind==="product"?"product":"service"},${body.durationMinutes?Number(body.durationMinutes):null},${optText(body.unit,40)},${body.active!==false},'available') returning id`);
      return json(req,{id:p.id},201);
    }
    if (path === "/api/setup/products/import" && method === "POST") { const wid=needWs(true); let added=0,changed=0;
      const items=Array.isArray(body.items)?body.items.slice(0,500):[];
      await tx(wsScope(),async t=>{for(const x of items){if(!x.name)continue;const [old]=await t`select id from products_services where workspace_id=${wid} and lower(name)=lower(${String(x.name)}) limit 1`;
        if(old){await t`update products_services set price=${x.price==null?null:Number(x.price)},description=${optText(x.description,2000)},kind=${x.kind==="product"?"product":"service"},unit=${optText(x.unit,40)},active=true,updated_at=now() where id=${old.id}`;changed++;}
        else{await t`insert into products_services(workspace_id,name,description,price,currency,kind,unit,active,stock_status) values (${wid},${String(x.name).slice(0,160)},${optText(x.description,2000)},${x.price==null?null:Number(x.price)},${optText(x.currency,10)||"USD"},${x.kind==="product"?"product":"service"},${optText(x.unit,40)},true,'available')`;added++;}}});
      return json(req,{added,changed});
    }
    const prodRoute=path.match(/^\/api\/setup\/products\/([0-9a-f-]{36})$/i);
    if (prodRoute && method === "PATCH") { const wid=needWs(true);
      await tx(wsScope(),async t=>{const [old]=await t`select * from products_services where id=${prodRoute[1]} and workspace_id=${wid}`;if(!old)err(404,"not_found","Item not found.");
        await t`update products_services set name=${optText(body.name,160)||old.name},description=${"description" in body?optText(body.description,2000):old.description},price=${"price" in body?(body.price==null||body.price===""?null:money(body.price,"price")):old.price},kind=${body.kind==="product"?"product":body.kind==="service"?"service":old.kind},duration_minutes=${"durationMinutes" in body?(body.durationMinutes?Number(body.durationMinutes):null):old.duration_minutes},unit=${"unit" in body?optText(body.unit,40):old.unit},active=${"active" in body?Boolean(body.active):old.active},updated_at=now() where id=${old.id}`;});
      return json(req,{ok:true});
    }
    if (prodRoute && method === "DELETE") { const wid=needWs(true);
      await tx(wsScope(),t=>t`delete from products_services where id=${prodRoute[1]} and workspace_id=${wid}`); return json(req,{ok:true});
    }
    if (path === "/api/setup/faqs" && method === "POST") { const wid=needWs(true);
      const [f]=await tx(wsScope(),t=>t`insert into faqs(workspace_id,question,answer) values (${wid},${text(body.q||body.question,1,500,"q")},${text(body.a||body.answer,1,4000,"a")}) returning id`);
      return json(req,{id:f.id},201);
    }
    const faqRoute=path.match(/^\/api\/setup\/faqs\/([0-9a-f-]{36})$/i);
    if (faqRoute && method === "DELETE") { const wid=needWs(true);
      await tx(wsScope(),t=>t`delete from faqs where id=${faqRoute[1]} and workspace_id=${wid}`); return json(req,{ok:true});
    }
    if (path === "/api/setup/ai-key" && (method === "PUT" || method === "DELETE")) { needWs(true);
      return json(req,{ok:true,connected:Boolean(GEMINI_API_KEY),provider:"gemini",message:method==="DELETE"?"Gemini key is managed by Climeam server secret.":"Gemini is already connected by Climeam. No key was saved in browser."});
    }
    if (path === "/api/setup/widget" && method === "PUT") { const wid=needWs(true);
      const origins=Array.isArray(body.allowedOrigins)?body.allowedOrigins.filter(o=>/^https?:\/\/[^/\s]+$/.test(o)).slice(0,20):null;
      const widget=await tx(wsScope(),async t=>{
        const [old]=await t`select * from chat_widgets where workspace_id=${wid}`;
        if(!old){const key="cw_"+b64(crypto.getRandomValues(new Uint8Array(18)));const [w]=await t`insert into chat_widgets(workspace_id,public_key,enabled,allowed_origins,title,colour) values (${wid},${key},${body.enabled!==false},${JSON.stringify(origins||[])}::jsonb,${optText(body.title,120)},${optText(body.colour,20)}) returning public_key as "publicKey",enabled,allowed_origins as "allowedOrigins",title,colour`;return w;}
        const [w]=await t`update chat_widgets set enabled=${"enabled" in body?Boolean(body.enabled):old.enabled},allowed_origins=${origins?JSON.stringify(origins):JSON.stringify(old.allowed_origins||[])}::jsonb,title=${"title" in body?optText(body.title,120):old.title},colour=${"colour" in body?optText(body.colour,20):old.colour},updated_at=now() where workspace_id=${wid} returning public_key as "publicKey",enabled,allowed_origins as "allowedOrigins",title,colour`;return w;});
      return json(req,{ok:true,widget});
    }
    if (path === "/api/ai/test-reply" && method === "POST") { const wid=needWs();
      const msg=text(body.message,1,4000,"message");
      const c=await tx(wsScope(),async t=>{
        const [w]=await t`select business_name from workspaces where id=${wid}`;
        const faqs=await t`select question,answer from faqs where workspace_id=${wid} limit 100`;
        const products=await t`select name,description,price,currency,stock_status,kind from products_services where workspace_id=${wid} and active limit 100`;
        const [profile]=await t`select * from agent_profiles where workspace_id=${wid}`;
        const documents=await t`select title,extracted_text from knowledge_documents where workspace_id=${wid} and status='ready' limit 10`.catch(()=>[]);
        return {businessName:w?.business_name||"Business",faqs,products,profile:profile||null,documents,history:Array.isArray(body.history)?body.history.slice(-10).map(h=>({sender_type:h.from==="customer"?"customer":"ai",body:h.text||""})):[]};});
      let result=null,by="rules"; try{result=await geminiReply(c,msg);if(result)by="ai";}catch(e){}
      if(!result)result=ruleReply(c,msg);
      return json(req,{reply:{text:result.reply,state:body.state||{},by,actions:result.needsHuman?["handover"]:[],warning:null}});
    }
    // Channels
    if (path === "/api/channels" && method === "GET") { const wid=needWs();
      const out=await tx(wsScope(),async t=>{
        const v=await workspaceView(t,wid); const allowed=k=>v.services.some(s=>s.service===k&&s.allowed);
        const rows=await t`select type,external_id,display_name,status,config from channels where workspace_id=${wid}`;
        const [widget]=await t`select enabled from chat_widgets where workspace_id=${wid}`;
        const mk=(type,name,key)=>{const r=rows.find(x=>x.type===type);return{type,name,allowed:allowed(key),status:r?.status||"not_connected",externalId:r?.external_id||null,account:r?.display_name||null,error:r?.config?.error||null};};
        return {server:{meta:true,appId:META_APP_ID,oauthReady:metaOauthReady(),webhookReady:metaWebhookReady(),webhookUrl:META_WEBHOOK_URL,redirectUri:META_REDIRECT_URI,privacyUrl:"https://climeamai.meatnco.com/privacy.html",dataDeletionUrl:"https://climeamai.meatnco.com/data-deletion.html"},channels:[mk("whatsapp","WhatsApp","whatsapp"),mk("facebook","Facebook","facebook"),mk("instagram","Instagram","instagram"),{type:"website",name:"Website chat",allowed:allowed("website_chat"),status:widget?.enabled?"connected":"not_connected",externalId:null,account:null,error:null}]};});
      return json(req,out);
    }

    if (path === "/api/channels/meta/start" && method === "POST") { const wid=needWs(true); if(!boss())err(403,"not_allowed","Only owner or admin.");
      const channel=["whatsapp","facebook","instagram"].includes(body.channel)?body.channel:null; if(!channel)err(400,"invalid_input","Choose WhatsApp, Facebook or Instagram.");
      const v=await tx(wsScope(),t=>workspaceView(t,wid)); if(!v.services.some(x=>x.service===channel&&x.allowed))err(403,"not_in_plan","This channel is not included in the current plan.");
      const state=b64(crypto.getRandomValues(new Uint8Array(32))), stateHash=await sha256hex(state);
      await tx(wsScope(),async t=>{ await t`delete from meta_oauth_states where expires_at<now()`; await t`insert into meta_oauth_states(state_hash,workspace_id,user_id,channel,expires_at) values (decode(${stateHash},'hex'),${wid},${ctx.user.id},${channel},now()+interval '15 minutes')`; await audit(t,ctx,"meta_connect_started",wid,{channel}); });
      const q=new URLSearchParams({client_id:META_APP_ID,redirect_uri:META_REDIRECT_URI,state,response_type:"code",scope:META_SCOPES[channel]});
      return json(req,{ok:true,channel,appId:META_APP_ID,oauthReady:metaOauthReady(),authUrl:"https://www.facebook.com/"+META_GRAPH_VERSION+"/dialog/oauth?"+q.toString(),redirectUri:META_REDIRECT_URI,message:metaOauthReady()?"Open Meta login and allow access.":"Meta login can open, but server secrets must be set before token can be saved."});
    }
    if (path === "/api/channels/meta/callback" && method === "GET") {
      const finish=(status,channel="")=>new Response(null,{status:302,headers:{Location:"https://climeamai.meatnco.com/#/app/channels?meta="+encodeURIComponent(status)+(channel?"&channel="+encodeURIComponent(channel):"")}});
      const code=url.searchParams.get("code"), state=url.searchParams.get("state")||"";
      if(url.searchParams.get("error")) return finish("cancelled");
      if(!code||!state) return finish("failed");
      const stateHash=await sha256hex(state);
      const saved=await system(async t=>{ const [r]=await t`delete from meta_oauth_states where state_hash=decode(${stateHash},'hex') and expires_at>now() returning workspace_id,user_id,channel`; return r||null; });
      if(!saved) return finish("expired");
      if(!metaOauthReady()) return finish("setup_required",saved.channel);
      try {
        const tokenUrl="https://graph.facebook.com/"+META_GRAPH_VERSION+"/oauth/access_token?"+new URLSearchParams({client_id:META_APP_ID,redirect_uri:META_REDIRECT_URI,client_secret:META_APP_SECRET,code}).toString();
        const tr=await fetch(tokenUrl); const td=await tr.json().catch(()=>({}));
        if(!tr.ok||!td.access_token) return finish("failed",saved.channel);
        const userToken=td.access_token;
        await tx({workspaceId:saved.workspace_id,userId:saved.user_id},async t=>{
          if(saved.channel==="whatsapp"){
            let externalId=null, displayName="WhatsApp Business", wabaId=null;
            try {
              const businesses=await graph("/me/businesses?fields=id,name,owned_whatsapp_business_accounts{id,name,phone_numbers{id,display_phone_number,verified_name}}",userToken);
              for(const b of businesses.data||[]) for(const w of b.owned_whatsapp_business_accounts?.data||[]) { wabaId=w.id; const phone=w.phone_numbers?.data?.[0]; if(phone){externalId=phone.id;displayName=phone.verified_name||phone.display_phone_number||w.name;break;} }
            } catch {}
            if(!externalId) err(409,"meta_asset_not_found","No WhatsApp phone number was found for this Meta account.");
            await saveMetaChannel(t,saved.workspace_id,"whatsapp",externalId,displayName,userToken,{wabaId});
          } else {
            const pages=await graph("/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}",userToken);
            if(saved.channel==="facebook"){
              const page=(pages.data||[])[0]; if(!page)err(409,"meta_asset_not_found","No Facebook Page was found for this Meta account.");
              await saveMetaChannel(t,saved.workspace_id,"facebook",page.id,page.name,page.access_token||userToken,{pageId:page.id});
              try{await graph("/"+page.id+"/subscribed_apps?subscribed_fields=messages,messaging_postbacks,message_deliveries,message_reads",page.access_token||userToken,{method:"POST"});}catch{}
            } else {
              const page=(pages.data||[]).find(p=>p.instagram_business_account?.id); if(!page)err(409,"meta_asset_not_found","No Instagram professional account linked to a Facebook Page was found.");
              const ig=page.instagram_business_account;
              await saveMetaChannel(t,saved.workspace_id,"instagram",ig.id,ig.username?"@"+ig.username:"Instagram",page.access_token||userToken,{pageId:page.id,instagramId:ig.id});
              try{await graph("/"+page.id+"/subscribed_apps?subscribed_fields=messages,messaging_postbacks",page.access_token||userToken,{method:"POST"});}catch{}
            }
          }
          await audit(t,{user:{id:saved.user_id}},"meta_channel_connected",saved.workspace_id,{channel:saved.channel});
        });
        return finish("connected",saved.channel);
      } catch(e) { console.error("Meta callback",String(e?.message||e).slice(0,160)); return finish("failed",saved.channel); }
    }
    if (path === "/api/channels/meta/data-deletion" && method === "POST") {
      const signed=String(body.signed_request||""); if(!signed||!META_APP_SECRET) return json(req,{error:"meta_setup_required",message:"Data deletion callback needs META_APP_SECRET."},503);
      const [sig,payloadPart]=signed.split("."); if(!sig||!payloadPart)err(400,"invalid_input","Invalid signed request.");
      const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(META_APP_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
      const mac=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(payloadPart));
      if(b64(mac)!==sig)err(403,"signature_failed","Signature failed.");
      const payload=JSON.parse(new TextDecoder().decode(unb64(payloadPart)));
      const code="DEL-"+crypto.randomUUID().slice(0,8).toUpperCase();
      await system(t=>t`insert into data_deletion_requests(code,meta_user_id,status) values (${code},${String(payload.user_id||"")},'received')`);
      return json(req,{url:"https://climeamai.meatnco.com/data-deletion.html?code="+code,confirmation_code:code});
    }
    const chanRoute=path.match(/^\/api\/channels\/(whatsapp|facebook|instagram|website)$/);
    if (chanRoute && method === "PUT") { const wid=needWs(true); if(!boss())err(403,"not_allowed","Only owner or admin.");
      const externalId=text(body.externalId,1,120,"externalId"); const token=text(body.token,10,1000,"token");
      await tx(wsScope(),async t=>{
        const encryptedToken=await encryptMetaToken(token); await t`insert into channels(workspace_id,type,external_id,display_name,status,config) values (${wid},${chanRoute[1]},${externalId},${optText(body.account,120)},'pending',${JSON.stringify({note:'Manual token saved encrypted. Meta verification pending.',encryptedToken,tokenHint:'encrypted server side'})}::jsonb) on conflict(workspace_id,type) do update set external_id=excluded.external_id,display_name=excluded.display_name,status='pending',config=excluded.config,updated_at=now()`;
        await audit(t,ctx,"channel_connect_requested",wid,{type:chanRoute[1]});});
      return json(req,{ok:true,status:"pending",message:"Channel details saved. Meta verification is pending, so messages do not go live yet."});
    }
    if (chanRoute && method === "DELETE") { const wid=needWs(true);
      await tx(wsScope(),async t=>{await t`update channels set status='disconnected',config='{}'::jsonb,updated_at=now() where workspace_id=${wid} and type=${chanRoute[1]}`;await audit(t,ctx,"channel_disconnected",wid,{type:chanRoute[1]});});
      return json(req,{ok:true});
    }
    // Inbox
    const convShape=(c)=>({id:c.id,contactId:c.contact_id,name:c.name||"Website visitor",phone:c.phone||null,channel:c.channel==="website"?"Website":c.channel,status:c.status,aiPaused:c.ai_paused,humanReason:c.human_reason,aiReplies:c.ai_replies_count,counted:c.counted_conversations,lastMessage:c.last_message||null,lastMessageAt:c.last_message_at,unread:c.unread||0,notSent:Boolean(c.not_sent),readAt:c.team_read_at,createdAt:c.created_at});
    if (path === "/api/inbox/conversations" && method === "GET") { const wid=needWs();
      const rows=await tx(wsScope(),t=>t`select cv.*,c.name,c.phone,(select body from messages m where m.conversation_id=cv.id order by m.created_at desc limit 1) as last_message,(select count(*)::int from messages m where m.conversation_id=cv.id and m.sender_type='customer' and (cv.team_read_at is null or m.created_at>cv.team_read_at)) as unread,(select delivery in ('failed','not_connected') from messages m where m.conversation_id=cv.id and m.sender_type in ('ai','human') order by m.created_at desc limit 1) as not_sent from conversations cv left join contacts c on c.id=cv.contact_id where cv.workspace_id=${wid} order by cv.last_message_at desc nulls last limit 200`);
      return json(req,{conversations:rows.map(convShape)});
    }
    const convRoute=path.match(/^\/api\/inbox\/conversations\/([0-9a-f-]{36})(\/reply)?$/i);
    if (convRoute && method === "GET" && !convRoute[2]) { const wid=needWs();
      const out=await tx(wsScope(),async t=>{
        const [c]=await t`select cv.*,ct.name,ct.phone from conversations cv left join contacts ct on ct.id=cv.contact_id where cv.id=${convRoute[1]} and cv.workspace_id=${wid}`;
        if(!c)err(404,"not_found","Chat not found.");
        const msgs=await t`select id,sender_type,body,delivery,author_id,created_at from messages where workspace_id=${wid} and conversation_id=${c.id} order by created_at limit 500`;
        return {conversation:convShape(c),messages:msgs.map(m=>({id:m.id,from:m.sender_type,text:m.body,at:m.created_at,delivery:m.delivery,author:m.sender_type==="human"?"Team":null,by:m.sender_type==="ai"?"ai":null}))};});
      return json(req,out);
    }
    if (convRoute && method === "PATCH" && !convRoute[2]) { const wid=needWs(true);
      await tx(wsScope(),async t=>{
        if(body.read===true)await t`update conversations set team_read_at=now() where id=${convRoute[1]} and workspace_id=${wid}`;
        if(body.read===false)await t`update conversations set team_read_at=null where id=${convRoute[1]} and workspace_id=${wid}`;
        if("aiPaused" in body)await t`update conversations set ai_paused=${Boolean(body.aiPaused)},human_reason=${body.aiPaused?null:null},updated_at=now() where id=${convRoute[1]} and workspace_id=${wid}`;
        if(body.status)await t`update conversations set status=${String(body.status).slice(0,40)},human_reason=null,updated_at=now() where id=${convRoute[1]} and workspace_id=${wid}`;});
      return json(req,{ok:true});
    }
    if (convRoute && method === "POST" && convRoute[2]) { const wid=needWs(true); const txt=text(body.text,1,4000,"text");
      const out=await tx(wsScope(),async t=>{
        const [c]=await t`select * from conversations where id=${convRoute[1]} and workspace_id=${wid}`; if(!c)err(404,"not_found","Chat not found.");
        const delivery=c.channel==="website"?"sent":"not_connected";
        const [m]=await t`insert into messages(workspace_id,conversation_id,sender_type,body,delivery,author_id) values (${wid},${c.id},'human',${txt},${delivery},${ctx.user.id}) returning id`;
        await t`update conversations set ai_paused=true,status='open',human_reason=null,team_read_at=now(),last_message_at=now(),updated_at=now() where id=${c.id}`;
        return {id:m.id,delivery};});
      return json(req,out,201);
    }
    // CRM detail/tasks/import/notes
    if (path === "/api/crm/contacts/import" && method === "POST") { const wid=needWs(true); let added=0,changed=0;
      const items=Array.isArray(body.items)?body.items.slice(0,500):[];
      await tx(wsScope(),async t=>{for(const x of items){const name=optText(x.name||x.phone||x.email,120);if(!name)continue;
        const [old]=await t`select id from contacts where workspace_id=${wid} and ((${optText(x.phone,40)}::text is not null and phone=${optText(x.phone,40)}) or (${optText(x.email,200)}::text is not null and lower(email)=lower(${optText(x.email,200)}))) limit 1`;
        if(old){await t`update contacts set name=${name},phone=coalesce(phone,${optText(x.phone,40)}),email=coalesce(email,${optText(x.email,200)}),address=coalesce(${optText(x.address,300)},address),opt_in_at=${body.optIn?new Date().toISOString():null}::timestamptz,updated_at=now() where id=${old.id}`;changed++;}
        else{await t`insert into contacts(workspace_id,name,phone,email,channel,stage,address,opt_in_at) values (${wid},${name},${optText(x.phone,40)},${optText(x.email,200)},${optText(x.channel,40)||"import"},'new',${optText(x.address,300)},${body.optIn?new Date().toISOString():null}::timestamptz)`;added++;}}
        await audit(t,ctx,"contacts_imported",wid,{added,changed});});
      return json(req,{added,changed});
    }
    const contactRoute=path.match(/^\/api\/crm\/contacts\/([0-9a-f-]{36})(\/notes)?$/i);
    if (contactRoute && method === "GET" && !contactRoute[2]) { const wid=needWs();
      const out=await tx(wsScope(),async t=>{
        const [c]=await t`select id,name,phone,email,channel,stage,address,opt_in_at as "optInAt",opted_out_at as "optedOutAt",assigned_to as "assignedTo",created_at as "createdAt" from contacts where id=${contactRoute[1]} and workspace_id=${wid}`;
        if(!c)err(404,"not_found","Contact not found.");
        const tags=await t`select tg.name from contact_tags ct join tags tg on tg.id=ct.tag_id where ct.contact_id=${c.id} and ct.workspace_id=${wid}`.catch(()=>[]);
        const notes=await t`select n.id,n.body as text,coalesce(u.full_name,u.email,'Team') as by,n.created_at as at from contact_notes n left join users u on u.id=n.author_id where n.workspace_id=${wid} and n.contact_id=${c.id} order by n.created_at desc limit 100`;
        const chats=await t`select id,channel,status,last_message_at as at from conversations where workspace_id=${wid} and contact_id=${c.id} order by last_message_at desc limit 20`;
        const bookings=await t`select id,reference,service_name as service,starts_at as "startsAt",starts_at as at,status from bookings where workspace_id=${wid} and contact_id=${c.id} order by starts_at desc limit 20`;
        const orders=await t`select id,reference,total::float8 as total,currency,status,created_at as at from orders where workspace_id=${wid} and contact_id=${c.id} order by created_at desc limit 20`;
        const invoices=await t`select id,number,customer_name as "customerName",total::float8 as total,paid_amount::float8 as "paidAmount",(total-paid_amount)::float8 as "dueAmount",currency,status,due_date as "dueDate",status as "shownStatus" from customer_invoices where workspace_id=${wid} and contact_id=${c.id} order by created_at desc limit 20`;
        return {contact:{...c,tags:tags.map(x=>x.name),notes,assignedName:null},chats,bookings,orders,invoices};});
      return json(req,out);
    }
    if (contactRoute && method === "PATCH" && !contactRoute[2]) { const wid=needWs(true);
      const out=await tx(wsScope(),async t=>{
        const [old]=await t`select * from contacts where id=${contactRoute[1]} and workspace_id=${wid}`; if(!old)err(404,"not_found","Contact not found.");
        const [c]=await t`update contacts set name=${optText(body.name,120)||old.name},phone=${"phone" in body?optText(body.phone,40):old.phone},email=${"email" in body?optText(body.email,200):old.email},address=${"address" in body?optText(body.address,300):old.address},stage=${["new","contacted","booked","ordered","won","lost"].includes(body.stage)?body.stage:old.stage},opt_in_at=${"optIn" in body?(body.optIn?new Date().toISOString():null):old.opt_in_at}::timestamptz,opted_out_at=${body.optIn?null:old.opted_out_at}::timestamptz,updated_at=now() where id=${old.id} returning id,name,phone,email,channel,stage,address,opt_in_at as "optInAt",opted_out_at as "optedOutAt",created_at as "createdAt"`;
        if(Array.isArray(body.tags)){await t`delete from contact_tags where contact_id=${old.id} and workspace_id=${wid}`.catch(()=>{});
          for(const name of body.tags.slice(0,20)){const [tag]=await t`insert into tags(workspace_id,name) values (${wid},${String(name).slice(0,60)}) on conflict(workspace_id,name) do update set name=excluded.name returning id`;await t`insert into contact_tags(contact_id,tag_id,workspace_id) values (${old.id},${tag.id},${wid}) on conflict do nothing`.catch(()=>{});}}
        return {...c,tags:Array.isArray(body.tags)?body.tags:[],notes:[]};});
      return json(req,{contact:out});
    }
    if (contactRoute && method === "DELETE" && !contactRoute[2]) { const wid=needWs(true); if(!boss())err(403,"not_allowed","Only owner or admin.");
      await tx(wsScope(),async t=>{await t`delete from contacts where id=${contactRoute[1]} and workspace_id=${wid}`;await audit(t,ctx,"contact_deleted",wid,{contactId:contactRoute[1]});});
      return json(req,{ok:true});
    }
    if (contactRoute && method === "POST" && contactRoute[2]) { const wid=needWs(true);
      const [n]=await tx(wsScope(),t=>t`insert into contact_notes(workspace_id,contact_id,author_id,body) values (${wid},${contactRoute[1]},${ctx.user.id},${text(body.text,1,4000,"text")}) returning id,body as text,created_at as at`);
      return json(req,{note:{...n,by:ctx.user.name||ctx.user.email}},201);
    }
    if (path === "/api/crm/tasks" && method === "GET") { const wid=needWs();
      const tasks=await tx(wsScope(),t=>t`select id,title,contact_id as "contactId",due_at as "dueAt",status,created_at as "createdAt" from tasks where workspace_id=${wid} order by status,due_at nulls last,created_at desc limit 200`);
      return json(req,{tasks});
    }
    if (path === "/api/crm/tasks" && method === "POST") { const wid=needWs(true);
      const [task]=await tx(wsScope(),t=>t`insert into tasks(workspace_id,contact_id,title,due_at,status) values (${wid},${UUID.test(body.contactId||"")?body.contactId:null},${text(body.title,1,300,"title")},${body.dueAt||null}::timestamptz,'open') returning id,title,contact_id as "contactId",due_at as "dueAt",status`);
      return json(req,{task},201);
    }
    const taskRoute=path.match(/^\/api\/crm\/tasks\/([0-9a-f-]{36})$/i);
    if (taskRoute && method === "PATCH") { const wid=needWs(true);
      await tx(wsScope(),t=>t`update tasks set status=${body.done?"done":"open"},updated_at=now() where id=${taskRoute[1]} and workspace_id=${wid}`);
      return json(req,{ok:true});
    }
    // Bookings slots/patch, orders patch/check
    if (path === "/api/bookings/slots" && method === "GET") { const wid=needWs();
      const date=url.searchParams.get("date")||"";
      if(!/^\d{4}-\d\d-\d\d$/.test(date)) return json(req,{times:[]});
      const out=await tx(wsScope(),async t=>{
        const [p]=await t`select hours,slot_minutes,slot_capacity from agent_profiles where workspace_id=${wid}`;
        const [w]=await t`select timezone from workspaces where id=${wid}`;
        const day=["sun","mon","tue","wed","thu","fri","sat"][new Date(date+"T12:00:00Z").getUTCDay()];
        const hours=p?.hours?.[day]||p?.hours?.[day.slice(0,2)]||["09:00","17:00"];
        if(!hours||hours[0]>=hours[1])return{times:[]};
        const taken=await t`select starts_at from bookings where workspace_id=${wid} and status in ('confirmed','rescheduled') and starts_at::date=${date}::date`;
        const takenMap={};taken.forEach(b=>{const k=new Date(b.starts_at).toISOString().slice(11,16);takenMap[k]=(takenMap[k]||0)+1;});
        const times=[];let cur=Number(hours[0].slice(0,2))*60+Number(hours[0].slice(3,5));const end=Number(hours[1].slice(0,2))*60+Number(hours[1].slice(3,5));const step=p?.slot_minutes||60;
        while(cur+step<=end){const hh=String(Math.floor(cur/60)).padStart(2,"0")+":"+String(cur%60).padStart(2,"0");if((takenMap[hh]||0)<(p?.slot_capacity||1))times.push(hh);cur+=step;}
        return{times,timezone:w?.timezone};});
      return json(req,out);
    }
    const bookingRoute=path.match(/^\/api\/bookings\/([0-9a-f-]{36})$/i);
    if (bookingRoute && method === "PATCH") { const wid=needWs(true);
      await tx(wsScope(),async t=>{
        const [old]=await t`select * from bookings where id=${bookingRoute[1]} and workspace_id=${wid}`;if(!old)err(404,"not_found","Booking not found.");
        if(body.date&&body.time){const starts=new Date(`${body.date}T${body.time}:00`);const dur=old.ends_at&&old.starts_at?(new Date(old.ends_at)-new Date(old.starts_at)):3600000;
          await t`update bookings set starts_at=${starts.toISOString()},ends_at=${new Date(starts.getTime()+dur).toISOString()},status='rescheduled',updated_at=now() where id=${old.id}`;}
        else if(body.status)await t`update bookings set status=${String(body.status).slice(0,40)},updated_at=now() where id=${old.id}`;
        await audit(t,ctx,"booking_changed",wid,{bookingId:old.id});});
      return json(req,{ok:true});
    }
    if (path === "/api/orders/check" && method === "GET") { const wid=needWs();
      const phone=(url.searchParams.get("phone")||"").replace(/\D/g,"").slice(-9);
      if(phone.length<7)err(400,"invalid_input","Enter a full phone number.",{phone:"Enter a full phone number."});
      const rows=await tx(wsScope(),t=>t`select o.status,o.created_at from orders o left join contacts c on c.id=o.contact_id where o.workspace_id=${wid} and right(regexp_replace(coalesce(c.phone,''),'\\D','','g'),9)=${phone} order by o.created_at desc`);
      const delivered=rows.filter(r=>r.status==="delivered").length,cancelled=rows.filter(r=>r.status==="cancelled").length;
      return json(req,{orders:rows.length,delivered,cancelled,last:rows[0]?.created_at||null,advice:!rows.length?"No past orders. Call the customer before you send a large order.":cancelled>delivered?"More cancelled than delivered orders. Ask for part payment first.":"Past orders look normal."});
    }
    const orderRoute=path.match(/^\/api\/orders\/([0-9a-f-]{36})$/i);
    if (orderRoute && method === "PATCH") { const wid=needWs(true);
      await tx(wsScope(),async t=>{await t`update orders set status=${String(body.status||"pending").slice(0,40)},updated_at=now() where id=${orderRoute[1]} and workspace_id=${wid}`;await audit(t,ctx,"order_changed",wid,{orderId:orderRoute[1],status:body.status});});
      return json(req,{ok:true});
    }
    // Customer invoices detail/actions/settings
    const invShape2=(i,items=[])=>({id:i.id,number:i.number,contactId:i.contact_id,orderId:i.order_id,bookingId:i.booking_id,orderReference:i.order_reference||null,bookingReference:i.booking_reference||null,customerName:i.customer_name,phone:i.phone,email:i.email,address:i.address,currency:i.currency,subtotal:Number(i.subtotal),discount:Number(i.discount),taxLabel:i.tax_label,taxRate:Number(i.tax_rate),taxAmount:Number(i.tax_amount),deliveryCharge:Number(i.delivery_charge),total:Number(i.total),paidAmount:Number(i.paid_amount),dueAmount:Math.round((Number(i.total)-Number(i.paid_amount))*100)/100,status:i.status,shownStatus:i.status==="sent"&&i.due_date&&new Date(i.due_date)<new Date()?"overdue":i.status,issueDate:i.issue_date,dueDate:i.due_date,notes:i.notes,sentAt:i.sent_at,createdAt:i.created_at,items,payments:[]});
    const custPdf=path.match(/^\/api\/invoices\/([0-9a-f-]{36})\/pdf$/i);
    if (custPdf && method === "GET") { const wid=needWs();
      const inv=await tx(wsScope(),async t=>{const [i]=await t`select * from customer_invoices where id=${custPdf[1]} and workspace_id=${wid}`;if(!i)return null;
        const items=await t`select name,quantity::float8 as quantity,unit_price::float8 as "unitPrice" from customer_invoice_items where invoice_id=${i.id} order by position`;return invShape2(i,items);});
      if(!inv)err(404,"not_found","Invoice not found.");
      const esc=(x)=>String(x??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
      const html=`<!doctype html><title>${esc(inv.number)}</title><style>body{font-family:Arial,sans-serif;margin:40px;color:#101A22}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:10px;text-align:left}.r{text-align:right}</style><h1>Invoice ${esc(inv.number)}</h1><p>${esc(inv.customerName)}<br>Status: ${esc(inv.shownStatus)}<br>Due: ${esc(inv.dueDate||"")}</p><table><tr><th>Item</th><th class=r>Qty</th><th class=r>Amount</th></tr>${inv.items.map(x=>`<tr><td>${esc(x.name)}</td><td class=r>${x.quantity}</td><td class=r>${esc(inv.currency)} ${(x.quantity*x.unitPrice).toFixed(2)}</td></tr>`).join("")}<tr><td colspan=2><b>Total</b></td><td class=r><b>${esc(inv.currency)} ${inv.total.toFixed(2)}</b></td></tr><tr><td colspan=2>Due</td><td class=r>${esc(inv.currency)} ${inv.dueAmount.toFixed(2)}</td></tr></table><script>print()</script>`;
      return new Response(html,{headers:{...cors(req),"Content-Type":"text/html; charset=utf-8","Content-Disposition":`attachment; filename="${inv.number}.html"`}});
    }
    const custInv=path.match(/^\/api\/invoices\/([0-9a-f-]{36})(\/(payments|cancel|send))?$/i);
    if (custInv && method === "GET" && !custInv[2]) { const wid=needWs();
      const out=await tx(wsScope(),async t=>{
        const [i]=await t`select ci.*,o.reference as order_reference,b.reference as booking_reference from customer_invoices ci left join orders o on o.id=ci.order_id left join bookings b on b.id=ci.booking_id where ci.id=${custInv[1]} and ci.workspace_id=${wid}`;
        if(!i)err(404,"not_found","Invoice not found.");
        const items=await t`select name,quantity::float8 as quantity,unit_price::float8 as "unitPrice" from customer_invoice_items where workspace_id=${wid} and invoice_id=${i.id} order by position`;
        const payments=await t`select amount::float8 as amount,method,note,created_at as at from customer_invoice_payments where workspace_id=${wid} and invoice_id=${i.id} order by created_at`;
        const [w]=await t`select business_name from workspaces where id=${wid}`;const [s]=await t`select * from invoice_settings where workspace_id=${wid}`;const [p]=await t`select phone,address from agent_profiles where workspace_id=${wid}`;
        const inv=invShape2(i,items);inv.payments=payments;
        return {invoice:inv,business:{name:w?.business_name,address:s?.business_address||p?.address||"",phone:p?.phone||"",taxId:s?.tax_id||"",footer:s?.footer||"Thank you for your business."}};});
      return json(req,out);
    }
    if (custInv && method === "PATCH" && !custInv[2]) { const wid=needWs(true);
      const out=await tx(wsScope(),async t=>{
        const [old]=await t`select * from customer_invoices where id=${custInv[1]} and workspace_id=${wid} for update`;if(!old)err(404,"not_found","Invoice not found.");
        if(old.status!=="draft")err(409,"not_draft","Only a draft can be changed.");
        const items=body.items?itemsOf(body):await t`select name,quantity::float8 as quantity,unit_price::float8 as "unitPrice" from customer_invoice_items where invoice_id=${old.id} order by position`;
        const subtotal=items.reduce((n,x)=>n+x.quantity*x.unitPrice,0),discount=money(body.discount??old.discount,"discount"),delivery=money(body.deliveryCharge??old.delivery_charge,"deliveryCharge"),taxRate=Number(body.taxRate??old.tax_rate),taxAmount=Math.round(Math.max(0,subtotal-discount)*taxRate)/100,total=Math.max(0,subtotal-discount+taxAmount+delivery);
        const [i]=await t`update customer_invoices set customer_name=${optText(body.customerName,120)||old.customer_name},phone=${"phone" in body?optText(body.phone,40):old.phone},email=${"email" in body?optText(body.email,200):old.email},address=${"address" in body?optText(body.address,300):old.address},subtotal=${subtotal},discount=${discount},tax_rate=${taxRate},tax_amount=${taxAmount},delivery_charge=${delivery},total=${total},due_date=${body.dueDate||old.due_date}::date,notes=${"notes" in body?optText(body.notes,2000):old.notes},updated_at=now() where id=${old.id} returning *`;
        if(body.items){await t`delete from customer_invoice_items where invoice_id=${old.id}`;let pos=1;for(const x of items)await t`insert into customer_invoice_items(workspace_id,invoice_id,position,name,quantity,unit_price) values (${wid},${old.id},${pos++},${x.name},${x.quantity},${x.unitPrice})`;}
        return invShape2(i,items);});
      return json(req,{invoice:out});
    }
    if (custInv && method === "POST" && custInv[3] === "payments") { const wid=needWs(true);
      const out=await tx(wsScope(),async t=>{
        const [old]=await t`select * from customer_invoices where id=${custInv[1]} and workspace_id=${wid} for update`;if(!old)err(404,"not_found","Invoice not found.");
        if(old.status==="cancelled")err(409,"cancelled","This invoice is cancelled.");
        const amount=Math.round(Number(body.amount)*100)/100;if(!amount)err(400,"invalid_input","Enter an amount.",{amount:"Enter an amount."});
        const paid=Math.round((Number(old.paid_amount)+amount)*100)/100;if(paid<0||paid>Number(old.total))err(400,"invalid_input","Check amount.",{amount:"Check amount."});
        const status=paid>=Number(old.total)?"paid":paid>0?"partially_paid":"sent";
        await t`insert into customer_invoice_payments(workspace_id,invoice_id,amount,method,note,recorded_by) values (${wid},${old.id},${amount},${optText(body.method,60)||"cash"},${optText(body.note,500)},${ctx.user.id})`;
        const [i]=await t`update customer_invoices set paid_amount=${paid},status=${status},updated_at=now() where id=${old.id} returning *`;
        if(old.order_id)await t`update orders set payment_status=${status==="paid"?"paid":status==="partially_paid"?"partially_paid":"unpaid"},updated_at=now() where id=${old.order_id}`;
        await audit(t,ctx,"invoice_paid",wid,{invoiceId:old.id,amount});return invShape2(i);});
      return json(req,{invoice:out});
    }
    if (custInv && method === "POST" && custInv[3] === "cancel") { const wid=needWs(true);
      const out=await tx(wsScope(),async t=>{const [old]=await t`select * from customer_invoices where id=${custInv[1]} and workspace_id=${wid}`;if(!old)err(404,"not_found","Invoice not found.");
        if(Number(old.paid_amount)>0)err(409,"has_payment","Refund the payment first, then cancel.");
        const [i]=await t`update customer_invoices set status='cancelled',updated_at=now() where id=${old.id} returning *`;return invShape2(i);});
      return json(req,{invoice:out});
    }
    if (custInv && method === "POST" && custInv[3] === "send") { const wid=needWs(true);
      const out=await tx(wsScope(),async t=>{const [old]=await t`select * from customer_invoices where id=${custInv[1]} and workspace_id=${wid}`;if(!old)err(404,"not_found","Invoice not found.");
        if(old.status==="cancelled")err(409,"cancelled","This invoice is cancelled.");
        if(body.by==="email"&&!Deno.env.get("EMAIL_PROVIDER_API_KEY"))err(409,"not_connected","No email service is connected. Download or print the invoice and send it yourself.");
        if(body.by==="chat"){const [c]=await t`select id from conversations where workspace_id=${wid} and contact_id=${old.contact_id} and channel='website' order by last_message_at desc limit 1`;
          if(!c)err(409,"not_connected","Social channels are not connected. This works for customers with an open website chat.");
          await t`insert into messages(workspace_id,conversation_id,sender_type,body,delivery,author_id) values (${wid},${c.id},'human',${"Invoice "+old.number+". Total: "+old.total+" "+old.currency+"."},'sent',${ctx.user.id})`;}
        const [i]=await t`update customer_invoices set status=${old.status==="draft"?"sent":old.status},sent_at=now(),updated_at=now() where id=${old.id} returning *`;return invShape2(i);});
      return json(req,{invoice:out});
    }
    if (path === "/api/invoice-settings" && method === "GET") { const wid=needWs();
      const [s]=await tx(wsScope(),t=>t`select prefix,auto_from_order as "autoFromOrder",tax_label as "taxLabel",tax_rate::float8 as "taxRate",due_days as "dueDays",business_address as "businessAddress",tax_id as "taxId",footer from invoice_settings where workspace_id=${wid}`);
      return json(req,{settings:s||{prefix:"INV",autoFromOrder:true,taxLabel:"VAT",taxRate:0,dueDays:7,businessAddress:"",taxId:"",footer:"Thank you for your business."},emailConnected:Boolean(Deno.env.get("EMAIL_PROVIDER_API_KEY"))});
    }
    if (path === "/api/invoice-settings" && method === "PUT") { const wid=needWs(true); if(!boss())err(403,"not_allowed","Only owner or admin.");
      if(!/^[A-Z]{2,6}$/.test(body.prefix||""))err(400,"invalid_input","Use 2 to 6 capital letters.",{prefix:"Use 2 to 6 capital letters."});
      await tx(wsScope(),async t=>{await t`insert into invoice_settings(workspace_id,prefix,auto_from_order,tax_label,tax_rate,due_days,business_address,tax_id,footer) values (${wid},${body.prefix},${Boolean(body.autoFromOrder)},${optText(body.taxLabel,20)||"VAT"},${Math.min(100,Math.max(0,Number(body.taxRate)||0))},${Math.min(365,Math.max(0,Number(body.dueDays)||7))},${optText(body.businessAddress,500)},${optText(body.taxId,100)},${optText(body.footer,500)}) on conflict(workspace_id) do update set prefix=excluded.prefix,auto_from_order=excluded.auto_from_order,tax_label=excluded.tax_label,tax_rate=excluded.tax_rate,due_days=excluded.due_days,business_address=excluded.business_address,tax_id=excluded.tax_id,footer=excluded.footer,updated_at=now()`;
        await audit(t,ctx,"invoice_settings_changed",wid,{});});
      return json(req,{ok:true});
    }
    // Small lists: quick replies, templates, flows, campaigns, support
    const smallDefs={
      "quick-replies":{table:"quick_replies",cols:"id,title,body,created_at as \"createdAt\""},
      "templates":{table:"message_templates",cols:"id,name,channel,body,approval_status as status,created_at as \"createdAt\""},
      "flows":{table:"chatbot_flows",cols:"id,name,definition,enabled,created_at as \"createdAt\""},
      "campaigns":{table:"campaigns",cols:"id,name,channel,body,status,audience_rules,created_at as \"createdAt\""},
      "support":{table:"support_tickets",cols:"id,subject,body,status,created_at as \"createdAt\""},
    };
    const smallRoute=path.match(/^\/api\/(quick-replies|templates|flows|campaigns|support)(?:\/([0-9a-f-]{36}))?(\/send)?$/i);
    if (smallRoute && !smallRoute[3]) { const kind=smallRoute[1],def=smallDefs[kind],wid=needWs(method!=="GET");
      if(method==="GET"&&!smallRoute[2]){
        const items=await tx(wsScope(),t=>t.unsafe(`select ${def.cols} from ${def.table} where workspace_id=$1 order by created_at desc limit 200`,[wid]));
        if(kind==="campaigns"){const audience=await tx(wsScope(),t=>t`select stage,count(*)::int as total,count(*) filter(where opt_in_at is not null and opted_out_at is null)::int as allowed,count(*) filter(where opted_out_at is not null)::int as "optedOut" from contacts where workspace_id=${wid} group by stage`);
          return json(req,{items:items.map(c=>({...c,stage:c.audience_rules?.stage||"all"})),audience});}
        return json(req,{items});
      }
      if(method==="POST"&&!smallRoute[2]){
        const out=await tx(wsScope(),async t=>{
          if(kind==="quick-replies"){const [x]=await t`insert into quick_replies(workspace_id,title,body) values (${wid},${text(body.title,1,120,"title")},${text(body.body,1,4000,"body")}) returning id`;return{id:x.id};}
          if(kind==="templates"){const [x]=await t`insert into message_templates(workspace_id,name,channel,body,approval_status) values (${wid},${text(body.name,1,120,"name")},${optText(body.channel,40)||"whatsapp"},${text(body.body,1,4000,"body")},'draft') returning id`;return{id:x.id};}
          if(kind==="flows"){const keywords=Array.isArray(body.keywords)?body.keywords.slice(0,20):[];if(!keywords.length)err(400,"invalid_input","Add at least one word.",{keywords:"Add at least one word."});
            const [x]=await t`insert into chatbot_flows(workspace_id,name,definition,enabled) values (${wid},${text(body.name,1,120,"name")},${JSON.stringify({keywords,reply:text(body.reply,1,4000,"reply")})}::jsonb,true) returning id`;return{id:x.id};}
          if(kind==="campaigns"){const [x]=await t`insert into campaigns(workspace_id,name,channel,body,status,audience_rules) values (${wid},${text(body.name,1,120,"name")},'whatsapp',${text(body.body,1,4000,"body")},'draft',${JSON.stringify({stage:body.stage||"all"})}::jsonb) returning id`;return{id:x.id};}
          const [x]=await t`insert into support_tickets(workspace_id,subject,body,status,created_by) values (${wid},${text(body.subject,1,200,"subject")},${text(body.body,1,4000,"body")},'open',${ctx.user.id}) returning id`;return{id:x.id};});
        return json(req,out,201);
      }
      if(method==="PATCH"&&smallRoute[2]&&kind==="flows"){
        await tx(wsScope(),t=>t`update chatbot_flows set enabled=${Boolean(body.enabled)},updated_at=now() where id=${smallRoute[2]} and workspace_id=${wid}`);
        return json(req,{ok:true});
      }
      if(method==="DELETE"&&smallRoute[2]){
        await tx(wsScope(),t=>t.unsafe(`delete from ${def.table} where id=$1 and workspace_id=$2`,[smallRoute[2],wid]));
        return json(req,{ok:true});
      }
    }
    if (smallRoute && smallRoute[3] && method === "POST") { needWs(true);
      return json(req,{error:"not_connected",message:"Sending campaigns needs a live WhatsApp account and a message template that Meta has approved. The draft is kept."},409);
    }
    if (path === "/api/automations" && method === "GET") { const wid=needWs();
      const AUTO={new_lead_task:"New lead: make a call task for the team",quiet_lead_task:"Quiet lead: make a follow-up task after 3 days",booking_reminder:"Booking: email a reminder one day before"};
      const rows=await tx(wsScope(),t=>t`select trigger_type,enabled from automations where workspace_id=${wid}`).catch(()=>[]);
      return json(req,{items:Object.keys(AUTO).map(k=>({type:k,name:AUTO[k],enabled:Boolean(rows.find(r=>r.trigger_type===k)?.enabled)})),emailConnected:Boolean(Deno.env.get("EMAIL_PROVIDER_API_KEY"))});
    }
    if (path === "/api/automations" && method === "PUT") { const wid=needWs(true);
      await tx(wsScope(),async t=>{const [old]=await t`select id from automations where workspace_id=${wid} and trigger_type=${String(body.type||"")}`;
        if(old)await t`update automations set enabled=${Boolean(body.enabled)},updated_at=now() where id=${old.id}`;
        else await t`insert into automations(workspace_id,name,trigger_type,config,enabled) values (${wid},${String(body.type||"automation")},${String(body.type||"")},'{}'::jsonb,${Boolean(body.enabled)})`;
        await audit(t,ctx,"automation_changed",wid,{type:body.type,enabled:Boolean(body.enabled)});});
      return json(req,{ok:true});
    }
    if (path === "/api/reports" && method === "GET") { const wid=needWs();
      const out=await tx(wsScope(),async t=>{
        const days=await t`select to_char(d,'YYYY-MM-DD') as day,(select count(*)::int from messages m where m.workspace_id=${wid} and m.sender_type='customer' and m.created_at::date=d::date) as received,(select count(*)::int from messages m where m.workspace_id=${wid} and m.sender_type='ai' and m.created_at::date=d::date) as ai from generate_series(current_date-13,current_date,'1 day') d order by d`;
        const channels=await t`select initcap(channel) as channel,count(*)::int as chats,coalesce(sum(ai_replies_count),0)::int as "aiReplies" from conversations where workspace_id=${wid} group by channel`;
        const stages=await t`select stage,count(*)::int as n from contacts where workspace_id=${wid} group by stage`;
        const [tot]=await t`select (select count(*)::int from contacts where workspace_id=${wid}) as leads,(select count(*)::int from bookings where workspace_id=${wid}) as bookings,(select count(*)::int from orders where workspace_id=${wid} and status<>'cancelled') as orders,coalesce((select sum(total) from orders where workspace_id=${wid} and status<>'cancelled'),0)::float8 as "orderValue",(select count(*)::int from conversations where workspace_id=${wid} and human_reason is not null) as "toPeople",(select count(*)::int from (select contact_id from orders where workspace_id=${wid} and contact_id is not null group by contact_id having count(*)>1) x) as "repeatCustomers"`;
        return {rule:"1 conversation = same customer, same channel, 24 hours, up to 10 AI replies.",days:days.map(d=>({day:(d.day instanceof Date?d.day.toISOString().slice(0,10):String(d.day).slice(0,10)),received:Number(d.received||0),ai:Number(d.ai||0)})),channels:channels.map(c=>({channel:c.channel||"Website",chats:Number(c.chats||0),aiReplies:Number(c.aiReplies||0)})),stages:stages.map(x=>({stage:x.stage,n:Number(x.n||0)})),totals:{leads:Number(tot.leads||0),bookings:Number(tot.bookings||0),orders:Number(tot.orders||0),orderValue:Number(tot.orderValue||0),toPeople:Number(tot.toPeople||0),repeatCustomers:Number(tot.repeatCustomers||0)}};});
      return json(req,out);
    }
    // ERP
    const ERP_SYSTEMS=[["hubspot","HubSpot"],["salesforce","Salesforce"],["zoho","Zoho CRM"],["gohighlevel","GoHighLevel"],["odoo","Odoo"],["erpnext","ERPNext"],["sap","SAP S/4HANA"],["custom","Custom ERP/CRM (API or webhook)"]].map(([key,name])=>({key,name,objects:key==="custom"?["contacts","leads","orders","bookings","invoices","products","payments"]:["contacts","orders"],receives:["contacts"],needsUrl:key==="custom"?"https://api.yourcompany.com/climeam":null,secrets:[["token","API key / token"]],settings:[],mapping:{contacts:{phone:"phone",email:"email",address:"address"}}}));
    if (path === "/api/erp" && method === "GET") { const wid=needWs();
      const out=await tx(wsScope(),async t=>{const v=await workspaceView(t,wid);
        const connections=await t`select id,system,label,direction,base_url as "baseUrl",settings,field_map as "fieldMap",objects,status,last_sync_at as "lastSyncAt",last_error as "lastError",null as "keyHint" from erp_connections where workspace_id=${wid} order by created_at`;
        return {allowed:v.services.some(s=>s.service==="erp_sync"&&s.allowed),systems:ERP_SYSTEMS,fields:{contacts:["name","phone","email","address","stage","channel"],orders:["reference","name","phone","total","currency","status","address","items","createdAt"],bookings:["reference","name","phone","service","startsAt","status"],invoices:["number","customerName","phone","email","total","paidAmount","currency","status","dueDate"],products:["name","price","unit","kind","description"],leads:["name","phone","email","stage","channel"],payments:["invoiceNumber","amount","method","createdAt"]},connections};});
      return json(req,out);
    }
    const erpPut=path.match(/^\/api\/erp\/([a-z]+)$/);
    if (erpPut && method === "PUT") { const wid=needWs(true); if(!boss())err(403,"not_allowed","Only owner or admin.");
      const sys=ERP_SYSTEMS.find(s=>s.key===erpPut[1]); if(!sys)err(404,"not_found","System not found.");
      if(!Array.isArray(body.objects)||!body.objects.length)err(400,"invalid_input","Choose at least one record type.");
      const [c]=await tx(wsScope(),t=>t`insert into erp_connections(workspace_id,system,label,direction,base_url,settings,field_map,objects,status) values (${wid},${sys.key},${sys.name},${optText(body.direction,20)||"both"},${optText(body.baseUrl,500)},${JSON.stringify(body.settings||{})}::jsonb,${JSON.stringify(body.fieldMap||{})}::jsonb,${JSON.stringify(body.objects)}::jsonb,'not_tested') on conflict(workspace_id,system) do update set direction=excluded.direction,base_url=excluded.base_url,settings=excluded.settings,field_map=excluded.field_map,objects=excluded.objects,status='not_tested',updated_at=now() returning id`);
      return json(req,{id:c.id});
    }
    const erpRoute=path.match(/^\/api\/erp\/([0-9a-f-]{36})\/(test|sync|disconnect|log)$/i);
    if (erpRoute) { const wid=needWs(method!=="GET");
      if(erpRoute[2]==="log"&&method==="GET"){
        const log=await tx(wsScope(),t=>t`select id,direction,object,ok,records,message,created_at as at from erp_sync_log where workspace_id=${wid} and connection_id=${erpRoute[1]} order by created_at desc limit 100`);
        return json(req,{log});
      }
      if(method==="POST"){
        const out=await tx(wsScope(),async t=>{
          const [c]=await t`select * from erp_connections where id=${erpRoute[1]} and workspace_id=${wid}`;if(!c)err(404,"not_found","Connection not found.");
          if(erpRoute[2]==="disconnect"){await t`update erp_connections set status='disconnected',updated_at=now() where id=${c.id}`;await audit(t,ctx,"erp_disconnected",wid,{system:c.system});return{ok:true};}
          const message="Connection saved. Live "+c.label+" sync is not enabled yet, so no records were sent or received.";
          await t`insert into erp_sync_log(workspace_id,connection_id,direction,object,ok,records,message) values (${wid},${c.id},${erpRoute[2]==="test"?"test":c.direction},null,false,0,${message})`;
          await t`update erp_connections set status='not_tested',last_error=${message},updated_at=now() where id=${c.id}`;
          return {ok:false,message,pushed:0,pulled:0,errors:[message]};});
        return json(req,out);
      }
    }
    // Team
    if (path === "/api/team" && method === "GET") { const wid=needWs();
      const out=await tx(wsScope(),async t=>{
        const members=await t`select m.id,coalesce(u.full_name,u.email) as name,u.email,m.role,(u.mfa_enabled_at is not null) as "mfaEnabled" from team_members m join users u on u.id=m.user_id where m.workspace_id=${wid} order by m.created_at`;
        const invites=await t`select id,email,role,expires_at as "expiresAt" from one_time_links where workspace_id=${wid} and kind='team_invite' and used_at is null and expires_at>now() order by created_at desc`;
        return {members,invites};});
      return json(req,out);
    }
    if (path === "/api/team/invites" && method === "POST") { const wid=needWs(true); if(!boss())err(403,"not_allowed","Only owner or admin.");
      const mail=emailOf(body.email),role=["admin","agent","viewer"].includes(body.role)?body.role:"agent";
      const token=b64(crypto.getRandomValues(new Uint8Array(32))),hash=await sha256hex(token);
      await tx(wsScope(),async t=>{
        const v=await workspaceView(t,wid);const [n]=await t`select (select count(*) from team_members where workspace_id=${wid})+(select count(*) from one_time_links where workspace_id=${wid} and kind='team_invite' and used_at is null and expires_at>now()) as n`;
        if(Number(n.n)>=v.plan.teamSeats)err(409,"no_seats","All team seats of this plan are in use.");
        await t`insert into one_time_links(token_hash,kind,workspace_id,email,role,created_by,expires_at) values (decode(${hash},'hex'),'team_invite',${wid},${mail},${role},${ctx.user.id},now()+interval '7 days')`;
        await audit(t,ctx,"team_invited",wid,{email:mail,role});});
      return json(req,{link:"https://climeamai.meatnco.com/#link="+token},201);
    }
    const teamMember=path.match(/^\/api\/team\/members\/([0-9a-f-]{36})$/i);
    if (teamMember && (method === "PATCH" || method === "DELETE")) { const wid=needWs(true); if(!boss())err(403,"not_allowed","Only owner or admin.");
      await tx(wsScope(),async t=>{
        const [m]=await t`select * from team_members where id=${teamMember[1]} and workspace_id=${wid}`;if(!m)err(404,"not_found","Person not found.");
        if(m.role==="owner"){const [n]=await t`select count(*)::int as n from team_members where workspace_id=${wid} and role='owner'`;if(n.n<=1)err(409,"last_owner","A workspace needs at least one owner.");}
        if(method==="PATCH"){const role=["owner","admin","agent","viewer"].includes(body.role)?body.role:m.role;await t`update team_members set role=${role} where id=${m.id}`;await audit(t,ctx,"team_role_changed",wid,{memberId:m.id,role});}
        else{await t`delete from team_members where id=${m.id}`;await audit(t,ctx,"team_member_removed",wid,{memberId:m.id});}});
      return json(req,{ok:true});
    }
    const teamInvite=path.match(/^\/api\/team\/invites\/([0-9a-f-]{36})$/i);
    if (teamInvite && method === "DELETE") { const wid=needWs(true);
      await tx(wsScope(),t=>t`update one_time_links set used_at=now() where id=${teamInvite[1]} and workspace_id=${wid} and kind='team_invite'`);
      return json(req,{ok:true});
    }
    const exportRoute=path.match(/^\/api\/export\/(contacts|bookings|orders|invoices)$/);
    if (exportRoute && method === "GET") { const wid=needWs(); const kind=exportRoute[1];
      const cols={contacts:["name","phone","email","address","channel","stage","createdAt"],bookings:["reference","name","phone","service","startsAt","status"],orders:["reference","name","phone","total","currency","status","createdAt"],invoices:["number","customerName","phone","total","paidAmount","currency","status","dueDate"]}[kind];
      const rows=await tx(wsScope(),async t=>{
        let data=[];
        if(kind==="contacts")data=await t`select name,phone,email,address,channel,stage,created_at as "createdAt" from contacts where workspace_id=${wid} order by created_at desc limit 1000`;
        if(kind==="bookings")data=await t`select b.reference,c.name,c.phone,b.service_name as service,b.starts_at as "startsAt",b.status from bookings b left join contacts c on c.id=b.contact_id where b.workspace_id=${wid} order by b.starts_at desc limit 1000`;
        if(kind==="orders")data=await t`select o.reference,c.name,c.phone,o.total::float8 as total,o.currency,o.status,o.created_at as "createdAt" from orders o left join contacts c on c.id=o.contact_id where o.workspace_id=${wid} order by o.created_at desc limit 1000`;
        if(kind==="invoices")data=await t`select number,customer_name as "customerName",phone,total::float8 as total,paid_amount::float8 as "paidAmount",currency,status,due_date as "dueDate" from customer_invoices where workspace_id=${wid} order by created_at desc limit 1000`;
        await audit(t,ctx,"data_downloaded",wid,{kind});
        return data.map(x=>cols.map(c=>x[c]??null));});
      return json(req,{columns:cols,rows});
    }
    if (path === "/api/audit" && method === "GET") { const wid=needWs();
      const entries=await tx(wsScope(),t=>t`select a.id,a.action,a.detail,a.created_at as at,coalesce(u.full_name,u.email,'System') as actor from audit_logs a left join users u on u.id=a.actor_user_id where a.workspace_id=${wid} order by a.created_at desc limit 200`);
      return json(req,{entries});
    }
    if (path.startsWith("/api/")) return json(req, { error: "not_connected", message: "This route is not connected in the pilot API yet.", route: `${method} ${path}` }, 501);
    return json(req, { error: "not_found", message: "Route not found." }, 404);
  } catch (e) {
    if (e instanceof HttpError) return json(req, { error: e.code, message: e.message, fields: e.fields || undefined }, e.status);
    console.error(e);
    return json(req, { error: "server_error", code: e.code || null, message: "Something went wrong. Please try again." }, 500);
  }
});
