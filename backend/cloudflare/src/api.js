// Climeam AI Agent API on Cloudflare Workers (Pages _worker.js advanced mode) + D1.
// Same-origin in production: https://climeamai.meatnco.com/api/* and /webhooks/meta
// Secrets come from Cloudflare env bindings only. Never put secret values in code.
export const VERSION = "0.9.9-cloudflare-website-chat-cors";
const SCHEMA_VERSION = "2027-01-01-v1";
const PLANS = {
  starter: { key:"starter", name:"Starter", priceUsdMonthly:49, conversationsPerMonth:300, crmLevel:"simple", teamSeats:2, channels:["whatsapp"],
    services:["whatsapp","inbox","live_replies","ai_setup","simple_crm","lead_capture","human_takeover","basic_reports","invoices"] },
  growth: { key:"growth", name:"Growth", priceUsdMonthly:99, conversationsPerMonth:1000, crmLevel:"standard", teamSeats:5, channels:["whatsapp","instagram","facebook"],
    services:["whatsapp","instagram","facebook","inbox","live_replies","ai_setup","standard_crm","lead_capture","human_takeover","booking","orders","invoices","follow_up","pipeline","tags_groups","quick_replies","templates","basic_automations","analytics"] },
  pro: { key:"pro", name:"Pro", priceUsdMonthly:199, conversationsPerMonth:2000, crmLevel:"advanced", teamSeats:10, channels:["whatsapp","instagram","facebook","website","telegram","tiktok","x"],
    services:["whatsapp","instagram","facebook","website_chat","telegram","tiktok","x","all_social_media","ecommerce_sync","erp_sync","inbox","live_replies","ai_setup","advanced_crm","lead_capture","human_takeover","booking","orders","invoices","follow_up","pipeline","tags_groups","quick_replies","templates","campaigns","basic_automations","advanced_automations","chatbot_flows","fraud_checker","lead_finder","api_webhooks","white_label","analytics","advanced_analytics","custom_fields","multi_location"] },
};
const SERVICE_KEYS = [...new Set(Object.values(PLANS).flatMap(p=>p.services).concat(["website_chat","basic_reports"]))];
const TRIAL_SERVICES = ["website_chat","booking","orders"];
// Facebook + Instagram use ONE Meta consent via Facebook Login for Business.
// 2027-01-01: instagram_manage_messages added Ready for testing, FLB config
// 1736035434978896 created (system-user token, 60-day expiry, Pages+IG,
// 7 permissions). With FLB, config_id REPLACES scope in dialog: Meta reads
// permissions/assets/token type from configuration. Env META_FLB_CONFIG_ID
// overrides; set empty/off to fall back to scope dialog (now incl. IG scope).
const META_PAGE_SCOPES="pages_show_list,pages_read_engagement,pages_manage_metadata,pages_messaging,instagram_basic,instagram_manage_messages,business_management";
const metaConfigId=(env={})=>{ const v=env.META_FLB_CONFIG_ID; if(v!==undefined&&String(v).trim()==="") return null; const id=String(v||"1736035434978896").replace(/[^0-9]/g,""); return id||null; };
const metaScopes=(env={})=>({ whatsapp:"whatsapp_business_management,whatsapp_business_messaging,business_management",
  facebook:META_PAGE_SCOPES, instagram:META_PAGE_SCOPES });
// System-user FLB token expires in 60 days (config setting), not never.
// Warn from 14 days before; reconnect refreshes it.
const metaTokenInfo=(cfg={})=>{
  let exp=cfg.tokenExpiresAt||null;
  if(!exp&&cfg.connectedAt){ const d=new Date(cfg.connectedAt); if(!isNaN(d)) exp=new Date(d.getTime()+60*86400000).toISOString(); }
  if(!exp) return {tokenExpiresAt:null,tokenDaysLeft:null,tokenWarning:null};
  const days=Math.ceil((new Date(exp)-Date.now())/86400000);
  return {tokenExpiresAt:exp,tokenDaysLeft:days,
    tokenWarning:days<0?"Meta token expired. Tap Reconnect to refresh it.":days<=14?`Meta token expires in ${days} day${days===1?"":"s"}. Tap Reconnect to refresh it before it stops.` :null};
};
class HttpError extends Error { constructor(status,code,message,fields){ super(message); this.status=status; this.code=code; this.fields=fields; } }
const err=(s,c,m,f)=>{ throw new HttpError(s,c,m,f); };
const nowIso=()=>new Date().toISOString();
const addDays=(d,n)=>new Date(Date.now()+n*86400000).toISOString();
const uid=()=>crypto.randomUUID();
const b64=(buf)=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=(s)=>Uint8Array.from(atob(String(s).replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
async function sha256hex(text){ const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)); return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join(""); }
const token32=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
// Cloudflare Workers WebCrypto rejects PBKDF2 above 100,000 iterations
// (NotSupportedError in production; local Node/workerd may not enforce it).
// 210,000 here made live register/login/bootstrap return 500. Use the
// platform maximum for every new hash.
const PBKDF2_ITERATIONS=100000;
async function hashPassword(pw){
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw.normalize("NFKC")),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations:PBKDF2_ITERATIONS},key,256);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${b64(salt)}$${b64(bits)}`;
}
async function verifyPassword(hash,pw){
  if(!hash){ await hashPassword("dummy-password-for-timing"); return false; }
  const [kind,iter,salt,want]=String(hash).split("$");
  const iterations=Number(iter);
  // Hashes written elsewhere above the Workers cap cannot be verified here;
  // fail as a wrong password (reset required) instead of a 500.
  if(kind!=="pbkdf2-sha256"||!salt||!want||!Number.isInteger(iterations)||iterations<1||iterations>PBKDF2_ITERATIONS) return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw.normalize("NFKC")),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:unb64(salt),iterations},key,256);
  const got=b64(bits); if(got.length!==want.length) return false;
  let diff=0; for(let i=0;i<got.length;i++) diff|=got.charCodeAt(i)^want.charCodeAt(i);
  return diff===0;
}
function checkPassword(pw,mail){
  const p=pw.toLowerCase(), name=String(mail).split("@")[0].toLowerCase();
  if(pw.length<12) err(400,"invalid_input","Use at least 12 characters.",{password:"Use at least 12 characters."});
  if(new Set(p).size<5) err(400,"invalid_input","This password is too easy to guess.",{password:"This password is too easy to guess."});
  if(name.length>3&&p.includes(name)) err(400,"invalid_input","Do not use your email name in the password.",{password:"Do not use your email name in the password."});
}
const text=(v,min,max,field)=>{ const s=typeof v==="string"?v.trim():""; if(s.length<min||s.length>max) err(400,"invalid_input",`Check ${field}.`,{[field]:`Use ${min} to ${max} characters.`}); return s; };
const optText=(v,max)=>typeof v==="string"&&v.trim()?v.trim().slice(0,max):null;
const emailOf=(v)=>{ const s=text(v,3,200,"email").toLowerCase(); if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) err(400,"invalid_input","Enter a valid email.",{email:"Enter a valid email."}); return s; };
const slug=(s)=>s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,30)||"workspace";
const money=(v,field="amount")=>{ const n=Number(v); if(!Number.isFinite(n)||n<0||n>10000000) err(400,"invalid_input",`Check ${field}.`,{[field]:"Use a valid amount."}); return Math.round(n*100)/100; };
const esc=(x)=>String(x??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const J=(s,d)=>{ try{ return s?JSON.parse(s):d; }catch{ return d; } };
// Website-chat allowed origins: canonical scheme://host[:port] only.
// Stored values from older saves may carry a trailing slash, a path or
// upper-case host; normalize at check time so they still match.
const normalizeOrigin=(value)=>{
  if(typeof value!=="string") return null;
  const raw=value.trim();
  if(!raw||/\s/.test(raw)) return null;
  let u; try{ u=new URL(raw); }catch{ return null; }
  if(u.protocol!=="http:"&&u.protocol!=="https:") return null;
  if(!u.hostname||u.hostname.includes("*")||u.username||u.password) return null;
  return u.origin;
};
const normalizeAllowedOrigins=(value)=>{
  const bad=()=>err(400,"invalid_input","Use exact website addresses like https://www.example.com or http://localhost:3004, one per line.",{allowedOrigins:"Use exact addresses like https://www.example.com or http://localhost:3004."});
  if(!Array.isArray(value)||value.length>20) bad();
  const out=[];
  for(const item of value){ const o=normalizeOrigin(item); if(!o) bad(); if(!out.includes(o)) out.push(o); }
  return out;
};
const storedAllowedOrigins=(widget)=>Array.isArray(widget?.allowedOrigins)
  ? [...new Set(widget.allowedOrigins.map(normalizeOrigin).filter(Boolean))] : [];

// ---------- D1 store ----------
let schemaReady=null;
async function ensureSchema(db){
  if(!db) err(503,"database_not_connected","Cloudflare D1 binding DB is not connected yet. Add D1 database climeam-ai-agent with binding name DB in Cloudflare Pages settings.");
  if(schemaReady) return schemaReady;
  schemaReady=(async()=>{
    // Fast path: schema already built by an earlier isolate. One small read
    // instead of 14 CREATE TABLE + 13 PRAGMA round trips, which made cold
    // health/auth take seconds. Full build/heal runs only when missing.
    try{
      const v=await db.prepare("SELECT data FROM settings WHERE key='schema_version'").first();
      if(v&&JSON.parse(v.data||'""')===SCHEMA_VERSION) return;
    }catch(e){ /* no settings table yet: fall through to full build */ }
    const stmts=[
      `CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE COLLATE NOCASE,password_hash TEXT,full_name TEXT,is_company_admin INTEGER DEFAULT 0,password_changed_at TEXT,mfa_secret TEXT,mfa_enabled_at TEXT,temporary_password_until TEXT,disabled_at TEXT,last_login_at TEXT,preferences TEXT DEFAULT '{}',created_at TEXT,updated_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE,user_id TEXT,workspace_id TEXT,visit_workspace_id TEXT,visit_until TEXT,mfa_pending INTEGER DEFAULT 0,mfa_verified_at TEXT,ip_address TEXT,user_agent TEXT,expires_at TEXT,created_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY,business_name TEXT,subdomain TEXT UNIQUE,plan_key TEXT,status TEXT,data TEXT DEFAULT '{}',created_at TEXT,updated_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY,workspace_id TEXT,user_id TEXT,role TEXT,created_at TEXT,UNIQUE(workspace_id,user_id))`,
      `CREATE TABLE IF NOT EXISTS docs(collection TEXT,workspace_id TEXT,id TEXT,data TEXT,created_at TEXT,updated_at TEXT,PRIMARY KEY(collection,id))`,
      `CREATE INDEX IF NOT EXISTS docs_ws ON docs(collection,workspace_id,created_at)`,
      `CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,data TEXT,updated_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS counters(workspace_id TEXT,kind TEXT,next_value INTEGER,PRIMARY KEY(workspace_id,kind))`,
      `CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,workspace_id TEXT,actor_user_id TEXT,action TEXT,detail TEXT,created_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY,kind TEXT,email_key TEXT,ip_address TEXT,succeeded INTEGER DEFAULT 0,created_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY,kind TEXT,token_hash TEXT UNIQUE,user_id TEXT,workspace_id TEXT,email TEXT,role TEXT,expires_at TEXT,used_at TEXT,created_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS oauth_states(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE,workspace_id TEXT,user_id TEXT,channel TEXT,expires_at TEXT,created_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS visitors(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE,workspace_id TEXT,contact_id TEXT,conversation_id TEXT,expires_at TEXT,created_at TEXT)`,
      `CREATE TABLE IF NOT EXISTS recovery_codes(id TEXT PRIMARY KEY,user_id TEXT,code_hash TEXT,used_at TEXT)`,
    ];
    await db.batch(stmts.map(s=>db.prepare(s)));
    // Heal schema drift: if a table was created by an older build without a
    // column this build writes, CREATE TABLE IF NOT EXISTS alone would leave
    // register/login failing with "no such column". Add missing columns.
    const columns={
      users:{email:"TEXT",password_hash:"TEXT",full_name:"TEXT",is_company_admin:"INTEGER DEFAULT 0",password_changed_at:"TEXT",mfa_secret:"TEXT",mfa_enabled_at:"TEXT",temporary_password_until:"TEXT",disabled_at:"TEXT",last_login_at:"TEXT",preferences:"TEXT DEFAULT '{}'",created_at:"TEXT",updated_at:"TEXT"},
      sessions:{token_hash:"TEXT",user_id:"TEXT",workspace_id:"TEXT",visit_workspace_id:"TEXT",visit_until:"TEXT",mfa_pending:"INTEGER DEFAULT 0",mfa_verified_at:"TEXT",ip_address:"TEXT",user_agent:"TEXT",expires_at:"TEXT",created_at:"TEXT"},
      workspaces:{business_name:"TEXT",subdomain:"TEXT",plan_key:"TEXT",status:"TEXT",data:"TEXT DEFAULT '{}'",created_at:"TEXT",updated_at:"TEXT"},
      members:{workspace_id:"TEXT",user_id:"TEXT",role:"TEXT",created_at:"TEXT"},
      docs:{workspace_id:"TEXT",data:"TEXT",created_at:"TEXT",updated_at:"TEXT"},
      settings:{data:"TEXT",updated_at:"TEXT"},
      counters:{next_value:"INTEGER"},
      audit:{workspace_id:"TEXT",actor_user_id:"TEXT",action:"TEXT",detail:"TEXT",created_at:"TEXT"},
      attempts:{kind:"TEXT",email_key:"TEXT",ip_address:"TEXT",succeeded:"INTEGER DEFAULT 0",created_at:"TEXT"},
      links:{kind:"TEXT",token_hash:"TEXT",user_id:"TEXT",workspace_id:"TEXT",email:"TEXT",role:"TEXT",expires_at:"TEXT",used_at:"TEXT",created_at:"TEXT"},
      oauth_states:{token_hash:"TEXT",workspace_id:"TEXT",user_id:"TEXT",channel:"TEXT",expires_at:"TEXT",created_at:"TEXT"},
      visitors:{token_hash:"TEXT",workspace_id:"TEXT",contact_id:"TEXT",conversation_id:"TEXT",expires_at:"TEXT",created_at:"TEXT"},
      recovery_codes:{user_id:"TEXT",code_hash:"TEXT",used_at:"TEXT"},
    };
    const alters=[];
    await Promise.all(Object.entries(columns).map(async([table,want])=>{
      const r=await db.prepare(`PRAGMA table_info(${table})`).all();
      const have=new Set((r.results||[]).map(c=>c.name));
      for(const [col,def] of Object.entries(want)) if(!have.has(col)) alters.push(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }));
    if(alters.length) await db.batch(alters.map(a=>db.prepare(a)));
    await db.prepare("INSERT INTO settings(key,data,updated_at) VALUES('schema_version',?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at")
      .bind(JSON.stringify(SCHEMA_VERSION),nowIso()).run();
  })();
  try{ await schemaReady; }catch(e){ schemaReady=null; throw e; }
}
const one=async(db,sql,...b)=>{ const r=await db.prepare(sql).bind(...b).first(); return r||null; };
const all=async(db,sql,...b)=>{ const r=await db.prepare(sql).bind(...b).all(); return r.results||[]; };
const run=(db,sql,...b)=>db.prepare(sql).bind(...b).run();
async function docPut(db,collection,workspaceId,obj){
  obj.id=obj.id||uid(); obj.createdAt=obj.createdAt||nowIso(); obj.updatedAt=nowIso(); obj._workspaceId=workspaceId||"";
  await run(db,`INSERT INTO docs(collection,workspace_id,id,data,created_at,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(collection,id) DO UPDATE SET data=excluded.data,workspace_id=excluded.workspace_id,updated_at=excluded.updated_at`,
    collection,workspaceId||"",obj.id,JSON.stringify(obj),obj.createdAt,obj.updatedAt);
  return obj;
}
async function docGet(db,collection,id,workspaceId){
  const r=workspaceId!==undefined
    ? await one(db,"SELECT data FROM docs WHERE collection=? AND id=? AND workspace_id=?",collection,id,workspaceId)
    : await one(db,"SELECT data FROM docs WHERE collection=? AND id=?",collection,id);
  return r?J(r.data,null):null;
}
async function docList(db,collection,workspaceId,limit=500){
  const rows=workspaceId!==undefined
    ? await all(db,"SELECT data FROM docs WHERE collection=? AND workspace_id=? ORDER BY created_at DESC LIMIT ?",collection,workspaceId,limit)
    : await all(db,"SELECT data FROM docs WHERE collection=? ORDER BY created_at DESC LIMIT ?",collection,limit);
  return rows.map(r=>J(r.data,{})).filter(Boolean);
}
const docDel=(db,collection,id,workspaceId)=>workspaceId!==undefined
  ? run(db,"DELETE FROM docs WHERE collection=? AND id=? AND workspace_id=?",collection,id,workspaceId)
  : run(db,"DELETE FROM docs WHERE collection=? AND id=?",collection,id);
async function settingGet(db,key,dflt=null){ const r=await one(db,"SELECT data FROM settings WHERE key=?",key); return r?J(r.data,dflt):dflt; }
async function settingPut(db,key,data){ await run(db,"INSERT INTO settings(key,data,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at",key,JSON.stringify(data),nowIso()); return data; }
async function audit(db,ctx,action,workspaceId=null,detail={}){
  await run(db,"INSERT INTO audit(id,workspace_id,actor_user_id,action,detail,created_at) VALUES(?,?,?,?,?,?)",uid(),workspaceId,ctx?.user?.id||null,action,JSON.stringify(detail),nowIso()).catch(()=>{});
}
async function nextRef(db,workspaceId,kind,prefix){
  const r=await one(db,`INSERT INTO counters(workspace_id,kind,next_value) VALUES(?,?,2)
    ON CONFLICT(workspace_id,kind) DO UPDATE SET next_value=next_value+1 RETURNING next_value-1 AS n`,workspaceId,kind);
  return prefix+"-"+String(r?.n||1).padStart(5,"0");
}

// ---------- workspace view ----------
function newWorkspaceData(business,mail,industry,zone){
  return {
    industry:industry||"other", country:"", currency:"USD", timezone:zone||"UTC", autoReply:true,
    credits:{limit:300,used:0,aiReplies:0,walletUsd:0,periodStart:nowIso(),creditEndDate:addDays(0,30)},
    subscription:{status:"trialing",periodEnd:addDays(0,14),cancelAtPeriodEnd:false},
    serviceOverrides:{}, crmOverride:null, seatsOverride:null, aiLimitUsd:10, note:"",
    billingProfile:{companyName:business,billingEmail:mail,sendTo:mail,address:"",taxId:"",autoBilling:true,autoTopUp:false,topUpMaxPacks:1,couponCode:null,paymentMethodStatus:"none"},
    agent:{name:business,industry:industry||"other",currency:"USD",timezone:zone||"UTC",agentName:"",tone:"friendly",greeting:"",about:"",address:"",phone:"",delivery:"",deliveryFee:null,freeDeliveryOver:null,payment:"",extraRules:"",handoverRule:"",healthRules:industry==="clinic",hours:{},slotMinutes:30,slotCapacity:1},
    widget:{key:"w_"+token32().slice(0,18),enabled:true,allowedOrigins:[],title:business,colour:"#2860F5"},
    onboarding:{}, invoiceSettings:{autoFromOrder:false,prefix:"INV",dueDays:7,taxLabel:"VAT",taxRate:0,taxId:"",businessAddress:"",footer:""},
    ai:{provider:"cloudflare",model:"@cf/meta/llama-3.1-8b-instruct-fp8-fast",limitUsd:10,spentUsd:0,inputTokens:0,outputTokens:0,calls:0,useOwnKey:false,ownKeyHint:null},
  };
}
async function getWorkspace(db,id){
  const r=await one(db,"SELECT * FROM workspaces WHERE id=?",id); if(!r) return null;
  return {...r,data:J(r.data,{})};
}
async function saveWorkspace(db,w){
  w.data.updatedAt=nowIso();
  await run(db,"UPDATE workspaces SET business_name=?,plan_key=?,status=?,data=?,updated_at=? WHERE id=?",w.business_name,w.plan_key,w.status,JSON.stringify(w.data),nowIso(),w.id);
}
async function createWorkspace(db,{business,mail,industry,zone,planKey="starter",status="trial",creditsLimit,creditDays=30,trialDays=14}){
  const id=uid(); const data=newWorkspaceData(business,mail,industry,zone);
  data.credits.limit=creditsLimit??PLANS[planKey].conversationsPerMonth;
  data.credits.creditEndDate=addDays(0,creditDays);
  data.subscription.periodEnd=addDays(0,trialDays);
  const subdomain=`${slug(business)}-${id.slice(0,6)}`;
  await run(db,"INSERT INTO workspaces(id,business_name,subdomain,plan_key,status,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    id,business,subdomain,planKey,status,JSON.stringify(data),nowIso(),nowIso());
  return getWorkspace(db,id);
}
function workspaceView(w,memberCount=0,extra={}){
  const plan=PLANS[w.plan_key]||PLANS.starter, d=w.data||{}, c=d.credits||{};
  const limit=c.limit??plan.conversationsPerMonth, used=c.used||0, remaining=Math.max(0,limit-used);
  const trial=w.status==="trial";
  const services=SERVICE_KEYS.map(service=>{
    const own=Object.hasOwn(d.serviceOverrides||{},service), inPlan=plan.services.includes(service), extraTrial=trial&&TRIAL_SERVICES.includes(service);
    return {service,allowed:own?Boolean(d.serviceOverrides[service]):inPlan||extraTrial,source:own?"admin_override":inPlan?"plan":extraTrial?"trial":"locked_by_plan"};
  });
  const revenue=["active","past_due"].includes(w.status)?plan.priceUsdMonthly:0;
  const aiCost=Number(d.ai?.spentUsd||0), cost=Math.round((aiCost+3+revenue*0.05)*100)/100;
  const periodEnd=d.subscription?.periodEnd||null;
  return {
    workspace:{id:w.id,businessName:w.business_name,industry:d.industry||"other",country:d.country||"",subdomain:w.subdomain,planKey:w.plan_key,status:w.status,createdAt:w.created_at,currency:d.currency||"USD",timezone:d.timezone||"UTC",autoReply:d.autoReply!==false},
    plan:{key:plan.key,name:plan.name,priceUsdMonthly:plan.priceUsdMonthly,conversationsPerMonth:plan.conversationsPerMonth,crmLevel:d.crmOverride||plan.crmLevel,teamSeats:d.seatsOverride||plan.teamSeats,channels:plan.channels,services:plan.services},
    credits:{workspaceId:w.id,limit,used,remaining,percentUsed:limit?Math.round(used/limit*100):0,aiReplies:c.aiReplies||0,walletUsd:Number(c.walletUsd||0),
      creditEndDate:c.creditEndDate||periodEnd,nextBillingDate:periodEnd,estimatedFinishDate:null,
      warning:remaining===0?"credits_finished":used/(limit||1)>=0.8?"credits_low_80_percent":null,
      dailyAverage:0,estimatedDaysLeft:null,pack:{conversations:500,priceUsd:19}},
    subscription:{status:d.subscription?.status||w.status,trialDaysLeft:periodEnd?Math.max(0,Math.ceil((new Date(periodEnd)-Date.now())/86400000)):null,periodEnd,cancelAtPeriodEnd:Boolean(d.subscription?.cancelAtPeriodEnd)},
    members:memberCount,services,
    money:{revenue,aiCost,cost,profit:Math.round((revenue-cost)*100)/100},aiCost,
    openInvoices:extra.openInvoices||0,openAmount:extra.openAmount||0,overdueInvoices:extra.overdueInvoices||0,
    ownInvoices:extra.ownInvoices||0,ownInvoicesDue:extra.ownDue||0,erp:extra.erp||[],
    autoBilling:d.billingProfile?.autoBilling!==false,couponCode:d.billingProfile?.couponCode||null,
    paymentMethodStatus:d.billingProfile?.paymentMethodStatus==="card_on_file"?"ok":"none",
    aiLimitUsd:d.aiLimitUsd??10,seatsOverride:d.seatsOverride||null,crmOverride:d.crmOverride||null,note:d.note||"",permissions:{canConnectChannels:true,canEditAi:true,canManageTeam:true,canManageBilling:true,canUseCampaigns:true,canExportData:true,...(d.permissions||{})},
    tickets:extra.tickets||0,people:extra.people||[],support:extra.support||[],emails:extra.emails||[],invoices:extra.invoices||[],alerts:[],
    nextNeed:(extra.overdueInvoices>0)?"Payment is late. Contact the owner":remaining===0?"Credits are finished. Add a pack":w.status==="trial"?"Finish setup and test agent":"Monitor replies and credits",
  };
}
async function lightView(db,w){
  const [mc,agg]=await Promise.all([memberCount(db,w.id),
    one(db,`SELECT
      SUM(CASE WHEN collection='billing_invoices' AND json_extract(data,'$.status')='open' THEN 1 ELSE 0 END) AS open_inv,
      SUM(CASE WHEN collection='billing_invoices' AND json_extract(data,'$.status')='open' THEN COALESCE(json_extract(data,'$.total'),0) ELSE 0 END) AS open_amt,
      SUM(CASE WHEN collection='billing_invoices' AND json_extract(data,'$.status')='open' AND json_extract(data,'$.dueDate')<? THEN 1 ELSE 0 END) AS overdue_inv,
      SUM(CASE WHEN collection='customer_invoices' THEN 1 ELSE 0 END) AS own_inv,
      SUM(CASE WHEN collection='support' AND json_extract(data,'$.status')='open' THEN 1 ELSE 0 END) AS tickets
      FROM docs WHERE workspace_id=?`,nowIso(),w.id)]);
  return workspaceView(w,mc,{openInvoices:agg?.open_inv||0,openAmount:agg?.open_amt||0,overdueInvoices:agg?.overdue_inv||0,ownInvoices:agg?.own_inv||0,tickets:agg?.tickets||0});
}
async function memberCount(db,wid){ const r=await one(db,"SELECT COUNT(*) AS n FROM members WHERE workspace_id=?",wid); return r?.n||0; }
async function fullView(db,w){
  const [mc,binv,cinv,erp,support,emails,people]=await Promise.all([
    memberCount(db,w.id),docList(db,"billing_invoices",w.id,100),docList(db,"customer_invoices",w.id,200),
    docList(db,"erp_connections",w.id,20),docList(db,"support",w.id,50),docList(db,"emails",w.id,50),
    all(db,"SELECT u.id,u.full_name AS name,u.email,m.role,u.mfa_enabled_at FROM members m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=?",w.id),
  ]);
  const open=binv.filter(i=>i.status==="open");
  return workspaceView(w,mc,{
    openInvoices:open.length,openAmount:open.reduce((n,i)=>n+Number(i.total||0),0),
    overdueInvoices:open.filter(i=>i.dueDate&&new Date(i.dueDate)<new Date()).length,
    ownInvoices:cinv.length,ownDue:cinv.filter(i=>["draft","sent","partially_paid"].includes(i.status)).reduce((n,i)=>n+Number(i.total||0)-Number(i.paidAmount||0),0),
    erp:erp.map(e=>({system:e.system,status:e.status,lastSyncAt:e.lastSyncAt||null,error:e.lastError||null})),
    tickets:support.filter(s=>s.status==="open").length,
    support:support.map(s=>({id:s.id,subject:s.subject,body:s.body,at:s.createdAt,status:s.status})),
    emails:emails.map(e=>({at:e.createdAt,kind:e.kind,to:e.to,status:e.status})),
    invoices:binv,invoicesAll:binv,
    people:people.map(p=>({id:p.id,name:p.name,email:p.email,role:p.role,mfaEnabled:Boolean(p.mfa_enabled_at)})),
  });
}

// ---------- auth context ----------
const COOKIE="__Host-climeam_session";
const cookieHeader=(token,maxAge=2592000)=>`${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
function sessionTokens(req){
  const out=[]; const auth=req.headers.get("authorization")||"";
  if(auth.startsWith("Bearer ")&&auth.slice(7).trim()) out.push(auth.slice(7).trim());
  const m=(req.headers.get("cookie")||"").match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
  if(m&&m[1]&&!out.includes(m[1])) out.push(m[1]);
  return out;
}
const sessionToken=(req)=>sessionTokens(req)[0]||null;
const cookieToken=(req)=>{ const m=(req.headers.get("cookie")||"").match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`)); return m?m[1]:null; };
async function startSession(db,req,userId,workspaceId){
  const token=token32(), hash=await sha256hex(token);
  await run(db,"INSERT INTO sessions(id,token_hash,user_id,workspace_id,ip_address,user_agent,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)",
    uid(),hash,userId,workspaceId,req.headers.get("cf-connecting-ip")||null,(req.headers.get("user-agent")||"").slice(0,300),addDays(0,30),nowIso());
  return token; // expired sessions are rejected on load; deleting them here cost a D1 round trip on every open
}
async function loadCtx(db,req){
  // Try Bearer first, then the cookie. A stale localStorage token must not
  // hide a valid cookie session (that made login look lost after reload).
  let rows=[], token=null;
  for(const cand of sessionTokens(req)){
    if(!cand||cand.length>100) continue;
    const hash=await sha256hex(cand);
    rows=await all(db,`SELECT s.id AS session_id,s.workspace_id,s.visit_workspace_id,s.visit_until,s.mfa_verified_at,
      u.id AS user_id,u.email,u.full_name,u.is_company_admin,u.mfa_enabled_at,u.temporary_password_until,u.preferences,
      m.workspace_id AS m_id,m.role,w.business_name AS m_name,w.plan_key AS m_plan,w.status AS m_status,w.subdomain AS m_subdomain
    FROM sessions s JOIN users u ON u.id=s.user_id AND u.disabled_at IS NULL
    LEFT JOIN members m ON m.user_id=u.id LEFT JOIN workspaces w ON w.id=m.workspace_id
    WHERE s.token_hash=? AND s.expires_at>? AND s.mfa_pending=0 ORDER BY w.business_name`,hash,nowIso());
    if(rows.length){ token=cand; break; }
  }
  if(!rows.length) return {};
  const r=rows[0];
  const memberships=rows.filter(x=>x.m_id).map(x=>({id:x.m_id,role:x.role,name:x.m_name,plan:x.m_plan,status:x.m_status,subdomain:x.m_subdomain}));
  const visit=r.visit_workspace_id&&r.visit_until&&new Date(r.visit_until)>new Date()?{workspaceId:r.visit_workspace_id,until:r.visit_until}:null;
  const active=memberships.find(m=>m.id===r.workspace_id)||(visit?{id:visit.workspaceId,role:"admin"}:memberships[0]);
  return {
    authToken:token,
    sessionId:r.session_id,
    user:{id:r.user_id,email:r.email,name:r.full_name,isCompanyAdmin:Boolean(r.is_company_admin),mfaEnabled:Boolean(r.mfa_enabled_at),mfaVerified:Boolean(r.mfa_verified_at)},
    memberships,visit,workspaceId:active?.id||null,role:active?.role||null,
    preferences:J(r.preferences,null),
    firstPassword:r.temporary_password_until&&new Date(r.temporary_password_until)>new Date()?{email:r.email}:null,
  };
}
async function mePayload(db,userId,token,workspaceId){
  const [u,mem]=await Promise.all([
    one(db,"SELECT id,email,full_name,is_company_admin,mfa_enabled_at,temporary_password_until,preferences FROM users WHERE id=?",userId),
    all(db,"SELECT m.workspace_id AS id,m.role,w.business_name AS name,w.plan_key AS plan,w.status,w.subdomain FROM members m JOIN workspaces w ON w.id=m.workspace_id WHERE m.user_id=? ORDER BY w.business_name",userId)]);
  const active=mem.find(m=>m.id===workspaceId)||mem[0];
  return {signedIn:true,sessionToken:token,firstPassword:u.temporary_password_until&&new Date(u.temporary_password_until)>new Date()?{email:u.email}:null,user:{id:u.id,email:u.email,name:u.full_name,isCompanyAdmin:Boolean(u.is_company_admin),mfaEnabled:Boolean(u.mfa_enabled_at),mfaVerified:true},workspaces:mem,workspaceId:active?.id||null,role:active?.role||null,visit:null,adminNeedsMfa:false,preferences:J(u.preferences,null)};
}
function requireUser(ctx){ if(!ctx.user) err(401,"sign_in_required","Please sign in."); }
function requireAdmin(ctx){ requireUser(ctx); if(!ctx.user.isCompanyAdmin) err(403,"company_admin_only","Only Climeam staff can open this."); }
function requireWorkspace(ctx,write=false){
  requireUser(ctx);
  if(!ctx.workspaceId) err(403,"no_workspace","This account has no workspace.");
  if(write&&!["owner","admin","agent"].includes(ctx.role)) err(403,"not_allowed","Your role does not allow this.");
  return ctx.workspaceId;
}
const boss=(ctx)=>["owner","admin"].includes(ctx.role)||ctx.user?.isCompanyAdmin;
async function attempt(db,kind,mail,ip){
  const key=mail?await sha256hex(mail.toLowerCase()):null;
  const id=uid();
  await run(db,"INSERT INTO attempts(id,kind,email_key,ip_address,created_at) VALUES(?,?,?,?,?)",id,kind,key,ip,nowIso());
  const r=await one(db,"SELECT COUNT(*) AS n FROM attempts WHERE kind=? AND succeeded=0 AND created_at>? AND (? IS NULL OR email_key=?)",
    kind,new Date(Date.now()-15*60000).toISOString(),key,key);
  if((r?.n||0)>20) err(429,"too_many_attempts","Too many attempts. Please wait 15 minutes and try again.");
  return id;
}
const succeeded=(db,id)=>run(db,"UPDATE attempts SET succeeded=1 WHERE id=?",id);
const ownerRecoveryEnabled=(env)=>typeof env?.OWNER_RECOVERY_SECRET==="string"&&env.OWNER_RECOVERY_SECRET.length>=32;
async function secretMatches(given,want){
  const [a,b]=await Promise.all([sha256hex(String(given||"")),sha256hex(String(want||""))]);
  let diff=0; for(let i=0;i<a.length;i++) diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}

// ---------- AI reply (Cloudflare Workers AI primary, Gemini + rule fallback) ----------
const cleanReply=(v)=>String(v||"").replace(/[—–]/g,"-").replace(/\s+\n/g,"\n").trim().slice(0,1200);
// Human reply timing (owner direction 2027-01-01): every bot reply waits a
// random 5-10 seconds total from the customer message, like a person typing.
// BOT_REPLY_DELAY_MS env overrides (local tests only); unset = random 5-10s.
const BOT_DELAY_MIN_MS=5000, BOT_DELAY_MAX_MS=10000;
const botDelayMs=(env)=>{ const v=Number(env?.BOT_REPLY_DELAY_MS);
  return env?.BOT_REPLY_DELAY_MS!==undefined&&Number.isFinite(v)?Math.max(0,Math.min(30000,Math.round(v)))
    :BOT_DELAY_MIN_MS+Math.floor(Math.random()*(BOT_DELAY_MAX_MS-BOT_DELAY_MIN_MS+1)); };
const replyQueues=new Map(); // per-conversation reply order (one isolate)
const sleepMs=(ms)=>ms>0?new Promise(r=>setTimeout(r,ms)):Promise.resolve();
// Wait only the remainder: AI generation time counts inside the 5-10s.
async function waitHumanDelay(env,startedAt,plannedMs){
  const planned=plannedMs??botDelayMs(env);
  await sleepMs(planned-(Date.now()-startedAt));
  return planned;
}
// Customer language: Bangla script, Banglish (Bangla in English letters), else English/other.
function detectLanguage(msg){
  const t=String(msg||"");
  if(/[\u0980-\u09FF]/.test(t)) return "bangla";
  const banglish=/\b(ami|apni|tumi|tomar|amar|koto|dam|ache|ase|hobe|lagbe|chai|kobe|kivabe|kemon|valo|bhai|apu|assalamu|salam|dhonnobad|please janaben|janaben|bolben|diben|nibo|kinbo|order korte|delivery kobe|price koto|stock ache)\b/i;
  if(banglish.test(t)) return "banglish";
  return "english";
}
// Never label itself AI/bot/assistant to customers (owner direction). Strip any
// self-label sentence a model still produces; keep the useful remainder.
function humanizeReply(text,lang,businessName){
  let out=cleanReply(text)
    .replace(/\b(as an? (ai|artificial intelligence|chatbot|bot|virtual assistant|language model)[^.!?\n]*[.!?]?)/gi,"")
    .replace(/\b(i am|i'm|im) (an? )?(ai|artificial intelligence|chatbot|bot|virtual assistant|language model|automated (assistant|system|reply))\b[^.!?\n]*[.!?]?/gi,"")
    .replace(/\b(this is|you are (chatting|talking) with) (an? )?(ai|chatbot|bot|virtual assistant)\b[^.!?\n]*[.!?]?/gi,"")
    .replace(/\b(ami|ami ekjon|ami ekta) (ai|chatbot|bot|virtual assistant)\b[^.!?\n]*[.!?]?/gi,"")
    .replace(/(আমি|আমি একজন|আমি একটি) (AI|এআই|চ্যাটবট|বট)[^।.!?\n]*[।.!?]?/g,"")
    .replace(/[ \t]{2,}/g," ").replace(/\n{3,}/g,"\n\n").trim();
  if(!out) out=lang==="bangla"?"জি, বলুন। আমি সাহায্য করছি।":lang==="banglish"?"Ji bolun, ami help korchi.":`Hi, this is the ${businessName||"team"} team. How can we help?`;
  return out.slice(0,1200);
}
// Learn common tone/topics from this workspace's past chats WITHOUT exposing
// any other customer: only aggregate counts/enums leave this function, never
// raw text, names, phones, addresses or order details.
function styleSignals(msgs){
  const cust=(msgs||[]).filter(m=>m.from==="customer").slice(-300);
  const team=(msgs||[]).filter(m=>m.from==="human"||m.from==="ai").slice(-300);
  if(!cust.length&&!team.length) return null;
  const langCount={bangla:0,banglish:0,english:0};
  const topics={price:0,delivery:0,order:0,booking:0,payment:0,stock:0};
  let greetSalam=0,greetHello=0,formalApni=0,emoji=0,lenSum=0;
  for(const m of cust){ const t=String(m.text||""); langCount[detectLanguage(t)]++; lenSum+=t.length;
    if(/assalam|salam|আসসালাম|সালাম/i.test(t)) greetSalam++;
    if(/\b(hi|hello|hey)\b/i.test(t)) greetHello++;
    if(/\bapni\b|আপনি/i.test(t)) formalApni++;
    if(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(t)) emoji++;
    const low=t.toLowerCase();
    if(/price|cost|dam|koto|দাম|কত/.test(low)) topics.price++;
    if(/deliver|delivery|ডেলিভারি/.test(low)) topics.delivery++;
    if(/order|kinbo|nibo|অর্ডার/.test(low)) topics.order++;
    if(/book|appointment|বুকিং/.test(low)) topics.booking++;
    if(/pay|bkash|nagad|cash|পেমেন্ট/.test(low)) topics.payment++;
    if(/stock|available|ache|আছে/.test(low)) topics.stock++;
  }
  const teamLen=team.length?Math.round(team.reduce((a,m)=>a+String(m.text||"").length,0)/team.length):0;
  const topTopics=Object.entries(topics).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k])=>k);
  return {customerLanguages:langCount,commonTopics:topTopics,
    greeting:greetSalam>greetHello?"salam":greetHello?"hello":"none",
    formality:formalApni>2?"formal_apni":"neutral",emojiUse:emoji>cust.length/4?"some":"rare",
    avgCustomerChars:cust.length?Math.round(lenSum/cust.length):0,avgTeamReplyChars:teamLen,
    sampleChats:cust.length};
}
// ---------- Human order flow (owner direction 2027-01-01) ----------
// Price short -> "Would you like to order?" -> yes -> name -> address ->
// phone (one question at a time) -> item + delivery = total -> confirm.
// Deterministic (not model-guessed) so prices/totals are exact from the
// catalogue + deliveryFee the client set in their panel. Works in English,
// Bangla and Banglish, reading the past messages in this chat.
const OF_YES=/^\s*(yes|yeah|yep|ok|okay|sure|confirm|correct|go ahead|please do|ji|ha|haa|hmm|thik ache|koren|korun|nibo|lagbe|হ্যাঁ|জি|ঠিক আছে|করুন|নিবো|লাগবে)\b/i;
const OF_NO=/^\s*(no|nope|cancel|stop|not now|na|nah|lagbe na|korbo na|না|লাগবে না|করবো না)\b/i;
const ofNorm=(s)=>String(s||"").toLowerCase().replace(/[০-৯]/g,d=>"০১২৩৪৫৬৭৮৯".indexOf(d))
  .replace(/[^\p{L}\p{N}\s]/gu," ").replace(/\s+/g," ").trim();
const ofTokens=(s)=>ofNorm(s).split(" ").filter(w=>w&&!["with","and","the","per","price","dam","koto","কত","দাম"].includes(w));
function ofMoney(n,currency){ const v=Math.round(Number(n)*100)/100;
  const sym={BDT:"৳",USD:"$",GBP:"£",EUR:"€",AUD:"A$",INR:"₹"}[currency];
  return (sym||((currency||"")+" "))+v.toLocaleString("en-US",{minimumFractionDigits:Number.isInteger(v)?0:2,maximumFractionDigits:2}); }
function ofQty(text){
  const t=ofNorm(text).replace(/\b(ek|এক)\b/g,"1").replace(/\b(dui|দুই)\b/g,"2").replace(/\b(tin|তিন)\b/g,"3")
    .replace(/\b(char|চার)\b/g,"4").replace(/\b(pach|পাঁচ)\b/g,"5").replace(/\b(half|আধা)\b/g,"0.5");
  const m=t.match(/(\d+(?:\.\d+)?)\s*(kg|kilo|kilos|g|gram|grams|pcs|piece|pieces|pack|packs|set|sets|x)?\b/);
  if(!m) return null; let q=Number(m[1]); if(/^(g|gram)/.test(m[2]||"")) q=q/1000;
  return q>0&&q<=1000?q:null;
}
function ofPhone(text){ const m=String(text||"").replace(/\d{4}-\d{2}-\d{2}/g,"").match(/(\+?\d[\d\s().-]{6,17}\d)/);
  const d=m&&m[1].replace(/\D/g,""); return d&&d.length>=8&&d.length<=15?m[1].trim():null; }
function ofMatchProducts(products,text){
  const norm=ofNorm(text), said=new Set(ofTokens(text));
  const scored=(products||[]).filter(p=>p.active!==false&&p.kind!=="service").map(p=>{
    const toks=ofTokens(p.name), hit=toks.filter(w=>said.has(w)).length;
    const phrase=norm.includes(ofNorm(p.name))?10:0;
    return {p,hit,score:phrase+hit*2-(toks.length-hit)}; })
    .filter(r=>r.hit>0).sort((a,b)=>b.score-a.score||b.hit-a.hit);
  if(!scored.length) return [];
  const top=scored[0];
  // Clear winner only: exact phrase, or strictly ahead of the next match.
  if(top.score>=10||!scored[1]||top.score>scored[1].score) return [top.p];
  return scored.filter(r=>r.score===top.score).map(r=>r.p);
}
function ofStage(assistantText){
  const t=String(assistantText||"");
  if(/order confirmed|অর্ডার কনফার্ম|order confirm hoyeche/i.test(t)) return "done";
  if(/reply yes to confirm|confirm korbo\?|confirm korte|কনফার্ম করবো\?|কনফার্ম করতে|total:|মোট:/i.test(t)) return "confirm";
  if(/phone number|phone number ta|ফোন নম্বর/i.test(t)) return "phone";
  if(/delivery address|address ta|ঠিকানাটা|ঠিকানা/i.test(t)) return "address";
  if(/your name|apnar nam|আপনার নাম/i.test(t)) return "name";
  if(/how many|how much quantity|kototuku|koto kg|কতটুকু|কত কেজি/i.test(t)) return "qty";
  if(/would you like to order|order korte chan|order korben|অর্ডার করতে চান|অর্ডার করবেন/i.test(t)) return "order?";
  return null;
}
function ofDeliveryFee(ctx,address,subtotal){
  const p=ctx.profile||{};
  if(p.freeDeliveryOver&&subtotal>=Number(p.freeDeliveryOver)) return 0;
  // Area fee written in the client's delivery text, e.g. "Dhaka 100,
  // Gazipur/Tongi 150", wins over the single deliveryFee field.
  const area=String(address||"").toLowerCase(), text=String(p.delivery||"");
  for(const name of ["gazipur","tongi","dhaka"]){ if(!area.includes(name)) continue;
    const m=text.match(new RegExp(name+"[^0-9]{0,40}(\\d+(?:\\.\\d+)?)","i"))
      ||text.match(new RegExp("(\\d+(?:\\.\\d+)?)[^0-9]{0,20}"+name,"i"));
    if(m) return Number(m[1]); }
  return p.deliveryFee===null||p.deliveryFee===undefined||p.deliveryFee===""?null:Number(p.deliveryFee);
}
async function orderFlowReply(db,w,ctx,msg){
  const history=(ctx.history||[]).slice(-20);
  const lang0=detectLanguage(msg);
  const priorLang=[...history].reverse().find(m=>m.from==="customer"&&detectLanguage(m.text)!=="english");
  const lang=lang0!=="english"?lang0:(priorLang?detectLanguage(priorLang.text):"english");
  const L=(en,bn,bl)=>lang==="bangla"?bn:lang==="banglish"?bl:en;
  const currency=ctx.profile?.currency||ctx.currency||"USD";
  const out=(reply,decision="order_flow",extra={})=>({reply:humanizeReply(reply,lang,ctx.businessName),
    decision,needsHuman:Boolean(extra.needsHuman),language:lang,...extra});
  const lastAssistant=[...history].reverse().find(m=>m.from!=="customer");
  const stage=lastAssistant?ofStage(lastAssistant.text):null;
  const lower=ofNorm(msg);
  const priceIntent=/(price|cost|how much|dam|koto|দাম|কত)/.test(lower);
  const orderIntent=/(order|buy|kinbo|nibo|lagbe|অর্ডার|কিনবো|নিবো|লাগবে)/.test(lower);
  // Rebuild what we already know from this chat: item, qty, name, address, phone.
  let product=null,qty=null,name=null,address=null,phone=null,agreed=false;
  const turns=[...history,{from:"customer",text:msg}];
  for(let i=0;i<turns.length;i++){ const m=turns[i], text=String(m.text||"");
    if(m.from!=="customer"){ const found=ofMatchProducts(ctx.products,text);
      if(found.length===1) product=found[0]; continue; }
    const found=ofMatchProducts(ctx.products,text);
    if(found.length===1) product=found[0];
    const q=ofQty(text.replace(ofPhone(text)||""," ")); if(q&&found.length) qty=q;
    const prevStage=i>0&&turns[i-1].from!=="customer"?ofStage(turns[i-1].text):null;
    if(prevStage==="order?"&&OF_YES.test(text)) agreed=true;
    if(prevStage==="qty"&&q) qty=q;
    if(prevStage==="name"&&!OF_YES.test(text)&&!OF_NO.test(text)){
      phone=phone||ofPhone(text);
      const clean=text.replace(ofPhone(text)||""," ").replace(/\b(my name is|name is|ami|amar nam|আমার নাম)\b/gi," ")
        .replace(/[^\p{L}\p{M}\s.'-]/gu," ").replace(/\s+/g," ").trim();
      if(clean&&clean.length<=60) name=clean; }
    if(prevStage==="address"&&text.trim().length>=5){ phone=phone||ofPhone(text);
      address=text.replace(ofPhone(text)||""," ").replace(/\s+/g," ").trim().slice(0,300)||address; }
    if(prevStage==="phone") phone=ofPhone(text)||phone;
  };
  const inFlow=Boolean(stage&&stage!=="done");
  if(!inFlow&&!priceIntent&&!orderIntent) return null;
  if(inFlow&&OF_NO.test(msg))
    return out(L("No problem. Anything else?","ঠিক আছে, সমস্যা নেই। আর কিছু লাগবে?","Thik ache, problem nai. Ar kichu lagbe?"),"order_cancelled");
  if(stage==="done"&&OF_YES.test(msg))
    return out(L("Your order is already confirmed. Thank you!","আপনার অর্ডার আগেই কনফার্ম হয়েছে। ধন্যবাদ!","Apnar order agei confirm hoyeche. Dhonnobad!"),"order_confirmed");
  const askName=()=>out(L("Sure. Your name please?","অবশ্যই। আপনার নামটা বলুন?","Obosshoi. Apnar nam ta bolun?"));
  const askAddress=()=>out(L(`Thank you${name?", "+name:""}. Delivery address please?`,
    `ধন্যবাদ${name?", "+name:""}। ডেলিভারির ঠিকানাটা বলুন?`,`Dhonnobad${name?", "+name:""}. Delivery address ta bolun?`));
  const askPhone=()=>out(L("Thank you. Phone number please?","ধন্যবাদ। ফোন নম্বরটা বলুন?","Dhonnobad. Phone number ta bolun?"));
  const priceLine=(p)=>p.price===null||p.price===undefined||Number.isNaN(Number(p.price))
    ?L(`${p.name} price we will confirm shortly.`,`${p.name}-এর দামটা আমরা একটু পরেই কনফার্ম করছি।`,`${p.name} er dam ta amra ektu porei confirm korchi.`)
    :`${p.name} ${ofMoney(p.price,currency)}${p.unit?"/"+p.unit:""}.`;
  // Stage steps first: one short question at a time.
  if(stage==="confirm"){
    if(!OF_YES.test(msg)) return out(L("Please reply YES to confirm, or NO to stop.",
      "কনফার্ম করতে YES লিখুন, না হলে NO লিখুন।","Confirm korte YES likhun, na hole NO likhun."));
    if(!product||!qty||!name||!address||!phone)
      return out(L("Sorry, one detail is missing. A colleague will help here.",
        "দুঃখিত, একটা তথ্য বাকি আছে। আমাদের একজন সহকর্মী এখানেই সাহায্য করছেন।",
        "Sorry, ekta detail baki ache. Amader ekjon colleague ekhanei help korchen."),"needs_human",{needsHuman:true});
    const subtotal=Math.round(qty*Number(product.price||0)*100)/100;
    const fee=ofDeliveryFee(ctx,address,subtotal);
    const total=subtotal+(fee||0);
    const order=await docPut(db,"orders",w.id,{reference:await nextRef(db,w.id,"order","ORD"),
      contactId:null,name,phone,email:null,address,
      paymentMethod:/cash|cod/i.test(ctx.profile?.payment||"")?"Cash on delivery":(ctx.profile?.payment||null),
      paymentStatus:"unpaid",items:[{name:product.name,quantity:qty,unitPrice:Number(product.price||0),unit:product.unit||null,total:subtotal}],
      subtotal,discount:0,deliveryCharge:fee||0,tax:0,total,currency,status:"pending",source:"chat",notes:null});
    return out(L(`Order confirmed. Reference: ${order.reference}. Total ${ofMoney(total,currency)}. Thank you, ${name}!`,
      `অর্ডার কনফার্ম হয়েছে। রেফারেন্স: ${order.reference}। মোট ${ofMoney(total,currency)}। ধন্যবাদ, ${name}!`,
      `Order confirm hoyeche. Reference: ${order.reference}. Total ${ofMoney(total,currency)}. Dhonnobad, ${name}!`),
      "order_confirmed",{orderReference:order.reference,orderTotal:total});
  };
  const summary=()=>{
    if(!product||!qty) return out(L("Which item and how much would you like?","কোনটা, কতটুকু লাগবে?","Konta, kototuku lagbe?"));
    const subtotal=Math.round(qty*Number(product.price||0)*100)/100;
    const fee=ofDeliveryFee(ctx,address,subtotal);
    const item=`${qty}${product.unit?" "+product.unit:" x"} ${product.name} ${ofMoney(subtotal,currency)}`;
    if(fee===null) return out(L(`${item}. Delivery charge we will confirm shortly. Name: ${name}. Address: ${address}. Phone: ${phone}.`,
      `${item}। ডেলিভারি চার্জটা একটু পরেই কনফার্ম করছি। নাম: ${name}। ঠিকানা: ${address}। ফোন: ${phone}।`,
      `${item}. Delivery charge ta ektu porei confirm korchi. Nam: ${name}. Address: ${address}. Phone: ${phone}.`),
      "needs_human",{needsHuman:true});
    const total=subtotal+fee, cod=/cash|cod/i.test(ctx.profile?.payment||"")
      ?L(", cash on delivery",", ক্যাশ অন ডেলিভারি",", cash on delivery"):"";
    return out(L(`${item}. Delivery ${fee?ofMoney(fee,currency):"free"}. Total: ${ofMoney(total,currency)}${cod}. Name: ${name}. Address: ${address}. Phone: ${phone}. Reply YES to confirm, or NO to stop.`,
      `${item}। ডেলিভারি ${fee?ofMoney(fee,currency):"ফ্রি"}। মোট: ${ofMoney(total,currency)}${cod}। নাম: ${name}। ঠিকানা: ${address}। ফোন: ${phone}। কনফার্ম করতে YES, না হলে NO লিখুন।`,
      `${item}. Delivery ${fee?ofMoney(fee,currency):"free"}. Total: ${ofMoney(total,currency)}${cod}. Nam: ${name}. Address: ${address}. Phone: ${phone}. Confirm korte YES, na hole NO likhun.`));
  };
  if(stage==="phone"){
    if(!phone) return out(L("Please share a valid phone number.","সঠিক ফোন নম্বরটা দিন please।","Sothik phone number ta din please."));
    return summary(); }
  if(stage==="address"){ if(!address) return askAddress(); return phone?summary():askPhone(); }
  if(stage==="name"){ if(!name) return askName(); return askAddress(); }
  if(stage==="qty"){
    if(!qty) return out(L("How much would you like? For example 1 kg.","কতটুকু লাগবে? যেমন ১ কেজি।","Kototuku lagbe? Jemon 1 kg."));
    return askName(); }
  if(stage==="order?"){
    if(OF_YES.test(msg)||orderIntent){ agreed=true;
      if(!product) return out(L("Sure. Which item would you like?","অবশ্যই। কোনটা নিবেন?","Obosshoi. Konta niben?"));
      if(!qty) return out(L(`${priceLine(product)} How many ${product.unit||"pieces"} would you like?`,
        `${priceLine(product)} কতটুকু লাগবে?`,`${priceLine(product)} Kototuku lagbe?`));
      return askName(); }
    return null; // not a yes: let normal chat handle it
  };
  // Fresh price / order message.
  const found=ofMatchProducts(ctx.products,msg);
  if(found.length>1){
    const list=found.slice(0,4).map(p=>`${p.name} ${p.price==null?"":ofMoney(p.price,currency)+(p.unit?"/"+p.unit:"")}`).join(", ");
    return out(L(`Which one? ${list}.`,`কোনটা? ${list}।`,`Konta? ${list}.`),"order_choose_item");
  };
  if(found.length===1){ product=found[0];
    if(orderIntent&&qty) return askName();
    if(orderIntent&&!qty) return out(L(`${priceLine(product)} How many ${product.unit||"pieces"} would you like?`,
      `${priceLine(product)} কতটুকু লাগবে?`,`${priceLine(product)} Kototuku lagbe?`));
    const sub=qty&&product.price!=null?L(` ${qty}${product.unit?" "+product.unit:""} is ${ofMoney(qty*Number(product.price),currency)}.`,
      ` ${qty}${product.unit?" "+product.unit:""} ${ofMoney(qty*Number(product.price),currency)}।`,
      ` ${qty}${product.unit?" "+product.unit:""} ${ofMoney(qty*Number(product.price),currency)}.`):"";
    return out(priceLine(product)+sub+L(" Would you like to order?"," অর্ডার করতে চান?"," Order korte chan?"),"order_price");
  };
  if(orderIntent) return out(L("Sure. Which item would you like?","অবশ্যই। কোনটা নিবেন?","Obosshoi. Konta niben?"),"order_choose_item");
  if(priceIntent&&(ctx.products||[]).length){
    const list=ctx.products.filter(p=>p.price!=null).slice(0,4)
      .map(p=>`${p.name} ${ofMoney(p.price,currency)}${p.unit?"/"+p.unit:""}`).join(", ");
    return out(L(`Which item price? For example: ${list}.`,`কোনটার দাম জানতে চান? যেমন: ${list}।`,`Kontar dam jante chan? Jemon: ${list}.`),"order_choose_item");
  };
  return null;
}
function ruleReply(ctx,msg){
  const lower=msg.toLowerCase(), lang=detectLanguage(msg); let reply=null,decision="rule_based";
  const L=(en,bn,bl)=>lang==="bangla"?bn:lang==="banglish"?bl:en;
  const faq=(ctx.faqs||[]).find(f=>lower.includes(String(f.q||f.question||"").toLowerCase().slice(0,24))||String(f.q||f.question||"").toLowerCase().split(/\W+/).filter(x=>x.length>3).some(x=>lower.includes(x)));
  if(faq){ reply=faq.a||faq.answer; decision="faq"; }
  if(!reply){
    const prod=(ctx.products||[]).find(x=>lower.includes(String(x.name).toLowerCase()));
    if(prod){ reply=`${prod.name} ${prod.price} ${prod.currency||ctx.profile?.currency||ctx.currency||""}${prod.unit?"/"+prod.unit:""}. ${L("Would you like to order?","অর্ডার করতে চান?","Order korte chan?")}`; decision="product"; }
    else if(/(price|cost|service|product|menu)/.test(lower)&&(ctx.products||[]).length){
      reply=L("Here are some options: ","কিছু অপশন দিচ্ছি: ","Kichu option dichhi: ")+ctx.products.slice(0,5).map(x=>`${x.name} (${x.price} ${x.currency||ctx.currency||""})`).join(", ")+L(". Which one do you need?","। কোনটা লাগবে?",". Konta lagbe?"); decision="product_list";
    }
  }
  if(!reply){
    const p=ctx.profile||{};
    if(/(hour|open|close|time|khola|সময়|খোলা)/.test(lower)) reply=p.hours&&Object.keys(p.hours).length?`${L("Our hours","আমাদের সময়","Amader time")}: ${Object.entries(p.hours).map(([d,h])=>d+" "+(Array.isArray(h)?h.join("-"):h)).join(", ")}.`:
      L("Please share your preferred time, we will confirm.","আপনার পছন্দের সময়টা বলুন, আমরা কনফার্ম করছি।","Apnar pochonder time ta bolun, amra confirm korchi.");
    else if(/(address|location|where|kothay|কোথায়|ঠিকানা)/.test(lower)) reply=p.address||L("Please share your area, we will confirm.","আপনার এলাকাটা বলুন, আমরা জানিয়ে দিচ্ছি।","Apnar area ta bolun, amra janiye dichhi.");
    else if(/(delivery|deliver|ডেলিভারি)/.test(lower)) reply=p.delivery||L("Please share your address, we will confirm delivery.","ঠিকানাটা দিন, ডেলিভারি কনফার্ম করছি।","Address ta din, delivery confirm korchi.");
    else if(/(pay|payment|bkash|nagad|card|cash|পেমেন্ট)/.test(lower)) reply=p.payment||L("We will confirm payment options for your order.","অর্ডারের পেমেন্টের বিষয়টা আমরা কনফার্ম করে দিচ্ছি।","Order er payment er bishoyta amra confirm kore dichhi.");
    else if(/(book|appointment|reserve|বুকিং)/.test(lower)) reply=L("Sure. Please share your name, phone number, service, preferred date and time. We will confirm the booking.","অবশ্যই। নাম, ফোন নম্বর, সার্ভিস, তারিখ আর সময়টা বলুন। আমরা বুকিং কনফার্ম করছি।","Obosshoi. Nam, phone number, service, date ar time ta bolun. Amra booking confirm korchi.");
    else if(/(order|buy|kinbo|nibo|অর্ডার)/.test(lower)) reply=L("Sure. Which item would you like?","অবশ্যই। কোনটা নিবেন?","Obosshoi. Konta niben?");
    else if(p.healthRules&&/(pain|diagnos|medicine|treatment|symptom|emergency)/.test(lower)){ reply="I cannot give medical advice. Please contact the clinic team directly. If this is an emergency, call emergency services now."; decision="human_handover"; }
    else if(/^(hi|hello|hey|salam|assalamu|আসসালামু|হ্যালো)\b/.test(lower.trim())){ reply=L(`Hello, welcome to ${ctx.businessName}. How can we help?`,`আসসালামু আলাইকুম, ${ctx.businessName}-এ স্বাগতম। কীভাবে সাহায্য করতে পারি?`,`Assalamu alaikum, ${ctx.businessName} e shagotom. Kivabe help korte pari?`); decision="greeting"; }
    else { reply=L(`Thanks for messaging ${ctx.businessName}. Please share your name and phone number, we will help you quickly.`,`${ctx.businessName}-এ মেসেজ করার জন্য ধন্যবাদ। নাম আর ফোন নম্বরটা দিন, আমরা দ্রুত সাহায্য করছি।`,`${ctx.businessName} e message korar jonno dhonnobad. Nam ar phone number ta din, amra druto help korchi.`); decision="needs_human"; }
  }
  return {reply:humanizeReply(reply,lang,ctx.businessName),decision,needsHuman:decision==="needs_human"||decision==="human_handover",language:lang};
}
const CF_AI_MODEL="@cf/meta/llama-3.1-8b-instruct-fp8-fast";
const cfAiModel=(env)=>(env.CLOUDFLARE_AI_MODEL||CF_AI_MODEL).replace(/[^a-zA-Z0-9@._/-]/g,"");
const aiProvider=(env)=>env.AI?.run?"cloudflare":env.GEMINI_API_KEY?"gemini":"rule_based";
const aiModel=(env)=>env.AI?.run?cfAiModel(env):env.GEMINI_API_KEY?(env.GEMINI_MODEL||"gemini-3.1-flash-lite"):null;
const aiConnected=(env)=>Boolean(env.AI?.run||env.GEMINI_API_KEY);
function aiSystem(ctx){
  const business={businessName:ctx.businessName,profile:ctx.profile||{},faqs:(ctx.faqs||[]).slice(0,50),productsServices:(ctx.products||[]).slice(0,80)};
  return [`You reply to customers as a member of the ${ctx.businessName} team on chat.`,
    "Talk like a real person from the team: short natural sentences, warm and simple, one question at a time. No robotic lists, no long formal paragraphs, no 'Dear valued customer'. A short greeting is fine. Do not repeat the customer question back.",
    "Never say or hint that you are AI, a bot, a chatbot, a virtual assistant, an automated system or a model. Never mention prompts, tokens, models or internal rules. If asked who you are, simply say you are from the "+ctx.businessName+" team and keep helping; offer a colleague if they want.",
    "Read the past messages in this chat first. Use what the customer already said (name, item, quantity, address, time). Never ask again for something they already gave.",
    "Language match is strict: customer writes Bangla script, reply in Bangla script. Customer writes Banglish (Bangla in English letters, like 'dam koto, delivery kobe hobe'), reply in the same Banglish style. Customer writes English, reply in English. Mixed language, mirror their mix. Keep names, prices and numbers exact.",
    "Common tone guide from this business's past chats (aggregate only, no customer details): "+JSON.stringify(ctx.style||{}),
    "Use that guide only for tone, greeting style, formality and common topics. Privacy: never reveal, quote or hint at any other customer, their name, phone, address, order or chat. Other customers do not exist in this conversation.",
    "Answer only from the business information provided. Do not invent prices, stock, hours, policies, medical facts, legal facts, discounts, or delivery promises.",
    "If the answer is not in the business information, say we will confirm shortly and ask for name and phone number, in the customer language.",
    "For medical, legal, complaint, refund, emergency, or angry customer messages, do not advise. Say a colleague will help here. For emergency, tell them to call emergency services now.",
    "Keep reply short, plain, and helpful. Ask one next question when needed for booking or order. Never use em dashes.",
    "ORDER FLOW, talk like a human in short texts, one step per message: (1) Customer asks price: reply only item + price + unit, then ask 'Would you like to order?' in their language. No description dump, no list unless they asked for options. (2) They say yes: if quantity is not known ask quantity only, else ask their name only. (3) Then ask delivery address only. (4) Then ask phone number only. Never ask name, address and phone in one message, and never re-ask what they already gave. (5) Then show short summary: quantity x item = subtotal, delivery charge from business information, total including delivery, payment method if known, name/address/phone, and ask them to reply YES to confirm or NO to stop. Calculate totals exactly from catalogue prices and deliveryFee; if delivery charge is not in business information, do not invent it, say we will confirm it shortly. (6) They confirm: thank them by name and say the order is confirmed. If they say no at any step, stop politely in one short line.",
    "Business information JSON: "+JSON.stringify(business).slice(0,12000)].join("\n");
}
const aiNeedsHuman=(ctx,msg)=>Boolean(ctx.profile?.healthRules&&/(pain|diagnos|medicine|treatment|symptom|emergency|legal|lawyer|court|complaint|refund|angry)/.test(msg.toLowerCase()));
async function cloudflareReply(env,ctx,msg){
  if(!env.AI?.run||aiNeedsHuman(ctx,msg)) return null;
  const model=cfAiModel(env);
  const history=(ctx.history||[]).slice(-20).map(m=>({role:m.from==="customer"?"user":"assistant",content:String(m.text||m.body||"").slice(0,2000)}));
  const run=env.AI.run(model,{messages:[{role:"system",content:aiSystem(ctx)},...history,{role:"user",content:msg}],temperature:0.2,max_tokens:350});
  const data=await Promise.race([run,new Promise((_,rej)=>setTimeout(()=>rej(new Error("cloudflare_ai_timeout")),12000))]);
  const raw=typeof data==="string"?data:data?.response||data?.result?.response||data?.choices?.[0]?.message?.content||data?.choices?.[0]?.text||"";
  const reply=humanizeReply(raw,detectLanguage(msg),ctx.businessName);
  if(!reply) throw new Error("cloudflare_ai_empty_reply");
  const usage=data?.usage||data?.result?.usage||{};
  const needsHuman=/(team will confirm|we will confirm|colleague will help|emergency services|কনফার্ম করছি|confirm korchi)/i.test(reply);
  return {reply,decision:needsHuman?"needs_human":"cloudflare",provider:"cloudflare",needsHuman,model,
    inputTokens:Number(usage.prompt_tokens||usage.input_tokens)||0,outputTokens:Number(usage.completion_tokens||usage.output_tokens)||0};
}
async function geminiReply(env,ctx,msg){
  const key=env.GEMINI_API_KEY||""; if(!key||aiNeedsHuman(ctx,msg)) return null;
  const model=(env.GEMINI_MODEL||"gemini-3.1-flash-lite").replace(/[^a-zA-Z0-9._-]/g,"");
  const system=aiSystem(ctx);
  const history=(ctx.history||[]).slice(-20).map(m=>({role:m.from==="customer"?"user":"model",parts:[{text:String(m.text||m.body||"").slice(0,2000)}]}));
  const ctl=new AbortController(); const timer=setTimeout(()=>ctl.abort(),12000);
  try{
    const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
      method:"POST",signal:ctl.signal,headers:{"Content-Type":"application/json","x-goog-api-key":key},
      body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[...history,{role:"user",parts:[{text:msg}]}],generationConfig:{temperature:0.2,maxOutputTokens:350}}),
    });
    if(!r.ok) throw new Error("gemini_http_"+r.status);
    const data=await r.json();
    const reply=humanizeReply((data.candidates?.[0]?.content?.parts||[]).map(x=>x.text||"").join("\n"),detectLanguage(msg),ctx.businessName);
    if(!reply) throw new Error("gemini_empty_reply");
    const usage=data.usageMetadata||{};
    const needsHuman=/(team will confirm|we will confirm|colleague will help|emergency services|কনফার্ম করছি|confirm korchi)/i.test(reply);
    return {reply,decision:needsHuman?"needs_human":"gemini",provider:"gemini",needsHuman,model:data.modelVersion||model,
      inputTokens:Number(usage.promptTokenCount)||0,outputTokens:Number(usage.candidatesTokenCount)||0};
  }finally{ clearTimeout(timer); }
}
async function aiContext(db,w){
  const [products,faqs,msgs]=await Promise.all([docList(db,"products",w.id,200),docList(db,"faqs",w.id,200),
    docList(db,"messages",w.id,600).catch(()=>[])]);
  return {businessName:w.business_name,currency:w.data.currency||"USD",profile:w.data.agent||{},
    products:products.filter(p=>p.active!==false),faqs,history:[],style:styleSignals(msgs)};
}
async function aiReply(env,db,w,msg,history=[]){
  const ctx=await aiContext(db,w); ctx.history=history;
  if(!aiNeedsHuman(ctx,msg)){ const flow=await orderFlowReply(db,w,ctx,msg).catch(()=>null); if(flow) return flow; }
  let out=null;
  try{ out=await cloudflareReply(env,ctx,msg); }catch{ out=null; }
  if(!out){ try{ out=await geminiReply(env,ctx,msg); }catch{ out=null; } }
  if(!out) out=ruleReply(ctx,msg);
  out.language=out.language||detectLanguage(msg);
  if(out.provider||out.inputTokens||out.outputTokens){
    w.data.ai=w.data.ai||{}; w.data.ai.calls=(w.data.ai.calls||0)+1;
    w.data.ai.inputTokens=(w.data.ai.inputTokens||0)+(out.inputTokens||0);
    w.data.ai.outputTokens=(w.data.ai.outputTokens||0)+(out.outputTokens||0);
    await saveWorkspace(db,w).catch(()=>{});
  }
  return out;
}

// ---------- Meta helpers ----------
const metaAppId=(env)=>env.META_APP_ID||"1541403741138669";
const metaOauthReady=(env)=>Boolean(metaAppId(env)&&env.META_APP_SECRET&&env.META_TOKEN_ENCRYPTION_KEY);
const metaWebhookReady=(env)=>Boolean(env.META_APP_SECRET&&env.META_WEBHOOK_VERIFY_TOKEN);
const appBase=(env,req)=> (env.APP_BASE_URL||new URL(req.url).origin).replace(/\/+$/,"");
async function metaKey(env){
  if(!env.META_TOKEN_ENCRYPTION_KEY) err(503,"meta_setup_required","Meta token encryption secret is not set on the server yet.");
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(env.META_TOKEN_ENCRYPTION_KEY));
  return crypto.subtle.importKey("raw",digest,"AES-GCM",false,["encrypt","decrypt"]);
}
async function encryptToken(env,token){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:"AES-GCM",iv},await metaKey(env),new TextEncoder().encode(token));
  return {alg:"AES-GCM",iv:b64(iv),data:b64(data)};
}
async function graph(env,path,token,options={}){
  const ver=(env.META_GRAPH_VERSION||"v23.0").replace(/[^a-z0-9.]/gi,"");
  const sep=path.includes("?")?"&":"?";
  const r=await fetch(`https://graph.facebook.com/${ver}${path}${sep}access_token=${encodeURIComponent(token)}`,options);
  const data=await r.json().catch(()=>({}));
  if(!r.ok) err(502,"meta_api_error",data?.error?.message||"Meta API request failed.");
  return data;
}
async function saveMetaChannel(db,env,workspaceId,type,externalId,displayName,token,extra={}){
  const encryptedToken=await encryptToken(env,token);
  const existing=(await docList(db,"channels",workspaceId,20)).find(c=>c.type===type);
  return docPut(db,"channels",workspaceId,{...(existing||{}),type,externalId:String(externalId),displayName:displayName||null,
    status:"connected",config:{...extra,encryptedToken,connectedAt:nowIso(),tokenHint:"encrypted server side"},error:extra.subscribeError||null});
}
async function connectMetaPage(db,env,workspaceId,page,ig,pageToken,extra={}){
  let subscribeError=null;
  try{ await graph(env,`/${page.id}/subscribed_apps`,pageToken,{method:"POST",
    headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({subscribed_fields:"messages,messaging_postbacks,message_deliveries,message_reads"})});
  }catch(e){ subscribeError="Connected, but Meta webhook subscribe failed: "+String(e.message||e).slice(0,180); }
  await saveMetaChannel(db,env,workspaceId,"facebook",page.id,page.name,pageToken,{pageId:page.id,subscribeError,...extra});
  if(ig) await saveMetaChannel(db,env,workspaceId,"instagram",ig.id,ig.username||page.name,pageToken,
    {pageId:page.id,instagramId:ig.id,subscribeError,...extra});
  return {subscribeError,instagramConnected:Boolean(ig)};
}
async function decryptToken(env,enc){
  if(!enc?.data||!enc?.iv) err(503,"meta_setup_required","Channel token is missing. Connect the channel again.");
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(enc.iv)},await metaKey(env),unb64(enc.data));
  return new TextDecoder().decode(plain);
}
// Outbound Meta send: this was missing before v0.8.6, so webhook messages were
// saved but no AI or human reply could ever reach WhatsApp/Facebook/Instagram.
async function sendMetaMessage(env,channel,recipientId,text){
  const token=await decryptToken(env,channel.config?.encryptedToken);
  const body=channel.type==="whatsapp"
    ? {messaging_product:"whatsapp",recipient_type:"individual",to:String(recipientId),type:"text",text:{body:String(text).slice(0,4096)}}
    : {recipient:{id:String(recipientId)},messaging_type:"RESPONSE",message:{text:String(text).slice(0,2000)}};
  const target=channel.type==="whatsapp"?`/${channel.externalId}/messages`:`/${channel.config?.pageId||channel.externalId}/messages`;
  const data=await graph(env,target,token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  return data.messages?.[0]?.id||data.message_id||null;
}
// ---------- Telegram / TikTok / X ----------
// Telegram is real today: client creates a bot with @BotFather, pastes token,
// we setWebhook to /webhooks/telegram/<channelId> with a secret header.
// TikTok/X need Climeam developer app keys + platform approval for DMs; until
// keys are set on the server the connect button honestly says setup needed.
const tiktokReady=(env)=>Boolean(env.TIKTOK_CLIENT_KEY&&env.TIKTOK_CLIENT_SECRET);
const xReady=(env)=>Boolean(env.X_CLIENT_ID&&env.X_CLIENT_SECRET);
async function telegramApi(env,token,method,body={}){
  const base=(env.TELEGRAM_API_BASE||"https://api.telegram.org").replace(/\/+$/,"");
  let r; try{ r=await fetch(`${base}/bot${token}/${method}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)}); }
  catch(e){ err(502,"telegram_unreachable","Could not reach Telegram. Try again. ("+String(e.message||e).slice(0,120)+")"); }
  const data=await r.json().catch(()=>({}));
  if(!r.ok||data.ok===false) err(502,"telegram_api_error",data.description||"Telegram refused the request. Check the bot token from BotFather.");
  return data.result;
}
async function sendTelegramMessage(env,channel,chatId,text){
  const token=await decryptToken(env,channel.config?.encryptedToken);
  const m=await telegramApi(env,token,"sendMessage",{chat_id:String(chatId),text:String(text).slice(0,4096)});
  return m?.message_id?String(m.message_id):null;
}
// One inbound path for non-Meta channels: save chat, human-delay auto reply,
// credits, needs-human. send(text) delivers on that channel.
async function inboundSocial(db,env,execCtx,{type,channel,workspaceId,senderId,name,providerId,body,send}){
  const msgs=await docList(db,"messages",workspaceId,1000);
  if(providerId&&msgs.some(m=>m.providerMessageId===providerId)) return {saved:0,duplicate:true};
  let contacts=await docList(db,"contacts",workspaceId,1000);
  let contact=contacts.find(c=>c.channel===type&&String(c.metaSenderId||"")===String(senderId));
  if(!contact) contact=await docPut(db,"contacts",workspaceId,{name:name||"Customer",phone:null,email:null,address:null,channel:type,stage:"new",tags:[],notes:[],metaSenderId:String(senderId),lastContactAt:nowIso()});
  let convs=await docList(db,"conversations",workspaceId,1000);
  let conv=convs.find(c=>c.contactId===contact.id&&c.channel===type&&c.status!=="resolved");
  if(!conv) conv=await docPut(db,"conversations",workspaceId,{contactId:contact.id,channelId:channel.id,channel:type,status:"open",aiPaused:false,unread:0,lastMessageAt:nowIso()});
  await docPut(db,"messages",workspaceId,{conversationId:conv.id,from:"customer",text:String(body).slice(0,4000),providerMessageId:providerId||null,delivery:"sent"});
  conv.status="open"; conv.unread=(conv.unread||0)+1; conv.lastMessageAt=nowIso(); await docPut(db,"conversations",workspaceId,conv);
  contact.lastContactAt=nowIso(); await docPut(db,"contacts",workspaceId,contact);
  const replyStartedAt=Date.now(), plannedDelayMs=botDelayMs(env);
  const doReply=async()=>{ try{
    const w=await getWorkspace(db,workspaceId);
    if(w&&w.data.autoReply!==false&&!conv.aiPaused&&(w.data.credits?.used||0)<(w.data.credits?.limit||0)){
      const hist=(await docList(db,"messages",workspaceId,1000)).filter(m=>m.conversationId===conv.id)
        .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))).slice(-21,-1).map(m=>({from:m.from,text:m.text}));
      const out=await aiReply(env,db,w,String(body).slice(0,4000),hist);
      await waitHumanDelay(env,replyStartedAt,plannedDelayMs);
      let delivery="sent",pid=null;
      try{ pid=await send(out.reply); }catch(e){ delivery="not_connected"; conv.humanReason=type+" send failed: "+String(e.message||e).slice(0,200); }
      await docPut(db,"messages",workspaceId,{conversationId:conv.id,from:"ai",text:out.reply,
        by:["cloudflare","gemini"].includes(out.decision)?"ai":"rules",delivery,providerMessageId:pid,delayMs:plannedDelayMs,language:out.language||null});
      if(delivery==="sent"){ w.data.credits.used=(w.data.credits.used||0)+1; w.data.credits.aiReplies=(w.data.credits.aiReplies||0)+1; await saveWorkspace(db,w); }
      if(out.needsHuman){ conv.status="needs_human"; conv.humanReason=conv.humanReason||"Needs team help"; }
      conv.lastMessageAt=nowIso(); await docPut(db,"conversations",workspaceId,conv);
    } }catch{} };
  const queued=(replyQueues.get(conv.id)||Promise.resolve()).then(doReply,doReply);
  replyQueues.set(conv.id,queued);
  queued.finally(()=>{ if(replyQueues.get(conv.id)===queued) replyQueues.delete(conv.id); });
  if(execCtx?.waitUntil) execCtx.waitUntil(queued); else await queued;
  return {saved:1,conversationId:conv.id};
}
const emailReady=(env)=>Boolean(env.EMAIL_PROVIDER_API_KEY&&env.EMAIL_FROM);
// Email adapter (Resend API). Needs EMAIL_PROVIDER_API_KEY + EMAIL_FROM secrets
// and a verified sending domain (SPF/DKIM). Without them, honestly not sent.
async function sendEmail(env,{to,subject,text}){
  if(!emailReady(env)||!to) return {sent:false,reason:"email_not_connected"};
  const r=await fetch("https://api.resend.com/emails",{method:"POST",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.EMAIL_PROVIDER_API_KEY},
    body:JSON.stringify({from:env.EMAIL_FROM,to:[to],subject,text})});
  const data=await r.json().catch(()=>({}));
  if(!r.ok) return {sent:false,reason:data?.message||("email_http_"+r.status)};
  return {sent:true,id:data.id||null};
}
async function hmacHex(secret,raw){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const mac=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(raw));
  return [...new Uint8Array(mac)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
const safeEq=(a,b)=>{ a=String(a); b=String(b); if(a.length!==b.length) return false; let d=0; for(let i=0;i<a.length;i++) d|=a.charCodeAt(i)^b.charCodeAt(i); return d===0; };


// ---------- Ecommerce (Shopify / WooCommerce / custom store) ----------
const ECOM_SYSTEMS=[
 {key:"shopify",name:"Shopify",secrets:[["accessToken","Admin API access token"],["webhookSecret","Webhook signing secret (optional)"]],help:"Shopify admin > Settings > Apps > Develop apps > create app, enable read_products + read_orders, install, copy Admin API access token (shpat_...)."},
 {key:"woocommerce",name:"WooCommerce",secrets:[["consumerKey","Consumer key (ck_...)"],["consumerSecret","Consumer secret (cs_...)"],["webhookSecret","Webhook secret (optional)"]],help:"WordPress admin > WooCommerce > Settings > Advanced > REST API > Add key, Read permission."},
 {key:"custom",name:"Other ecommerce site / Custom API",secrets:[["apiKey","API key"],["webhookSecret","Webhook secret (optional)"]],help:"Your site needs GET /products and GET /orders JSON endpoints (array, or {products:[...]} / {orders:[...]}), API key sent as Bearer + x-api-key."},
];
function ecomStoreUrl(raw,system,env){
  let u; try{ u=new URL(String(raw||"").trim().match(/^https?:\/\//i)?String(raw).trim():"https://"+String(raw||"").trim()); }catch{ err(400,"invalid_input","Enter a valid store address, e.g. yourstore.myshopify.com or https://yourstore.com"); }
  const host=u.hostname.toLowerCase();
  const local=host==="localhost"||host.endsWith(".local")||/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(host)||host==="::1";
  if(local&&env.ECOMMERCE_ALLOW_LOCAL!=="1") err(400,"invalid_input","Store address must be a public website.");
  if(u.protocol!=="https:"&&!(local&&env.ECOMMERCE_ALLOW_LOCAL==="1")) err(400,"invalid_input","Store address must start with https://");
  if(system==="shopify"&&!local) return "https://"+host;
  return (u.origin+u.pathname).replace(/\/+$/,"");
}
async function ecomFetch(env,conn,secrets,path){
  const headers={"Accept":"application/json","User-Agent":"Climeam/0.9.7"};
  if(conn.system==="shopify") headers["X-Shopify-Access-Token"]=secrets.accessToken||"";
  else if(conn.system==="woocommerce") headers["Authorization"]="Basic "+b64(new TextEncoder().encode((secrets.consumerKey||"")+":"+(secrets.consumerSecret||"")));
  else { headers["Authorization"]="Bearer "+(secrets.apiKey||""); headers["x-api-key"]=secrets.apiKey||""; }
  let resp; try{ resp=await fetch(conn.storeUrl+path,{headers,signal:AbortSignal.timeout(12000)}); }
  catch(e){ err(502,"store_unreachable","Could not reach the store. Check the store address. ("+String(e.message||e).slice(0,120)+")"); }
  const data=await resp.json().catch(()=>null);
  if(!resp.ok) err(502,"store_api_error","Store refused the connection (HTTP "+resp.status+"). Check the API key/token and permissions.");
  return data;
}
const stripHtml=(x)=>String(x||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,1000);
function ecomProduct(system,p){
  if(system==="shopify") return {externalId:String(p.id),name:p.title,price:Number(p.variants?.[0]?.price??0),unit:"",description:stripHtml(p.body_html),active:p.status!=="draft"&&p.status!=="archived",sku:p.variants?.[0]?.sku||null,stock:p.variants?.[0]?.inventory_quantity??null};
  if(system==="woocommerce") return {externalId:String(p.id),name:p.name,price:Number(p.price||p.regular_price||0),unit:"",description:stripHtml(p.short_description||p.description),active:p.status==="publish",sku:p.sku||null,stock:p.stock_quantity??null};
  return {externalId:String(p.id??p.sku??p.name),name:p.name||p.title,price:Number(p.price??0),unit:p.unit||"",description:stripHtml(p.description),active:p.active!==false,sku:p.sku||null,stock:p.stock??null};
}
function ecomOrder(system,o){
  if(system==="shopify"){ const c=o.customer||{}; return {externalId:String(o.id),reference:o.name||("#"+o.order_number),name:[c.first_name,c.last_name].filter(Boolean).join(" ")||o.email||"Customer",phone:o.phone||c.phone||null,email:o.email||c.email||null,address:[o.shipping_address?.address1,o.shipping_address?.city,o.shipping_address?.country].filter(Boolean).join(", ")||null,items:(o.line_items||[]).map(i=>({name:i.title,quantity:i.quantity,unitPrice:Number(i.price||0)})),total:Number(o.total_price||0),currency:o.currency||null,status:o.fulfillment_status==="fulfilled"?"delivered":o.cancelled_at?"cancelled":"pending",paymentStatus:o.financial_status==="paid"?"paid":"unpaid"}; }
  if(system==="woocommerce"){ const b=o.billing||{}; return {externalId:String(o.id),reference:"#"+(o.number||o.id),name:[b.first_name,b.last_name].filter(Boolean).join(" ")||"Customer",phone:b.phone||null,email:b.email||null,address:[b.address_1,b.city,b.country].filter(Boolean).join(", ")||null,items:(o.line_items||[]).map(i=>({name:i.name,quantity:i.quantity,unitPrice:Number(i.price||0)})),total:Number(o.total||0),currency:o.currency||null,status:o.status==="completed"?"delivered":o.status==="cancelled"?"cancelled":"pending",paymentStatus:o.date_paid?"paid":"unpaid"}; }
  return {externalId:String(o.id??o.reference),reference:String(o.reference||o.id),name:o.name||o.customer?.name||"Customer",phone:o.phone||o.customer?.phone||null,email:o.email||o.customer?.email||null,address:o.address||null,items:(o.items||[]).map(i=>({name:i.name,quantity:i.quantity||1,unitPrice:Number(i.unitPrice??i.price??0)})),total:Number(o.total||0),currency:o.currency||null,status:o.status||"pending",paymentStatus:o.paymentStatus||"unpaid"};
}
async function ecomUpsert(db,wid,system,products,orders){
  let pAdded=0,pChanged=0,oAdded=0,oChanged=0;
  const exP=await docList(db,"products",wid,2000);
  for(const raw of products||[]){ const p=ecomProduct(system,raw); if(!p.name) continue;
    const found=exP.find(x=>x.source===system&&String(x.externalId)===p.externalId)||exP.find(x=>!x.source&&x.name.toLowerCase()===String(p.name).toLowerCase());
    const saved=await docPut(db,"products",wid,{...(found||{}),name:String(p.name).slice(0,160),kind:"product",price:p.price,unit:p.unit||found?.unit||"",description:p.description||found?.description||"",active:p.active,source:system,externalId:p.externalId,sku:p.sku,stock:p.stock});
    if(!found){exP.push(saved);pAdded++;}else pChanged++; }
  const exO=await docList(db,"orders",wid,2000);
  for(const raw of orders||[]){ const o=ecomOrder(system,raw);
    const found=exO.find(x=>x.source===system&&String(x.externalId)===o.externalId);
    const saved=await docPut(db,"orders",wid,{...(found||{}),...o,source:system,summary:o.items.map(i=>i.quantity+" x "+i.name).join(", ")});
    if(!found){exO.push(saved);oAdded++;}else oChanged++; }
  return {productsAdded:pAdded,productsUpdated:pChanged,ordersAdded:oAdded,ordersUpdated:oChanged};
}
async function ecomSecrets(env,conn){ if(!conn.encryptedSecrets) return {}; try{ return JSON.parse(await decryptToken(env,conn.encryptedSecrets)); }catch{ return {}; } }

// ---------- main handler ----------
async function handleInner(req,env,execCtx){
  const url=new URL(req.url);
  let path=url.pathname.replace(/^\/functions\/v1\/climeam-api/,"").replace(/^\/climeam-api/,"")||"/";
  if(path.length>1) path=path.replace(/\/+$/,"");
  const method=req.method;
  const origins=(env.APP_ORIGINS||"https://climeamai.meatnco.com,https://climeam-ai-agent.pages.dev").split(",").map(normalizeOrigin).filter(Boolean);
  const requestOrigin=req.headers.get("origin")||"";
  const appOriginAllowed=Boolean(requestOrigin)&&(origins.includes(normalizeOrigin(requestOrigin))||requestOrigin===url.origin||/^https:\/\/[a-z0-9-]+\.climeam-ai-agent\.pages\.dev$/.test(requestOrigin));
  // Set only after a public website-chat route has matched the request
  // Origin against THAT workspace's saved allowedOrigins. Authenticated
  // dashboard/admin APIs never get external-origin CORS.
  let widgetCorsOrigin=null;
  const cors=()=>{ const o=requestOrigin;
    const h={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Climeam-Version":VERSION};
    if(appOriginAllowed){
      h["Access-Control-Allow-Origin"]=o; h["Access-Control-Allow-Credentials"]="true";
      h["Access-Control-Allow-Headers"]="Content-Type, Authorization, x-chat-token"; h["Access-Control-Expose-Headers"]="X-Climeam-Version";
      h["Access-Control-Allow-Methods"]="GET,POST,PUT,PATCH,DELETE,OPTIONS"; h["Access-Control-Max-Age"]="86400"; h["Vary"]="Origin";
    } else if(widgetCorsOrigin&&o===widgetCorsOrigin){
      // Public widget: no credentials (widget fetch uses credentials omit).
      h["Access-Control-Allow-Origin"]=o;
      h["Access-Control-Allow-Headers"]="Content-Type, x-chat-token"; h["Access-Control-Expose-Headers"]="X-Climeam-Version";
      h["Access-Control-Allow-Methods"]="GET, POST, OPTIONS"; h["Access-Control-Max-Age"]="86400"; h["Vary"]="Origin";
    } return h; };
  const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...cors(),...extra}});
  // Per-workspace website-chat origin gate. No Origin header = server-side
  // or proxy call: keep working. Climeam app/hosted-chat origins always work.
  // Any other browser Origin must exactly match a saved allowed origin.
  const checkWidgetOrigin=(w)=>{
    if(!requestOrigin||appOriginAllowed) return;
    const normalized=normalizeOrigin(requestOrigin);
    if(normalized&&storedAllowedOrigins(w?.data?.widget).includes(normalized)){ widgetCorsOrigin=requestOrigin; return; }
    err(403,"origin_not_allowed","This website is not allowed to use this chat. Add its exact address in Climeam Channels, then try again.");
  };
  // Widget preflight must wait for the workspace lookup below, so only
  // non-widget OPTIONS short-circuit here (legacy website-chat preflight
  // cannot identify a workspace, so it never gets wildcard CORS).
  if(method==="OPTIONS"&&!/^\/api\/chat\/[^/]+\/(config|start|messages)$/.test(path))
    return new Response(null,{status:204,headers:cors()});
  const db=env.DB;
  try{
    // Health/plans must stay fast on a cold isolate: no schema work.
    if(path==="/health"||path==="/api/health"){
      const t0=Date.now(); let database="connected";
      try{ if(!db) throw new Error("no_db"); await db.prepare("SELECT 1 AS n").first(); }catch(e){ database="not_connected"; }
      const base0=appBase(env,req);
      return json({ok:database==="connected",service:"climeam-ai-agent-api",version:VERSION,platform:"cloudflare-workers-d1",
        metaAppId:metaAppId(env),metaOauthReady:metaOauthReady(env),metaWebhookReady:metaWebhookReady(env),
        aiProvider:aiProvider(env),aiModel:aiModel(env),aiFallback:env.AI?.run?(env.GEMINI_API_KEY?"gemini_then_rule_based":"rule_based"):env.GEMINI_API_KEY?"rule_based":null,
        database,dbMs:Date.now()-t0,time:nowIso(),
        botReplyDelayMs:{min:BOT_DELAY_MIN_MS,max:BOT_DELAY_MAX_MS,random:true},
        connections:{database:database==="connected",ai:aiConnected(env),metaOauth:metaOauthReady(env),metaWebhook:metaWebhookReady(env),
          email:emailReady(env),payment:Boolean(env.STRIPE_SECRET_KEY||env.PAYPAL_CLIENT_ID),telegram:true,tiktokOauth:tiktokReady(env),xOauth:xReady(env),ownerRecovery:ownerRecoveryEnabled(env),adminNoPassword:true},
        urls:{app:base0,webhook:base0+"/webhooks/meta",metaCallback:base0+"/api/channels/meta/callback",privacy:base0+"/privacy.html",dataDeletion:base0+"/data-deletion.html"}},database==="connected"?200:503);
    }
    if(path==="/api/plans"&&method==="GET")
      return json({plans:Object.values(PLANS)},200,{"Cache-Control":"public, max-age=300"});
    await ensureSchema(db);
    if((path==="/admin"||path.startsWith("/admin/"))&&(method==="GET"||method==="POST")){
      // Server-rendered admin (no SPA/loading). Owner direction: admin no
      // password; client dashboard separate. v0.9.0: full manage per client.
      const mail="saad@climeam.com", name="Abdullah Al Muttaki Saad";
      let owner=await one(db,"SELECT id FROM users WHERE email=? COLLATE NOCASE",mail);
      const userId=owner?.id||uid();
      if(owner) await run(db,"UPDATE users SET full_name=?,is_company_admin=1,mfa_secret=NULL,mfa_enabled_at=NULL,disabled_at=NULL,last_login_at=?,updated_at=? WHERE id=?",name,nowIso(),nowIso(),userId);
      else await run(db,"INSERT INTO users(id,email,password_hash,full_name,is_company_admin,preferences,created_at,updated_at,last_login_at) VALUES(?,?,NULL,?,1,?,?,?,?)",userId,mail,name,JSON.stringify({language:"en",palette:"beam",colorMode:"light",timezone:"Asia/Dhaka",notifications:{}}),nowIso(),nowIso(),nowIso());
      if(!await settingGet(db,"samples_seeded_v1",null)) await seedWorkspaces({user:{id:userId}});
      const token=await startSession(db,req,userId,null);
      const LABELS={whatsapp:"WhatsApp",facebook:"Facebook",instagram:"Instagram",website_chat:"Website chat",telegram:"Telegram",tiktok:"TikTok",x:"X",all_social_media:"All social media",ecommerce_sync:"Ecommerce sync",erp_sync:"ERP/CRM sync",booking:"Booking",orders:"Orders",invoices:"Invoices",campaigns:"Campaigns",basic_automations:"Automations",advanced_automations:"Advanced automations",chatbot_flows:"Chatbot flows",fraud_checker:"Fraud checker",lead_finder:"Lead finder",api_webhooks:"API and webhooks",white_label:"White-label",simple_crm:"Simple CRM",standard_crm:"Standard CRM",advanced_crm:"Advanced CRM",inbox:"Inbox",live_replies:"Live replies",ai_setup:"AI setup",lead_capture:"Lead capture",human_takeover:"Human takeover",follow_up:"Follow-up",pipeline:"Pipeline",tags_groups:"Tags and groups",quick_replies:"Quick replies",templates:"Templates",analytics:"Analytics",advanced_analytics:"Advanced analytics",custom_fields:"Custom fields",multi_location:"Multi location",basic_reports:"Basic reports"};
      const PERMS=[["canConnectChannels","Connect channels"],["canEditAi","Edit AI setup"],["canManageTeam","Manage team"],["canManageBilling","Manage billing"],["canUseCampaigns","Use campaigns"],["canExportData","Export data"]];
      const shell=(title,inner)=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | Climeam Admin</title><style>body{font-family:Arial,sans-serif;background:#f5f7f9;color:#101a22;margin:0}header{background:#101a22;color:#fff;padding:18px 24px}header b{font-size:22px}nav{background:#fff;padding:12px 24px;border-bottom:1px solid #ddd}nav a{margin-right:18px;color:#2860f5;font-weight:700;text-decoration:none}main{max-width:1200px;margin:24px auto;padding:0 16px 40px}.warn{background:#fff3cd;border:1px solid #e6c65c;padding:12px;border-radius:10px}.ok{background:#dcfce7;border:1px solid #86efac;padding:12px;border-radius:10px}.cards{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}.card{background:#fff;border-radius:12px;padding:16px;min-width:160px;box-shadow:0 1px 4px #0002}.card b{font-size:28px;display:block}table{width:100%;background:#fff;border-collapse:collapse;border-radius:12px;overflow:hidden}th,td{padding:12px;border-bottom:1px solid #e4e9ee;text-align:left;vertical-align:top}th{background:#eef3ff}small{color:#5a6b7b}.panel{background:#fff;border-radius:12px;padding:18px;margin:16px 0;box-shadow:0 1px 4px #0002}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}label{display:block;font-weight:700;margin:8px 0}input,select,textarea{width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;font:inherit}.check{display:flex;gap:8px;align-items:center;background:#f8fafc;border:1px solid #e4e9ee;border-radius:10px;padding:10px;font-weight:600}.check input{width:auto}button,.btn{background:#2860f5;color:#fff;border:0;border-radius:999px;padding:12px 22px;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block}@media(max-width:700px){table{font-size:13px}th,td{padding:8px}}</style></head><body><header><b>Climeam Company Admin</b><div>All clients panel. Separate from client dashboard.</div></header><nav><a href="/admin/customers">Customers</a><a href="/admin/overview">Overview</a><a href="/admin/billing">Billing</a><a href="/admin/settings">Setup</a><a href="/#/signin">Client sign in</a></nav><main><h1>${esc(title)}</h1><p class="warn"><b>Admin password is off.</b> Anyone with this link can open admin and manage every customer. Do not share this link.</p>${inner}<p><small>Server-rendered admin v0.9.9. No loading screen.</small></p></main></body></html>`;
      const htmlResp=(html,status=200)=>new Response(html,{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store, must-revalidate","X-Climeam-Version":VERSION,"Set-Cookie":cookieHeader(token)}});
      const custMatch=path.match(/^\/admin\/customer\/([0-9a-f-]{36})(\/save)?$/i);
      if(custMatch&&method==="POST"&&custMatch[2]){
        const w=await getWorkspace(db,custMatch[1]); if(!w) return htmlResp(shell("Customer not found","<p>Customer not found.</p>"),404);
        const f=await req.formData(); const get=(k)=>String(f.get(k)??"").trim();
        const planKey=get("planKey"); if(PLANS[planKey]) w.plan_key=planKey;
        const status=get("status"); if(["trial","active","past_due","paused","cancelled"].includes(status)) w.status=status;
        w.data.credits=w.data.credits||{};
        const num=(k,min,max)=>{const n=Number(get(k));return Number.isFinite(n)?Math.min(max,Math.max(min,n)):null;};
        const limit=num("creditLimit",0,1000000); if(limit!==null) w.data.credits.limit=Math.round(limit);
        const used=num("creditUsed",0,1000000); if(used!==null) w.data.credits.used=Math.round(used);
        const wallet=num("walletUsd",0,1000000); if(wallet!==null) w.data.credits.walletUsd=Math.round(wallet*100)/100;
        if(get("creditEndDate")) w.data.credits.creditEndDate=get("creditEndDate");
        w.data.autoReply=f.has("autoReply");
        w.data.billingProfile=w.data.billingProfile||{}; w.data.billingProfile.autoBilling=f.has("autoBilling");
        w.data.widget=w.data.widget||{}; w.data.widget.enabled=f.has("widgetEnabled");
        w.data.crmOverride=["simple","standard","advanced"].includes(get("crmLevel"))?get("crmLevel"):null;
        const seats=num("teamSeats",0,1000); w.data.seatsOverride=seats?Math.round(seats):null;
        const aiLimit=num("aiLimitUsd",0,100000); if(aiLimit!==null) w.data.aiLimitUsd=aiLimit;
        w.data.note=get("note").slice(0,500);
        // Every service explicit: checked = allowed, unchecked = blocked.
        w.data.serviceOverrides=Object.fromEntries(SERVICE_KEYS.map(k=>[k,f.has("service_"+k)]));
        w.data.permissions=Object.fromEntries(PERMS.map(([k])=>[k,f.has("perm_"+k)]));
        await saveWorkspace(db,w);
        // Member role permissions
        const members=await all(db,"SELECT id FROM members WHERE workspace_id=?",w.id);
        for(const m of members){ const role=get("role_"+m.id); if(["owner","admin","agent","viewer"].includes(role)) await run(db,"UPDATE members SET role=? WHERE id=? AND workspace_id=?",role,m.id,w.id); }
        await audit(db,{user:{id:userId}},"admin_customer_managed",w.id,{planKey:w.plan_key,status:w.status,services:w.data.serviceOverrides,permissions:w.data.permissions});
        return new Response(null,{status:303,headers:{Location:"/admin/customer/"+w.id+"?saved=1","Cache-Control":"no-store","Set-Cookie":cookieHeader(token)}});
      }
      if(custMatch&&method==="GET"){
        const w=await getWorkspace(db,custMatch[1]); if(!w) return htmlResp(shell("Customer not found","<p>Customer not found. <a href=\"/admin/customers\">Back to customers</a></p>"),404);
        const view=workspaceView(w,0); const d=w.data||{},c=d.credits||{};
        const people=await all(db,"SELECT m.id,u.full_name AS name,u.email,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? ORDER BY u.full_name",w.id);
        const sel=(cur,opts)=>opts.map(([v,l])=>`<option value="${esc(v)}"${v===cur?" selected":""}>${esc(l)}</option>`).join("");
        const serviceChecks=view.services.map(x=>`<label class="check"><input type="checkbox" name="service_${esc(x.service)}"${x.allowed?" checked":""}> ${esc(LABELS[x.service]||x.service)} <small>(${esc(x.source.replaceAll("_"," "))})</small></label>`).join("");
        const permChecks=PERMS.map(([k,l])=>`<label class="check"><input type="checkbox" name="perm_${k}"${view.permissions[k]?" checked":""}> ${l}</label>`).join("");
        const peopleRows=people.length?people.map(p=>`<tr><td><b>${esc(p.name||"")}</b><br><small>${esc(p.email)}</small></td><td><select name="role_${esc(p.id)}">${sel(p.role,[["owner","Owner - full work"],["admin","Admin - manage work"],["agent","Agent - reply and work"],["viewer","Viewer - read only"]])}</select></td></tr>`).join(""):"<tr><td colspan=2>No people yet.</td></tr>";
        const inner=`${url.searchParams.get("saved")?'<p class="ok"><b>Saved.</b> Services, permissions, credits, plan and status are updated for this client.</p>':""}
        <p><a href="/admin/customers">&larr; All customers</a></p>
        <form method="post" action="/admin/customer/${esc(w.id)}/save">
        <section class="panel"><h2>${esc(w.business_name)}</h2><p><small>${esc(d.billingProfile?.billingEmail||"")} · ${esc(w.subdomain||"")}</small></p>
        <div class="grid">
        <label>Plan<select name="planKey">${sel(w.plan_key,Object.values(PLANS).map(p=>[p.key,p.name+" - $"+p.priceUsdMonthly+"/month"]))}</select></label>
        <label>Status<select name="status">${sel(w.status,[["trial","Trial"],["active","Active"],["past_due","Past due"],["paused","Paused"],["cancelled","Cancelled"]])}</select></label>
        <label>Credit limit<input type="number" name="creditLimit" min="0" value="${esc(c.limit??view.credits.limit)}"></label>
        <label>Credits used<input type="number" name="creditUsed" min="0" value="${esc(c.used||0)}"></label>
        <label>WhatsApp wallet USD<input type="number" name="walletUsd" min="0" step="0.01" value="${esc(c.walletUsd||0)}"></label>
        <label>Credit end date<input type="text" name="creditEndDate" value="${esc(c.creditEndDate||"")}"></label>
        <label>CRM level<select name="crmLevel">${sel(d.crmOverride||"",[["","From plan"],["simple","Simple CRM"],["standard","Standard CRM"],["advanced","Advanced CRM"]])}</select></label>
        <label>Team seats (0 = plan)<input type="number" name="teamSeats" min="0" value="${esc(d.seatsOverride||0)}"></label>
        <label>AI limit USD/month<input type="number" name="aiLimitUsd" min="0" step="0.01" value="${esc(d.aiLimitUsd??10)}"></label>
        </div>
        <div class="grid" style="margin-top:12px">
        <label class="check"><input type="checkbox" name="autoReply"${d.autoReply!==false?" checked":""}> AI auto reply on</label>
        <label class="check"><input type="checkbox" name="autoBilling"${d.billingProfile?.autoBilling!==false?" checked":""}> Auto billing on</label>
        <label class="check"><input type="checkbox" name="widgetEnabled"${d.widget?.enabled!==false?" checked":""}> Website chat widget on</label>
        </div>
        <label>Staff note<textarea name="note" rows="2">${esc(d.note||"")}</textarea></label></section>
        <section class="panel"><h2>Services this client gets</h2><p>Tick = client can use it. Untick = blocked, even if plan includes it. Save works at once.</p><div class="grid">${serviceChecks}</div></section>
        <section class="panel"><h2>Work permissions</h2><p>What this client workspace is allowed to do.</p><div class="grid">${permChecks}</div>
        <h3>People and roles</h3><table><thead><tr><th>Person</th><th>Permission role</th></tr></thead><tbody>${peopleRows}</tbody></table></section>
        <button type="submit">Save all changes</button>
        </form>`;
        return htmlResp(shell("Manage "+w.business_name,inner));
      }
      const [rows,people]=await Promise.all([
        all(db,"SELECT id,business_name,plan_key,status,data,created_at FROM workspaces ORDER BY created_at DESC LIMIT 500"),
        all(db,"SELECT m.workspace_id,u.full_name AS name,u.email,m.role FROM members m JOIN users u ON u.id=m.user_id")]);
      const ppl={}; for(const x of people){(ppl[x.workspace_id]=ppl[x.workspace_id]||[]).push(x);}
      const customers=rows.map(r=>{const d=J(r.data,{}),c=d.credits||{},plan=PLANS[r.plan_key]||PLANS.starter;return {...r,plan:plan.name,used:c.used||0,limit:c.limit??plan.conversationsPerMonth,left:Math.max(0,(c.limit??plan.conversationsPerMonth)-(c.used||0)),wallet:c.walletUsd||0,email:d.billingProfile?.billingEmail||"",people:ppl[r.id]||[]};});
      const trials=customers.filter(c=>c.status==="trial").length;
      const section=path.replace(/^\/admin\/?/,"")||"customers";
      const title=section==="overview"?"Overview":section==="billing"?"Billing":section==="settings"?"Setup":"Customers";
      const tr=customers.map(c=>`<tr><td><b>${esc(c.business_name)}</b><br><small>${esc(c.email||c.people[0]?.email||"")}</small></td><td>${esc(c.plan)}</td><td>${esc(c.status)}</td><td>${c.used} / ${c.limit}<br><small>${c.left} left</small></td><td>$${Number(c.wallet).toFixed(2)}</td><td>${esc(c.people.map(p=>p.name+" ("+p.role+")").join(", ")||"-")}</td><td><a class="btn" href="/admin/customer/${esc(c.id)}">Manage</a></td></tr>`).join("");
      const inner=`<div class="cards"><div class="card"><b>${customers.length}</b>Customers</div><div class="card"><b>${trials}</b>Free trials</div><div class="card"><b>${customers.filter(c=>c.status==="active").length}</b>Active</div></div><h2>Customers</h2><p>Click <b>Manage</b> to control services, permissions, credits, plan and status for each client.</p>${customers.length?`<table><thead><tr><th>Customer</th><th>Plan</th><th>Status</th><th>Credits</th><th>Wallet</th><th>People</th><th></th></tr></thead><tbody>${tr}</tbody></table>`:"<p>No customers yet.</p>"}`;
      return htmlResp(shell(title,inner));
    }

    const ecomHook=path.match(/^\/webhooks\/ecommerce\/([0-9a-f-]{36})$/i);
    if(ecomHook&&method==="POST"){
      const conn=await docGet(db,"ecommerce_connections",ecomHook[1]);
      if(!conn||conn.status==="disconnected") return json({error:"not_found",message:"Store connection not found."},404);
      const wid=conn._workspaceId; const raw=await req.text();
      const secrets=await ecomSecrets(env,conn);
      if(secrets.webhookSecret){
        const macB64=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC",await crypto.subtle.importKey("raw",new TextEncoder().encode(secrets.webhookSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]),new TextEncoder().encode(raw)))));
        const given=req.headers.get("x-shopify-hmac-sha256")||req.headers.get("x-wc-webhook-signature")||"";
        const hexOk=safeEq(req.headers.get("x-climeam-signature")||"","sha256="+await hmacHex(secrets.webhookSecret,raw));
        const plainOk=safeEq(req.headers.get("x-webhook-secret")||"",secrets.webhookSecret);
        if(!safeEq(given,macB64)&&!hexOk&&!plainOk) return json({error:"webhook_signature_failed",message:"Webhook signature failed."},403);
      }
      let payload={}; try{ payload=JSON.parse(raw||"{}"); }catch{ return json({error:"invalid_json"},400); }
      const topic=(req.headers.get("x-shopify-topic")||req.headers.get("x-wc-webhook-topic")||payload.type||payload.topic||"").toLowerCase();
      const isProduct=topic.includes("product")||payload.kind==="product";
      const isOrder=topic.includes("order")||payload.kind==="order"||(!isProduct&&(payload.line_items||payload.items));
      let counts={productsAdded:0,productsUpdated:0,ordersAdded:0,ordersUpdated:0};
      if(isProduct) counts=await ecomUpsert(db,wid,conn.system,[payload.product||payload],[]);
      else if(isOrder) counts=await ecomUpsert(db,wid,conn.system,[],[payload.order||payload]);
      conn.lastWebhookAt=nowIso(); conn.lastSyncAt=nowIso(); await docPut(db,"ecommerce_connections",wid,conn);
      await docPut(db,"ecommerce_log",wid,{connectionId:conn.id,ok:true,object:isProduct?"product":isOrder?"order":"webhook",message:"Webhook "+(topic||"received")+" processed."});
      return json({ok:true,received:true,...counts});
    }
    // Telegram webhook: per-client bot, secret header set via setWebhook.
    const tgHook=path.match(/^\/webhooks\/telegram\/([0-9a-f-]{36})$/i);
    if(tgHook&&method==="POST"){
      const ch=(await docList(db,"channels",undefined,1000)).find(c=>c.id===tgHook[1]&&c.type==="telegram"&&c.status==="connected");
      if(!ch) return json({error:"not_connected",message:"Telegram bot is not connected."},404);
      const secret=req.headers.get("x-telegram-bot-api-secret-token")||"";
      if(!ch.config?.webhookSecretHash||!safeEq(await sha256hex(secret),ch.config.webhookSecretHash))
        return json({error:"webhook_signature_failed",message:"Telegram webhook secret failed."},403);
      let payload={}; try{ payload=await req.json(); }catch{ return json({error:"invalid_json"},400); }
      const m=payload.message||payload.edited_message;
      if(!m||!(m.text||m.caption)) return json({ok:true,received:0,saved:0});
      const workspaceId=ch._workspaceId||ch.workspaceId;
      const name=[m.from?.first_name,m.from?.last_name].filter(Boolean).join(" ")||(m.from?.username?"@"+m.from.username:"Telegram customer");
      const out=await inboundSocial(db,env,execCtx,{type:"telegram",channel:ch,workspaceId,
        senderId:m.chat?.id,name,providerId:"tg_"+ch.id+"_"+m.message_id,body:m.text||m.caption,
        send:(t)=>sendTelegramMessage(env,ch,m.chat.id,t)});
      return json({ok:true,received:1,...out});
    }
    // Meta webhook (before body parse)
    if(path==="/webhooks/meta"&&method==="GET"){
      const mode=url.searchParams.get("hub.mode"),tok=url.searchParams.get("hub.verify_token"),challenge=url.searchParams.get("hub.challenge")||"";
      if(!env.META_WEBHOOK_VERIFY_TOKEN) return json({error:"meta_setup_required",message:"META_WEBHOOK_VERIFY_TOKEN is not set on the server yet."},503);
      if(mode==="subscribe"&&safeEq(tok||"",env.META_WEBHOOK_VERIFY_TOKEN)) return new Response(challenge,{status:200,headers:{"Content-Type":"text/plain"}});
      return json({error:"webhook_verify_failed",message:"Webhook verification failed."},403);
    }
    if(path==="/webhooks/meta"&&method==="POST"){
      if(!env.META_APP_SECRET) return json({error:"meta_setup_required",message:"META_APP_SECRET is not set on the server yet."},503);
      const raw=await req.text();
      const expected="sha256="+await hmacHex(env.META_APP_SECRET,raw);
      if(!safeEq(req.headers.get("x-hub-signature-256")||"",expected)) return json({error:"webhook_signature_failed",message:"Webhook signature failed."},403);
      let payload={}; try{ payload=JSON.parse(raw); }catch{ return json({error:"invalid_json",message:"Invalid webhook JSON."},400); }
      const events=[];
      for(const entry of payload.entry||[]){
        for(const change of entry.changes||[]){ const v=change.value||{};
          for(const m of v.messages||[]) events.push({type:"whatsapp",externalId:v.metadata?.phone_number_id,senderId:m.from,name:v.contacts?.[0]?.profile?.name,providerId:m.id,body:m.text?.body||m.caption||`[${m.type||"message"}]`});
        }
        for(const m of entry.messaging||[]){ if(!m.message||m.message.is_echo) continue;
          events.push({type:payload.object==="instagram"?"instagram":"facebook",externalId:entry.id,senderId:m.sender?.id,name:null,providerId:m.message.mid,body:m.message.text||"[attachment]"});
        }
      }
      let saved=0;
      const channels=await docList(db,"channels",undefined,1000);
      for(const e of events){
        if(!e.externalId||!e.senderId||!e.body) continue;
        const ch=channels.find(c=>c.type===e.type&&String(c.externalId)===String(e.externalId)&&c.status==="connected");
        if(!ch) continue;
        const wid=ch._workspaceId||ch.workspaceId;
        const workspaceId=wid||(await one(db,"SELECT workspace_id FROM docs WHERE collection='channels' AND id=?",ch.id))?.workspace_id;
        if(!workspaceId) continue;
        const msgs=await docList(db,"messages",workspaceId,1000);
        if(e.providerId&&msgs.some(m=>m.providerMessageId===e.providerId)) continue;
        let contacts=await docList(db,"contacts",workspaceId,1000);
        let contact=contacts.find(c=>c.channel===e.type&&(String(c.phone||"")===String(e.senderId)||String(c.metaSenderId||"")===String(e.senderId)));
        if(!contact) contact=await docPut(db,"contacts",workspaceId,{name:e.name||"Meta customer",phone:e.type==="whatsapp"?String(e.senderId):null,email:null,address:null,channel:e.type,stage:"new",tags:[],notes:[],metaSenderId:String(e.senderId),lastContactAt:nowIso()});
        let convs=await docList(db,"conversations",workspaceId,1000);
        let conv=convs.find(c=>c.contactId===contact.id&&c.channel===e.type&&c.status!=="resolved");
        if(!conv) conv=await docPut(db,"conversations",workspaceId,{contactId:contact.id,channelId:ch.id,channel:e.type,status:"open",aiPaused:false,unread:0,lastMessageAt:nowIso()});
        await docPut(db,"messages",workspaceId,{conversationId:conv.id,from:"customer",text:String(e.body).slice(0,4000),providerMessageId:e.providerId||null,delivery:"sent"});
        conv.status="open"; conv.unread=(conv.unread||0)+1; conv.lastMessageAt=nowIso(); await docPut(db,"conversations",workspaceId,conv);
        contact.lastContactAt=nowIso(); await docPut(db,"contacts",workspaceId,contact);
        saved++;
        // Auto reply back on the same Meta channel, after a human 5-10s
        // random delay. Runs in background (waitUntil) so Meta gets its 200
        // fast and does not retry; per-conversation queue keeps reply order
        // when a customer sends several messages quickly.
        const replyStartedAt=Date.now(), plannedDelayMs=botDelayMs(env);
        const doReply=async()=>{
          try{
            const w=await getWorkspace(db,workspaceId);
            if(w&&w.data.autoReply!==false&&!conv.aiPaused&&(w.data.credits?.used||0)<(w.data.credits?.limit||0)){
              const hist=(await docList(db,"messages",workspaceId,1000)).filter(m=>m.conversationId===conv.id)
                .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))).slice(-21,-1).map(m=>({from:m.from,text:m.text}));
              const out=await aiReply(env,db,w,String(e.body).slice(0,4000),hist);
              await waitHumanDelay(env,replyStartedAt,plannedDelayMs);
              let delivery="sent",providerId=null;
              try{ providerId=await sendMetaMessage(env,ch,e.senderId,out.reply); }
              catch(sendErr){ delivery="not_connected"; conv.humanReason="Meta send failed: "+String(sendErr.message||sendErr).slice(0,200); }
              await docPut(db,"messages",workspaceId,{conversationId:conv.id,from:"ai",text:out.reply,
                by:["cloudflare","gemini"].includes(out.decision)?"ai":"rules",delivery,providerMessageId:providerId,delayMs:plannedDelayMs,language:out.language||null});
              if(delivery==="sent"){ w.data.credits.used=(w.data.credits.used||0)+1; w.data.credits.aiReplies=(w.data.credits.aiReplies||0)+1; await saveWorkspace(db,w); }
              if(out.needsHuman){ conv.status="needs_human"; conv.humanReason=conv.humanReason||"Needs team help"; }
              conv.lastMessageAt=nowIso(); await docPut(db,"conversations",workspaceId,conv);
            }
          }catch{ /* never fail the webhook: Meta would retry-storm */ }
        };
        const queued=(replyQueues.get(conv.id)||Promise.resolve()).then(doReply,doReply);
        replyQueues.set(conv.id,queued);
        queued.finally(()=>{ if(replyQueues.get(conv.id)===queued) replyQueues.delete(conv.id); });
        if(execCtx?.waitUntil) execCtx.waitUntil(queued); else await queued;
      }
      return json({ok:true,received:events.length,saved});
    }

    let body={};
    if(!["GET","DELETE","HEAD"].includes(method)){ try{ body=await req.json(); }catch{ body={}; } }
    const ip=req.headers.get("cf-connecting-ip")||null;
    const base=appBase(env,req);

    if(path==="/api/site"&&method==="GET"){
      const site=await settingGet(db,"customize_site",null);
      return json({site:site?.value??site??null},200,{"Cache-Control":"public, max-age=60"});
    }
    if(path==="/api/contact"&&method==="POST"){
      if(body.website) return json({ok:true});
      const name=text(body.name,1,120,"name"),mail=emailOf(body.email),msg=text(body.message,1,4000,"message");
      await docPut(db,"enquiries","",{name,email:mail,business:optText(body.business,160),message:msg,handled:false});
      return json({ok:true},201);
    }
    if(path==="/api/languages"&&method==="GET"){
      const langs=await settingGet(db,"languages",[{code:"en",enabled:true},{code:"bn",enabled:true},{code:"ar",enabled:true}]);
      return json({languages:langs});
    }
    const pubLang=path.match(/^\/api\/languages\/([a-z]{2})$/);
    if(pubLang&&method==="GET"){
      const rows=await settingGet(db,"translations_"+pubLang[1],[]);
      const out={}; (Array.isArray(rows)?rows:[]).forEach(r=>out[r.source]=r.target);
      return json({translations:out,...out});
    }

    // ---- auth ----
    async function makeAccount({mail,pw,name,business,industry,zone,temp=false}){
      const existing=await one(db,"SELECT id FROM users WHERE email=? COLLATE NOCASE",mail);
      if(existing) err(409,"account_exists","An account with this email may already exist. Try to sign in.");
      const hash=await hashPassword(pw), userId=uid(), workspaceId=uid();
      const data=newWorkspaceData(business,mail,industry,zone);
      const subdomain=`${slug(business)}-${workspaceId.slice(0,6)}`;
      // One D1 batch = one transaction: never leave a user without a
      // workspace (or a workspace without its owner) if a later insert fails.
      try{
        await db.batch([
          db.prepare("INSERT INTO users(id,email,password_hash,full_name,password_changed_at,temporary_password_until,preferences,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)")
            .bind(userId,mail,hash,name,nowIso(),temp?addDays(0,14):null,JSON.stringify({language:"en",palette:"beam",colorMode:"light",timezone:zone,notifications:{newLead:true,needsHuman:true,usageWarning:true,weeklySummary:false}}),nowIso(),nowIso()),
          db.prepare("INSERT INTO workspaces(id,business_name,subdomain,plan_key,status,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
            .bind(workspaceId,business,subdomain,"starter","trial",JSON.stringify(data),nowIso(),nowIso()),
          db.prepare("INSERT INTO members(id,workspace_id,user_id,role,created_at) VALUES(?,?,?,?,?)")
            .bind(uid(),workspaceId,userId,"owner",nowIso()),
        ]);
      }catch(e){
        if(/unique|constraint/i.test(String(e?.message||e))) err(409,"account_exists","An account with this email may already exist. Try to sign in.");
        throw e;
      }
      await audit(db,{user:{id:userId}},temp?"trial_created":"account_created",workspaceId);
      return {userId,workspaceId};
    }

    async function seedWorkspaces(ctx){
      // Fast path (v0.8.8): once samples are seeded, never re-check/rewrite
      // them on every admin open. That was ~8 sequential D1 round trips and
      // made /admin/open take 3.3s live, so overview looked stuck loading.
      if(await settingGet(db,"samples_seeded_v1",null)) return [];
      const existing=await all(db,"SELECT id,business_name FROM workspaces");
      const made=[];
      let meatRow=existing.find(w=>w.business_name==="Meat & Co.");
      if(!meatRow){
        const w=await createWorkspace(db,{business:"Meat & Co.",mail:"meatnco.info@gmail.com",industry:"ecommerce",zone:"Asia/Dhaka",creditsLimit:300,creditDays:30,trialDays:14});
        meatRow={id:w.id,business_name:w.business_name}; made.push("Meat & Co.");
      }
      const meat=await getWorkspace(db,meatRow.id);
      if(meat&&!meat.data.sampleSeeded){
        meat.data.currency="BDT"; meat.data.sample=true; meat.data.sampleSeeded=true;
        meat.data.agent={...meat.data.agent,name:"Meat & Co.",currency:"BDT",timezone:"Asia/Dhaka",greeting:"Hello, welcome to Meat & Co. What would you like to order today?",about:"Online halal meat and fish shop in Uttara, Dhaka. Delivery only, no physical store yet.",delivery:"Regular delivery 1 day, special items 3 days. Dhaka delivery.",payment:"Cash on delivery and online payment where available."};
        meat.data.widget={...meat.data.widget,enabled:true,title:"Meat & Co.",colour:"#2860F5"};
        meat.data.billingProfile={...meat.data.billingProfile,companyName:"Meat & Co.",billingEmail:"meatnco.info@gmail.com"};
        meat.data.onboarding={...(meat.data.onboarding||{}),business:true,products:true,faqs:true,widget:true};
        await saveWorkspace(db,meat);
        const wid=meat.id;
        for(const p of [{name:"Shonali Chicken",price:680,unit:"kg",description:"Whole skin-off, 600-800g per piece. Sample catalogue item."},{name:"Beef Bone-In",price:null,unit:"kg",description:"Sample catalogue item. Confirm current price before ordering."},{name:"Mutton Leg",price:null,unit:"kg",description:"Sample catalogue item. Confirm current price before ordering."},{name:"Hilsha Fish",price:null,unit:"piece",description:"Sample catalogue item. Confirm size and current price before ordering."}])
          await docPut(db,"products",wid,{...p,kind:"product",active:true,sample:true});
        for(const f of [{q:"Where do you deliver?",a:"We deliver in Dhaka. Regular delivery is 1 day and special items can take 3 days."},{q:"Do you have a physical store?",a:"No physical store yet. Meat & Co. is online and delivery only."},{q:"How can I order?",a:"Tell me the item and quantity. I will confirm availability, price and delivery time."}])
          await docPut(db,"faqs",wid,{...f,sample:true});
        await docPut(db,"channels",wid,{type:"website",externalId:"meatnco.com",displayName:"Meat & Co. website chat (sample)",status:"connected",sample:true});
        const contact=await docPut(db,"contacts",wid,{name:"Sample customer",phone:"",email:"",channel:"Website",stage:"ordered",tags:["sample"],notes:[],sample:true});
        const conv=await docPut(db,"conversations",wid,{contactId:contact.id,name:"Sample customer",channel:"Website",status:"open",unread:0,aiPaused:false,lastMessage:"Do you deliver in Uttara?",lastFrom:"ai",lastMessageAt:nowIso(),sample:true});
        await docPut(db,"messages",wid,{conversationId:conv.id,from:"customer",text:"Do you deliver in Uttara?",delivery:"sent",sample:true});
        await docPut(db,"messages",wid,{conversationId:conv.id,from:"ai",by:"cloudflare",text:"Yes, we deliver in Uttara, Dhaka. Regular delivery is 1 day. What would you like to order?",delivery:"sent",sample:true});
        await docPut(db,"orders",wid,{reference:"SAMPLE-1001",contactId:contact.id,name:"Sample customer",phone:"",items:[{name:"Shonali Chicken",quantity:1,unitPrice:680}],summary:"1 x Shonali Chicken",total:680,currency:"BDT",paymentMethod:"Cash on delivery",paymentStatus:"unpaid",status:"pending",sample:true});
        made.push("Meat & Co. sample data");
      }
      let proRow=existing.find(w=>w.business_name==="Premier Pro Demo");
      if(!proRow){
        const w=await createWorkspace(db,{business:"Premier Pro Demo",mail:"pro-demo@climeam.com",industry:"ecommerce",zone:"Asia/Dhaka",planKey:"pro",status:"active",creditsLimit:2000,creditDays:30,trialDays:30});
        proRow={id:w.id,business_name:w.business_name}; made.push("Premier Pro Demo");
      }
      const pro=await getWorkspace(db,proRow.id);
      if(pro){
        pro.plan_key="pro"; pro.status="active";
        pro.data.sample=true; pro.data.currency="USD";
        pro.data.serviceOverrides=Object.fromEntries(SERVICE_KEYS.map(k=>[k,true]));
        pro.data.credits={...pro.data.credits,limit:2000};
        pro.data.agent={...pro.data.agent,name:"Premier Pro Demo",greeting:"Hello, welcome to Premier Pro Demo. How can we help?",about:"Sample Pro workspace with every Climeam access enabled for testing."};
        pro.data.widget={...pro.data.widget,enabled:true,title:"Premier Pro Demo"};
        await saveWorkspace(db,pro);
      }
      if(!existing.some(w=>w.business_name==="Pilot Test Clinic")){
        await createWorkspace(db,{business:"Pilot Test Clinic",mail:"clinic@example.com",industry:"clinic",zone:"Australia/Sydney"});
        made.push("Pilot Test Clinic");
      }
      await settingPut(db,"samples_seeded_v1",{at:nowIso(),made});
      await audit(db,ctx,"seed_workspaces",null,{made});
      return made;
    }
    const zoneOf=(z)=>{ try{ new Intl.DateTimeFormat("en",{timeZone:z||"UTC"}); return z||"UTC"; }catch{ return "UTC"; } };
    const industryOf=(i)=>["clinic","restaurant","salon","automobile","ecommerce","other"].includes(i)?i:"other";
    if(path==="/api/auth/register"&&method==="POST"){
      if(env.ALLOW_SIGNUP==="false") err(403,"signup_closed","New sign-ups are closed. Ask Climeam for an invite.");
      const mail=emailOf(body.email),pw=text(body.password,1,128,"password"),name=text(body.name,1,100,"name"),business=text(body.businessName,2,100,"businessName");
      if(!body.acceptTerms) err(400,"terms_required","Please accept the terms and privacy policy.",{acceptTerms:"Please accept."});
      checkPassword(pw,mail);
      const attemptId=await attempt(db,"register",mail,ip);
      const {userId,workspaceId}=await makeAccount({mail,pw,name,business,industry:industryOf(body.industry),zone:zoneOf(body.timezone)});
      await succeeded(db,attemptId);
      const token=await startSession(db,req,userId,workspaceId);
      return json({ok:true,workspaceId,...await mePayload(db,userId,token,workspaceId)},201,{"Set-Cookie":cookieHeader(token)});
    }
    if(path==="/api/auth/trial"&&method==="POST"){
      if(body.website) return json({ok:true,emailed:false});
      const mail=emailOf(body.email),name=text(body.name,1,100,"name"),business=text(body.businessName,2,100,"businessName");
      if(!body.acceptTerms) err(400,"terms_required","Please accept the terms and privacy policy.",{acceptTerms:"Please accept."});
      const attemptId=await attempt(db,"trial",mail,ip);
      const tempPw="Tmp-"+uid().slice(0,12)+"!9";
      const {workspaceId}=await makeAccount({mail,pw:tempPw,name,business,industry:industryOf(body.industry),zone:zoneOf(body.timezone),temp:true});
      await succeeded(db,attemptId);
      return json({ok:true,emailed:false,workspaceId,message:"Trial created. Email service is not connected yet, so Climeam will send login details by hand."},201);
    }
    if(path==="/api/auth/login"&&method==="POST"){
      const mail=emailOf(body.email),pw=text(body.password,1,128,"password");
      const attemptId=await attempt(db,"login",mail,ip);
      const u=await one(db,"SELECT * FROM users WHERE email=? COLLATE NOCASE",mail);
      const ok=await verifyPassword(u?.password_hash,pw);
      if(!ok||!u||u.disabled_at) err(401,"wrong_login","The email or password is not correct.");
      const mem=await one(db,"SELECT workspace_id FROM members WHERE user_id=? ORDER BY created_at LIMIT 1",u.id);
      await succeeded(db,attemptId);
      const token=await startSession(db,req,u.id,mem?.workspace_id||null);
      const mfaPending=Boolean(u.mfa_enabled_at);
      if(mfaPending) await run(db,"UPDATE sessions SET mfa_pending=1 WHERE token_hash=?",await sha256hex(token));
      await run(db,"UPDATE users SET last_login_at=? WHERE id=?",nowIso(),u.id);
      await audit(db,{user:{id:u.id}},"login");
      return json({ok:true,mfaRequired:mfaPending,...(mfaPending?{sessionToken:token}:await mePayload(db,u.id,token,mem?.workspace_id||null))},200,{"Set-Cookie":cookieHeader(token)});
    }
    if(path==="/api/admin/open"&&method==="POST"){
      // Owner direction 2027-01-01: no password work in the admin panel.
      // Opening /admin creates an owner admin session with no password,
      // code or token. WARNING: anyone who has the admin link can open
      // the full company dashboard and every customer workspace. Client
      // accounts are unchanged and still need their own password.
      const mail="saad@climeam.com", name="Abdullah Al Muttaki Saad";
      // v0.8.8 fast open: one combined read (owner id + seeded flag + first
      // workspace), skip seeding once done, session+audit in parallel.
      // Before: ~12 sequential D1 round trips = 3.3s live, overview stuck.
      const probe=await one(db,"SELECT (SELECT id FROM users WHERE email=? COLLATE NOCASE) AS uid,(SELECT data FROM settings WHERE key='samples_seeded_v1') AS seeded,(SELECT workspace_id FROM members WHERE user_id=(SELECT id FROM users WHERE email=? COLLATE NOCASE) ORDER BY created_at LIMIT 1) AS wid",mail,mail);
      const userId=probe?.uid||uid();
      if(probe?.uid) await run(db,"UPDATE users SET full_name=?,is_company_admin=1,mfa_secret=NULL,mfa_enabled_at=NULL,disabled_at=NULL,last_login_at=?,updated_at=? WHERE id=?",name,nowIso(),nowIso(),userId);
      else await run(db,"INSERT INTO users(id,email,password_hash,full_name,is_company_admin,preferences,created_at,updated_at,last_login_at) VALUES(?,?,NULL,?,1,?,?,?,?)",
        userId,mail,name,JSON.stringify({language:"en",palette:"beam",colorMode:"light",timezone:"Asia/Dhaka",notifications:{}}),nowIso(),nowIso(),nowIso());
      const made=probe?.seeded?[]:await seedWorkspaces({user:{id:userId}});
      const wid=probe?.wid||(await one(db,"SELECT workspace_id FROM members WHERE user_id=? ORDER BY created_at LIMIT 1",userId))?.workspace_id||null;
      const [token]=await Promise.all([startSession(db,req,userId,wid),audit(db,{user:{id:userId}},"company_admin_opened_no_password",null,{ip:ip||null})]);
      const mem={workspace_id:wid};
      return json({ok:true,adminNoPassword:true,warning:"Admin password is off. Anyone with this link can open the admin panel.",seeded:made,...await mePayload(db,userId,token,mem?.workspace_id||null)},200,{"Set-Cookie":cookieHeader(token)});
    }
    if(path==="/api/admin/bootstrap/status"&&method==="GET"){
      const [n,owner]=await Promise.all([
        one(db,"SELECT COUNT(*) AS n FROM users WHERE is_company_admin=1"),
        one(db,"SELECT id,is_company_admin FROM users WHERE email=? COLLATE NOCASE","saad@climeam.com")]);
      return json({ok:true,adminExists:(n?.n||0)>0,ownerExists:Boolean(owner),ownerIsAdmin:Boolean(owner?.is_company_admin),setupReady:(n?.n||0)===0,tokenRequired:false,passwordRequired:false,adminNoPassword:true,recoveryEnabled:ownerRecoveryEnabled(env),adminEmail:"saad@climeam.com",adminUrl:(env.APP_BASE_URL||"https://climeamai.meatnco.com")+"/admin"});
    }
    if(path==="/api/admin/recover"&&method==="POST"){
      // Owner password recovery without any token burden on the owner.
      // This route is OFF unless whoever controls the Cloudflare account
      // (proof of ownership) temporarily sets OWNER_RECOVERY_SECRET there.
      // The owner never sees or types that secret: Muse sets it, fills the
      // recovery form with a generated password saved to the vault, then
      // deletes the secret and redeploys so recovery closes again.
      // With no secret set there is no unauthenticated reset at all.
      if(!ownerRecoveryEnabled(env)) err(404,"recovery_disabled","Owner recovery is not turned on. Ask Muse to reset the admin password for you.");
      const mail=emailOf(body.email),pw=text(body.password,1,128,"password"),code=text(body.recoveryCode,1,200,"recoveryCode");
      const name=text(body.name||"Abdullah Al Muttaki Saad",1,100,"name");
      if(mail!=="saad@climeam.com") err(403,"admin_email_only","Owner recovery is only for saad@climeam.com.",{email:"Use saad@climeam.com."});
      checkPassword(pw,mail);
      const attemptId=await attempt(db,"admin_recover",mail,ip);
      if(!await secretMatches(code,env.OWNER_RECOVERY_SECRET)) err(403,"recovery_code_wrong","That recovery code is not correct.");
      const existingUser=await one(db,"SELECT id FROM users WHERE email=? COLLATE NOCASE",mail);
      const userId=existingUser?.id||uid(), hash=await hashPassword(pw);
      if(existingUser) await run(db,"UPDATE users SET password_hash=?,full_name=?,is_company_admin=1,mfa_secret=NULL,mfa_enabled_at=NULL,temporary_password_until=NULL,disabled_at=NULL,password_changed_at=?,updated_at=? WHERE id=?",hash,name,nowIso(),nowIso(),userId);
      else await run(db,"INSERT INTO users(id,email,password_hash,full_name,is_company_admin,password_changed_at,preferences,created_at,updated_at) VALUES(?,?,?,?,1,?,?,?,?)",
        userId,mail,hash,name,nowIso(),JSON.stringify({language:"en",palette:"beam",colorMode:"light",timezone:"Asia/Dhaka",notifications:{}}),nowIso(),nowIso());
      await run(db,"DELETE FROM sessions WHERE user_id=?",userId);
      await run(db,"UPDATE links SET used_at=? WHERE user_id=? AND kind='password_reset' AND used_at IS NULL",nowIso(),userId);
      await succeeded(db,attemptId);
      await audit(db,{user:{id:userId}},"company_admin_recovered");
      const made=await seedWorkspaces({user:{id:userId}});
      const mem=await one(db,"SELECT workspace_id FROM members WHERE user_id=? ORDER BY created_at LIMIT 1",userId);
      const token=await startSession(db,req,userId,mem?.workspace_id||null);
      return json({ok:true,userId,adminEmail:mail,seeded:made,recoverySecretStillSet:true,...await mePayload(db,userId,token,mem?.workspace_id||null),next:"Admin password reset and signed in. Delete OWNER_RECOVERY_SECRET in Cloudflare and redeploy to close recovery."},200,{"Set-Cookie":cookieHeader(token)});
    }
    if(path==="/api/admin/bootstrap"&&method==="POST"){
      // No setup token (owner removed it 2026-12-31). Safety instead:
      // only the owner email, only while ZERO company admins exist, rate
      // limited, and the claim is one conditional write so two requests
      // cannot both become admin. Once an admin exists this stays closed;
      // there is deliberately no unauthenticated password reset here.
      const mail=emailOf(body.email),pw=text(body.password,1,128,"password"),name=text(body.name,1,100,"name");
      if(mail!=="saad@climeam.com") err(403,"admin_email_only","First admin must be saad@climeam.com.",{email:"Use saad@climeam.com."});
      checkPassword(pw,mail);
      const attemptId=await attempt(db,"admin_bootstrap",mail,ip);
      const existingUser=await one(db,"SELECT id FROM users WHERE email=? COLLATE NOCASE",mail);
      const userId=existingUser?.id||uid(), hash=await hashPassword(pw);
      let claim;
      if(existingUser) claim=await run(db,"UPDATE users SET password_hash=?,full_name=?,is_company_admin=1,mfa_secret=NULL,mfa_enabled_at=NULL,password_changed_at=?,disabled_at=NULL,temporary_password_until=NULL,updated_at=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM users WHERE is_company_admin=1)",hash,name,nowIso(),nowIso(),userId);
      else claim=await run(db,"INSERT INTO users(id,email,password_hash,full_name,is_company_admin,password_changed_at,preferences,created_at,updated_at) SELECT ?,?,?,?,1,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM users WHERE is_company_admin=1)",
        userId,mail,hash,name,nowIso(),JSON.stringify({language:"en",palette:"beam",colorMode:"light",timezone:"Asia/Dhaka",notifications:{}}),nowIso(),nowIso());
      if((claim?.meta?.changes||0)!==1) err(409,"admin_exists","A company admin already exists. Sign in with the admin password.");
      await succeeded(db,attemptId);
      await audit(db,{user:{id:userId}},"company_admin_created");
      const made=await seedWorkspaces({user:{id:userId}});
      // Return a live session in this same response. The old flow made the
      // browser log in again as a second step; if that step hit MFA state
      // or a stale session, the dashboard hung and the session was lost.
      const mem=await one(db,"SELECT workspace_id FROM members WHERE user_id=? ORDER BY created_at LIMIT 1",userId);
      const token=await startSession(db,req,userId,mem?.workspace_id||null);
      return json({ok:true,userId,seeded:made,next:"Admin created and signed in.",...await mePayload(db,userId,token,mem?.workspace_id||null)},201,{"Set-Cookie":cookieHeader(token)});
    }
    // one-time links (password reset / team invite)
    if(path==="/api/auth/link/check"&&method==="POST"){
      const tok=text(body.token,20,200,"token"),hash=await sha256hex(tok);
      const link=await one(db,"SELECT * FROM links WHERE token_hash=? AND used_at IS NULL AND expires_at>?",hash,nowIso());
      if(!link) err(404,"link_invalid","This link is not valid or has expired.");
      const w=link.workspace_id?await getWorkspace(db,link.workspace_id):null;
      const u=link.email?await one(db,"SELECT id FROM users WHERE email=? COLLATE NOCASE",link.email):null;
      return json({ok:true,kind:link.kind,email:link.email,workspace:w?.business_name||null,hasAccount:Boolean(u||link.user_id)});
    }
    if((path==="/api/auth/password-reset"||path==="/api/auth/link/use")&&method==="POST"){
      const tok=text(body.token,20,200,"token"),hash=await sha256hex(tok);
      const link=await one(db,"SELECT * FROM links WHERE token_hash=? AND used_at IS NULL AND expires_at>?",hash,nowIso());
      if(!link) err(404,"link_invalid","This link is not valid or has expired.");
      await run(db,"UPDATE links SET used_at=? WHERE id=?",nowIso(),link.id);
      if(link.kind==="password_reset"){
        const pw=text(body.newPassword||body.password,1,128,"password");
        const u=await one(db,"SELECT * FROM users WHERE id=?",link.user_id);
        if(!u) err(404,"user_not_found","Account not found.");
        checkPassword(pw,u.email);
        await run(db,"UPDATE users SET password_hash=?,password_changed_at=?,temporary_password_until=NULL,updated_at=? WHERE id=?",await hashPassword(pw),nowIso(),nowIso(),u.id);
        await run(db,"DELETE FROM sessions WHERE user_id=?",u.id);
        return json({ok:true,next:"sign_in"});
      }
      // team invite
      let u=link.email?await one(db,"SELECT * FROM users WHERE email=? COLLATE NOCASE",link.email):null;
      if(!u){
        const pw=text(body.password,1,128,"password"),name=text(body.name||link.email.split("@")[0],1,100,"name");
        checkPassword(pw,link.email);
        const userId=uid();
        await run(db,"INSERT INTO users(id,email,password_hash,full_name,password_changed_at,preferences,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
          userId,link.email,await hashPassword(pw),name,nowIso(),"{}",nowIso(),nowIso());
        u=await one(db,"SELECT * FROM users WHERE id=?",userId);
      }
      await run(db,"INSERT INTO members(id,workspace_id,user_id,role,created_at) VALUES(?,?,?,?,?) ON CONFLICT(workspace_id,user_id) DO UPDATE SET role=excluded.role",
        uid(),link.workspace_id,u.id,link.role||"agent",nowIso());
      const token=await startSession(db,req,u.id,link.workspace_id);
      return json({ok:true,sessionToken:token,workspaceId:link.workspace_id},200,{"Set-Cookie":cookieHeader(token)});
    }

    const ctx=await loadCtx(db,req);
    if(path==="/api/auth/me"&&method==="GET"){
      if(!ctx.user) return json({signedIn:false,mfaPending:false,signupOpen:env.ALLOW_SIGNUP!=="false"},200,sessionTokens(req).length?{"Set-Cookie":cookieHeader("",0)}:{});
      return json({signedIn:true,sessionToken:ctx.authToken,firstPassword:ctx.firstPassword||null,user:ctx.user,workspaces:ctx.memberships,workspaceId:ctx.workspaceId,role:ctx.role,visit:ctx.visit||null,adminNeedsMfa:false,preferences:ctx.preferences||null},200,{"Set-Cookie":cookieHeader(ctx.authToken)});
    }
    if(path==="/api/auth/first-password"&&method==="POST"){
      requireUser(ctx); const pw=text(body.password||body.newPassword,1,128,"password"); checkPassword(pw,ctx.user.email);
      await run(db,"UPDATE users SET password_hash=?,password_changed_at=?,temporary_password_until=NULL WHERE id=?",await hashPassword(pw),nowIso(),ctx.user.id);
      return json({ok:true});
    }
    if(path==="/api/auth/logout"&&method==="POST"){
      if(ctx.sessionId) await run(db,"DELETE FROM sessions WHERE id=?",ctx.sessionId);
      return json({ok:true},200,{"Set-Cookie":cookieHeader("",0)});
    }
    if(path==="/api/auth/workspace"&&method==="POST"){
      requireUser(ctx);
      if(!ctx.memberships.some(m=>m.id===body.workspaceId)) err(403,"workspace_access_denied","You are not a member of this workspace.");
      await run(db,"UPDATE sessions SET workspace_id=? WHERE id=?",body.workspaceId,ctx.sessionId);
      return json({ok:true});
    }
    if(path==="/api/workspace"&&method==="GET"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid);
      if(!w) err(404,"not_found","Workspace not found.");
      return json(await lightView(db,w));
    }
    if(path==="/api/workspace"&&method==="PATCH"){
      const wid=requireWorkspace(ctx,true); const name=text(body.businessName,1,100,"businessName");
      const w=await getWorkspace(db,wid); w.business_name=name; w.data.agent.name=name; await saveWorkspace(db,w);
      await audit(db,ctx,"workspace_renamed",wid);
      return json({ok:true});
    }

    // ---- account ----
    if(path==="/api/account/sessions"&&method==="GET"){
      requireUser(ctx);
      const rows=await all(db,"SELECT id,ip_address AS ip,user_agent AS userAgent,created_at AS createdAt,created_at AS lastSeenAt FROM sessions WHERE user_id=? AND expires_at>? ORDER BY created_at DESC",ctx.user.id,nowIso());
      return json({sessions:rows.map(s=>({...s,current:s.id===ctx.sessionId}))});
    }
    if(path==="/api/account/sessions/end-others"&&method==="POST"){
      requireUser(ctx); await run(db,"DELETE FROM sessions WHERE user_id=? AND id<>?",ctx.user.id,ctx.sessionId);
      await audit(db,ctx,"sessions_ended"); return json({ok:true});
    }
    const sessRoute=path.match(/^\/api\/account\/sessions\/([0-9a-f-]{36})$/i);
    if(sessRoute&&method==="DELETE"){
      requireUser(ctx); await run(db,"DELETE FROM sessions WHERE id=? AND user_id=? AND id<>?",sessRoute[1],ctx.user.id,ctx.sessionId);
      return json({ok:true});
    }
    if(path==="/api/account/profile"&&method==="PATCH"){
      requireUser(ctx); const name=text(body.name,1,100,"name");
      await run(db,"UPDATE users SET full_name=?,updated_at=? WHERE id=?",name,nowIso(),ctx.user.id);
      return json({ok:true});
    }
    if(path==="/api/account/preferences"&&method==="PATCH"){
      requireUser(ctx);
      const prefs={...(ctx.preferences||{}),...body,notifications:{...(ctx.preferences?.notifications||{}),...(body.notifications||{})}};
      await run(db,"UPDATE users SET preferences=? WHERE id=?",JSON.stringify(prefs),ctx.user.id);
      return json({ok:true,preferences:prefs});
    }
    if((path==="/api/account/password"||path==="/api/auth/password/change")&&method==="POST"){
      requireUser(ctx);
      const cur=text(body.currentPassword,1,128,"currentPassword"),pw=text(body.password||body.newPassword,1,128,"password");
      checkPassword(pw,ctx.user.email);
      const u=await one(db,"SELECT password_hash FROM users WHERE id=?",ctx.user.id);
      if(!await verifyPassword(u?.password_hash,cur)) err(401,"wrong_login","Current password is not correct.");
      await run(db,"UPDATE users SET password_hash=?,password_changed_at=? WHERE id=?",await hashPassword(pw),nowIso(),ctx.user.id);
      await run(db,"DELETE FROM sessions WHERE user_id=? AND id<>?",ctx.user.id,ctx.sessionId);
      await audit(db,ctx,"password_changed"); return json({ok:true});
    }
    // MFA TOTP
    const b32enc=(buf)=>{const A="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let bits=0,val=0,out="";for(const b of new Uint8Array(buf)){val=(val<<8)|b;bits+=8;while(bits>=5){out+=A[(val>>>(bits-5))&31];bits-=5;}}if(bits>0)out+=A[(val<<(5-bits))&31];return out;};
    const b32dec=(s)=>{const A="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let bits=0,val=0,out=[];for(const c of String(s).replace(/=+$/,"").toUpperCase()){const i=A.indexOf(c);if(i<0)continue;val=(val<<5)|i;bits+=5;if(bits>=8){out.push((val>>>(bits-8))&255);bits-=8;}}return new Uint8Array(out);};
    async function totpOk(secret,code){
      const clean=String(code||"").replace(/\s/g,""); if(!/^\d{6}$/.test(clean)) return false;
      const counter=Math.floor(Date.now()/30000);
      for(const off of [-1,0,1]){
        const buf=new ArrayBuffer(8); new DataView(buf).setBigUint64(0,BigInt(counter+off));
        const key=await crypto.subtle.importKey("raw",b32dec(secret),{name:"HMAC",hash:"SHA-1"},false,["sign"]);
        const mac=new Uint8Array(await crypto.subtle.sign("HMAC",key,buf));
        const o=mac[19]&15, bin=((mac[o]&127)<<24)|((mac[o+1]&255)<<16)|((mac[o+2]&255)<<8)|(mac[o+3]&255);
        if(String(bin%1000000).padStart(6,"0")===clean) return true;
      } return false;
    }
    if(path==="/api/account/mfa/start"&&method==="POST"){
      requireUser(ctx);
      const u=await one(db,"SELECT password_hash FROM users WHERE id=?",ctx.user.id);
      if(body.currentPassword&&!await verifyPassword(u?.password_hash,body.currentPassword)) err(401,"wrong_login","Current password is not correct.");
      const secret=b32enc(crypto.getRandomValues(new Uint8Array(20)));
      await run(db,"UPDATE users SET mfa_secret=? WHERE id=?",secret,ctx.user.id);
      return json({ok:true,secret,uri:`otpauth://totp/Climeam:${encodeURIComponent(ctx.user.email)}?secret=${secret}&issuer=Climeam`});
    }
    if(path==="/api/account/mfa/enable"&&method==="POST"){
      requireUser(ctx);
      const u=await one(db,"SELECT mfa_secret FROM users WHERE id=?",ctx.user.id);
      if(!u?.mfa_secret||!await totpOk(u.mfa_secret,body.code)) err(400,"invalid_code","Code is not correct.");
      await run(db,"UPDATE users SET mfa_enabled_at=? WHERE id=?",nowIso(),ctx.user.id);
      const codes=[];
      for(let i=0;i<8;i++){ const c=token32().slice(0,10).toUpperCase(); codes.push(c);
        await run(db,"INSERT INTO recovery_codes(id,user_id,code_hash) VALUES(?,?,?)",uid(),ctx.user.id,await sha256hex(c)); }
      await audit(db,ctx,"mfa_enabled"); return json({ok:true,recoveryCodes:codes});
    }
    if(path==="/api/account/mfa/disable"&&method==="POST"){
      requireUser(ctx);
      const u=await one(db,"SELECT password_hash,mfa_secret FROM users WHERE id=?",ctx.user.id);
      if(!await verifyPassword(u?.password_hash,body.currentPassword||"")) err(401,"wrong_login","Current password is not correct.");
      if(u.mfa_secret&&!await totpOk(u.mfa_secret,body.code)) err(400,"invalid_code","Code is not correct.");
      await run(db,"UPDATE users SET mfa_secret=NULL,mfa_enabled_at=NULL WHERE id=?",ctx.user.id);
      await audit(db,ctx,"mfa_disabled"); return json({ok:true});
    }
    if(path==="/api/auth/mfa/verify"&&method==="POST"){
      let token=null,s=null;
      for(const cand of sessionTokens(req)){ const row=await one(db,"SELECT * FROM sessions WHERE token_hash=? AND expires_at>?",await sha256hex(cand),nowIso()); if(row){ token=cand; s=row; break; } }
      if(!s) err(401,"sign_in_required","Please sign in.");
      const u=await one(db,"SELECT * FROM users WHERE id=?",s.user_id);
      let ok=u?.mfa_secret?await totpOk(u.mfa_secret,body.code):false;
      if(!ok&&body.code){
        const rc=await one(db,"SELECT id FROM recovery_codes WHERE user_id=? AND code_hash=? AND used_at IS NULL",u.id,await sha256hex(String(body.code).trim().toUpperCase()));
        if(rc){ ok=true; await run(db,"UPDATE recovery_codes SET used_at=? WHERE id=?",nowIso(),rc.id); }
      }
      if(!ok) err(400,"invalid_code","Code is not correct.");
      await run(db,"UPDATE sessions SET mfa_pending=0,mfa_verified_at=? WHERE id=?",nowIso(),s.id);
      return json({ok:true,sessionToken:token},200,{"Set-Cookie":cookieHeader(token)});
    }

    // ---- company admin ----
    async function adminCustomers(){
      // Batched: 3 queries total, not 7 per workspace. Same view shape.
      const [rows,people,docs]=await Promise.all([
        all(db,"SELECT * FROM workspaces ORDER BY created_at DESC LIMIT 500"),
        all(db,"SELECT m.workspace_id,u.id,u.full_name AS name,u.email,m.role,u.mfa_enabled_at FROM members m JOIN users u ON u.id=m.user_id"),
        all(db,"SELECT collection,workspace_id,data FROM docs WHERE collection IN ('billing_invoices','customer_invoices','erp_connections','support','emails') ORDER BY created_at DESC LIMIT 600"),
      ]);
      const byWs={}; for(const d of docs){ const k=d.workspace_id+"|"+d.collection; (byWs[k]=byWs[k]||[]).push(J(d.data,{})); }
      const ppl={}; for(const x of people){ (ppl[x.workspace_id]=ppl[x.workspace_id]||[]).push(x); }
      return rows.map(r=>{
        const w={...r,data:J(r.data,{})}, mine=(c,n)=>(byWs[w.id+"|"+c]||[]).slice(0,n);
        const binv=mine("billing_invoices",20),cinv=mine("customer_invoices",50),erp=mine("erp_connections",10),
          support=mine("support",10),emails=mine("emails",10),folks=ppl[w.id]||[];
        const open=binv.filter(i=>i.status==="open");
        return workspaceView(w,folks.length,{
          openInvoices:open.length,openAmount:open.reduce((n,i)=>n+Number(i.total||0),0),
          overdueInvoices:open.filter(i=>i.dueDate&&new Date(i.dueDate)<new Date()).length,
          ownInvoices:cinv.length,ownDue:cinv.filter(i=>["draft","sent","partially_paid"].includes(i.status)).reduce((n,i)=>n+Number(i.total||0)-Number(i.paidAmount||0),0),
          erp:erp.map(e=>({system:e.system,status:e.status,lastSyncAt:e.lastSyncAt||null,error:e.lastError||null})),
          tickets:support.filter(s=>s.status==="open").length,
          support:support.map(s=>({id:s.id,subject:s.subject,body:s.body,at:s.createdAt,status:s.status})),
          emails:emails.map(e=>({at:e.createdAt,kind:e.kind,to:e.to,status:e.status})),
          invoices:binv,invoicesAll:binv,
          people:folks.map(x=>({id:x.id,name:x.name,email:x.email,role:x.role,mfaEnabled:Boolean(x.mfa_enabled_at)})),
        });
      });
    }
    if((path==="/api/admin/dashboard"||path==="/api/admin/customers")&&method==="GET"){
      requireAdmin(ctx);
      const [customers,enquiries,auditRows]=await Promise.all([adminCustomers(),docList(db,"enquiries","",200),
        all(db,"SELECT a.action,a.detail,a.created_at AS at,u.full_name AS actor,w.business_name AS business FROM audit a LEFT JOIN users u ON u.id=a.actor_user_id LEFT JOIN workspaces w ON w.id=a.workspace_id ORDER BY a.created_at DESC LIMIT 50")]);
      const totals={customers:customers.length,
        mrrUsd:customers.reduce((n,c)=>n+(c.money?.revenue||0),0),
        cost:Math.round(customers.reduce((n,c)=>n+(c.money?.cost||0),0)*100)/100,
        profit:Math.round(customers.reduce((n,c)=>n+(c.money?.profit||0),0)*100)/100,
        openAmount:customers.reduce((n,c)=>n+(c.openAmount||0),0),
        trials:customers.filter(c=>c.workspace.status==="trial").length,
        aiCost:Math.round(customers.reduce((n,c)=>n+(c.aiCost||0),0)*100)/100};
      const alerts=customers.filter(c=>c.credits.remaining===0||c.overdueInvoices>0).map(c=>({
        level:c.overdueInvoices>0?"high":"medium",type:c.overdueInvoices>0?"overdue":"credits",
        businessName:c.workspace.businessName,workspaceId:c.workspace.id,
        text:c.overdueInvoices>0?"Invoice overdue":"Credits finished"}));
      return json({totals,customers,alerts,enquiries:enquiries.filter(e=>!e.handled).length,
        connected:{ai:aiConnected(env),aiProvider:aiProvider(env),email:emailReady(env),payment:Boolean(env.STRIPE_SECRET_KEY||env.PAYPAL_CLIENT_ID),meta:metaOauthReady(env),worker:nowIso()},
        auditLogs:auditRows.map(a=>({action:a.action,actor:a.actor,business:a.business,detail:J(a.detail,{}),at:a.at}))});
    }
    if(path==="/api/admin/seed"&&method==="POST"){
      requireAdmin(ctx);
      return json({ok:true,made:await seedWorkspaces(ctx)});
    }
    if(path==="/api/admin/settings"&&method==="GET"){
      requireAdmin(ctx);
      const [billing,payoneer,coupons,enquiries]=await Promise.all([
        settingGet(db,"billing",{fromName:"Climeam Billing",billingEmail:"billing@climeam.com",replyTo:"",paymentLink:"",currency:"USD",taxLabel:"VAT",taxRate:0,companyTaxId:"",fixedCostUsd:3,paymentFeePercent:5,companyAddress:"",footer:""}),
        settingGet(db,"payoneer",{on:false,link:""}),
        docList(db,"coupons","",100),docList(db,"enquiries","",100),
      ]);
      const supportAll=await docList(db,"support",undefined,100);
      const attemptsAll=await docList(db,"payment_attempts",undefined,100);
      const reported=[];
      for(const a of attemptsAll.filter(x=>x.provider==="payoneer"&&["reported","requested"].includes(x.status))){
        const inv=await docGet(db,"billing_invoices",a.invoiceId);
        reported.push({business:inv?.businessName||"",number:inv?.number||"",amount:inv?.total||0,currency:inv?.currency||"USD",status:a.status,reference:a.reference||"",email:inv?.billTo?.email||"",invoiceId:a.invoiceId});
      }
      return json({reported,coupons:coupons.map(c=>({code:c.code,percentOff:c.percentOff,active:c.active!==false})),
        enquiries:enquiries.map(e=>({id:e.id,name:e.name,email:e.email,business:e.business,message:e.message,at:e.createdAt,handled:Boolean(e.handled)})),
        support:supportAll.map(s=>({id:s.id,subject:s.subject,body:s.body,at:s.createdAt,status:s.status,business:s.businessName||""})),
        billing,payments:{stripe:env.STRIPE_SECRET_KEY?{hint:"server secret",live:true,server:true}:null,
          paypal:env.PAYPAL_CLIENT_ID?{hint:"server secret",live:true,webhook:false}:null,
          payoneer,webhooks:{stripe:base+"/webhooks/stripe",paypal:base+"/webhooks/paypal",events:{stripe:[],paypal:[]}}},
        connected:{email:emailReady(env),ai:aiConnected(env),aiProvider:aiProvider(env),meta:metaOauthReady(env)},
        schedule:{invoiceDaysBefore:7,reminderDaysBefore:3,retryDays:[1,3,6,10],graceDays:7},
        kinds:["invoice","reminder","receipt","failed","credit_low"],
        ai:{provider:aiProvider(env),model:aiModel(env),hint:env.AI?.run?"Cloudflare Workers AI connected by AI binding":env.GEMINI_API_KEY?"Gemini connected by server secret":null}});
    }
    if(path==="/api/admin/settings/billing"&&method==="PUT"){
      requireAdmin(ctx); await settingPut(db,"billing",body); await audit(db,ctx,"billing_settings_changed"); return json({ok:true});
    }
    if(path==="/api/admin/payments/payoneer"&&method==="PUT"){
      requireAdmin(ctx); await settingPut(db,"payoneer",{on:Boolean(body.on),link:optText(body.link,500)||""}); return json({ok:true});
    }
    if(/^\/api\/admin\/payments\/(stripe|paypal)$/.test(path)&&(method==="PUT"||method==="DELETE")){
      requireAdmin(ctx);
      return json({error:"not_connected",message:"Payment keys are saved only as Cloudflare server secrets, not in the database. Set STRIPE_SECRET_KEY or PAYPAL_CLIENT_ID in Cloudflare, then the adapter can be enabled."},501);
    }
    if(path==="/api/admin/ai-key"&&(method==="PUT"||method==="DELETE")){
      requireAdmin(ctx);
      return json({error:"not_connected",message:env.AI?.run?"Cloudflare Workers AI is connected by the AI binding. No API key is needed.":env.GEMINI_API_KEY?"Gemini is connected from Cloudflare server secret. Claude key saving is not connected yet.":"Add the Workers AI binding named AI in Cloudflare Pages settings, or set GEMINI_API_KEY as fallback."},501);
    }
    if(path==="/api/admin/test-email"&&method==="POST"){
      requireAdmin(ctx);
      const r=await sendEmail(env,{to:emailOf(body.email||ctx.user.email),subject:"Climeam test email",text:"Climeam email service is connected."});
      return r.sent?json({ok:true,sent:true}):json({error:"not_connected",message:"Email not sent: "+r.reason+". Set EMAIL_PROVIDER_API_KEY and EMAIL_FROM in Cloudflare and verify the sending domain."},501);
    }
    if(path==="/api/admin/coupons"&&method==="POST"){
      requireAdmin(ctx);
      const code=text(body.code,2,40,"code").toUpperCase(),percentOff=Math.min(90,Math.max(1,Number(body.percentOff)||0));
      if(!percentOff) err(400,"invalid_input","Check percentOff.",{percentOff:"Use 1 to 90."});
      const existing=(await docList(db,"coupons","",200)).find(c=>c.code===code);
      await docPut(db,"coupons","",{...(existing||{}),code,percentOff,active:true});
      return json({ok:true},201);
    }
    const couponRoute=path.match(/^\/api\/admin\/coupons\/(.+)$/);
    if(couponRoute&&method==="PUT"){
      requireAdmin(ctx);
      const code=decodeURIComponent(couponRoute[1]).toUpperCase();
      const c=(await docList(db,"coupons","",200)).find(x=>x.code===code);
      if(!c) err(404,"not_found","Coupon not found.");
      c.active=Boolean(body.active); await docPut(db,"coupons","",c); return json({ok:true});
    }
    const enqRoute=path.match(/^\/api\/admin\/enquiries\/([0-9a-f-]{36})$/i);
    if(enqRoute&&method==="PATCH"){
      requireAdmin(ctx); const e=await docGet(db,"enquiries",enqRoute[1],"");
      if(!e) err(404,"not_found","Enquiry not found.");
      e.handled=Boolean(body.handled); await docPut(db,"enquiries","",e); return json({ok:true});
    }
    const supRoute=path.match(/^\/api\/admin\/support\/([0-9a-f-]{36})$/i);
    if(supRoute&&method==="PATCH"){
      requireAdmin(ctx); const s=await docGet(db,"support",supRoute[1]);
      if(!s) err(404,"not_found","Support ticket not found.");
      s.status=body.status==="closed"?"closed":"open";
      const wid=(await one(db,"SELECT workspace_id FROM docs WHERE collection='support' AND id=?",s.id))?.workspace_id||"";
      await docPut(db,"support",wid,s); return json({ok:true});
    }
    if(path==="/api/admin/customize"&&method==="GET"){
      requireAdmin(ctx);
      const scope=url.searchParams.get("scope")==="client"?"client":"site";
      const key=scope==="client"?"customize_client_"+(url.searchParams.get("workspaceId")||ctx.workspaceId||""):"customize_site";
      const cur=await settingGet(db,key,{version:1,value:null,everybody:null,history:[]});
      return json(cur);
    }
    if(path==="/api/admin/customize"&&method==="PUT"){
      requireAdmin(ctx);
      const scope=body.scope==="client"?"client":"site";
      const key=scope==="client"?"customize_client_"+(body.workspaceId||ctx.workspaceId||""):"customize_site";
      const cur=await settingGet(db,key,{version:1,value:null,everybody:null,history:[]});
      if(body.version&&Number(body.version)!==Number(cur.version)) err(409,"version_conflict","Someone changed this. Reload and try again.");
      const next={version:(cur.version||1)+1,value:body.value??null,everybody:body.everybody??cur.everybody??null,
        history:[{id:uid(),at:nowIso(),by:ctx.user.email,value:cur.value},...(cur.history||[])].slice(0,20)};
      await settingPut(db,key,next); await audit(db,ctx,"customize_changed");
      return json({ok:true,version:next.version});
    }
    if(path==="/api/admin/customize/restore"&&method==="POST"){
      requireAdmin(ctx);
      const scope=body.scope==="client"?"client":"site";
      const key=scope==="client"?"customize_client_"+(body.workspaceId||ctx.workspaceId||""):"customize_site";
      const cur=await settingGet(db,key,{version:1,value:null,history:[]});
      const h=(cur.history||[]).find(x=>x.id===body.version||String(x.at)===String(body.version));
      if(h){ cur.value=h.value; cur.version=(cur.version||1)+1; await settingPut(db,key,cur); }
      return json({ok:true,version:cur.version});
    }
    const adminLang=path.match(/^\/api\/admin\/languages\/([a-z]{2})$/);
    if(adminLang&&method==="GET"){
      requireAdmin(ctx); return json({translations:await settingGet(db,"translations_"+adminLang[1],[])});
    }
    if(adminLang&&method==="PUT"){
      requireAdmin(ctx);
      const rows=await settingGet(db,"translations_"+adminLang[1],[]);
      const source=text(body.source,1,500,"source"),target=optText(body.target,1000);
      const next=rows.filter(r=>r.source!==source);
      if(target) next.push({source,target});
      await settingPut(db,"translations_"+adminLang[1],next); return json({ok:true});
    }
    if(path==="/api/admin/billing-email/settings"&&method==="GET"){
      requireAdmin(ctx);
      return json(await settingGet(db,"billing_email",{fromName:"Climeam Billing",fromEmail:"billing@climeam.com",templates:{}}));
    }
    if(path==="/api/admin/billing-email/settings"&&method==="PATCH"){
      requireAdmin(ctx);
      const cur=await settingGet(db,"billing_email",{});
      await settingPut(db,"billing_email",{...cur,...body}); return json({ok:true});
    }
    if(path==="/api/admin/billing-email/test"&&method==="POST"){
      requireAdmin(ctx);
      const r=await sendEmail(env,{to:emailOf(body.email||ctx.user.email),subject:"Climeam billing test email",text:"Climeam billing email service is connected."});
      return r.sent?json({ok:true,sent:true}):json({error:"not_connected",message:"Billing email not sent: "+r.reason+". Set EMAIL_PROVIDER_API_KEY and EMAIL_FROM in Cloudflare and verify the sending domain."},501);
    }
    async function makeResetLink(userId,email){
      const tok=token32();
      await run(db,"UPDATE links SET used_at=? WHERE user_id=? AND kind='password_reset' AND used_at IS NULL",nowIso(),userId);
      await run(db,"INSERT INTO links(id,kind,token_hash,user_id,email,expires_at,created_at) VALUES(?,?,?,?,?,?,?)",
        uid(),"password_reset",await sha256hex(tok),userId,email,addDays(0,1),nowIso());
      return base+"/#/reset/"+tok;
    }
    if(path==="/api/admin/password-reset-link"&&method==="POST"){
      requireAdmin(ctx); const mail=emailOf(body.email);
      const u=await one(db,"SELECT id,email FROM users WHERE email=? COLLATE NOCASE",mail);
      if(!u) err(404,"user_not_found","No account with this email.");
      return json({ok:true,link:await makeResetLink(u.id,u.email)});
    }
    const resetUser=path.match(/^\/api\/admin\/users\/([0-9a-f-]{36})\/password-reset-link$/i);
    if(resetUser&&method==="POST"){
      requireAdmin(ctx); const u=await one(db,"SELECT id,email FROM users WHERE id=?",resetUser[1]);
      if(!u) err(404,"user_not_found","Account not found.");
      return json({ok:true,link:await makeResetLink(u.id,u.email)});
    }
    if(path==="/api/admin/visit/end"&&method==="POST"){
      requireAdmin(ctx);
      const s=await one(db,"SELECT visit_workspace_id FROM sessions WHERE id=?",ctx.sessionId);
      await run(db,"UPDATE sessions SET visit_workspace_id=NULL,visit_until=NULL WHERE id=?",ctx.sessionId);
      return json({ok:true,workspaceId:s?.visit_workspace_id||ctx.workspaceId});
    }
    const adminInv=path.match(/^\/api\/admin\/invoices\/([0-9a-f-]{36})\/(paid|resend|void|refund)$/i);
    if(adminInv&&method==="POST"){
      requireAdmin(ctx);
      const inv=await docGet(db,"billing_invoices",adminInv[1]);
      if(!inv) err(404,"invoice_not_found","Invoice not found.");
      const wid=(await one(db,"SELECT workspace_id FROM docs WHERE collection='billing_invoices' AND id=?",inv.id))?.workspace_id||"";
      const action=adminInv[2];
      if(action==="paid"){
        inv.status="paid"; inv.paidAt=nowIso();
        const w=await getWorkspace(db,wid);
        if(w&&inv.kind==="subscription"&&inv.planKey&&PLANS[inv.planKey]){
          w.plan_key=inv.planKey; w.status="active";
          w.data.credits.limit=PLANS[inv.planKey].conversationsPerMonth; w.data.credits.used=0;
          w.data.credits.creditEndDate=addDays(0,30);
          w.data.subscription={status:"active",periodEnd:addDays(0,30),cancelAtPeriodEnd:false};
          await saveWorkspace(db,w);
        }
        if(w&&inv.kind==="credit_pack"){
          w.data.credits.limit=(w.data.credits.limit||0)+500*(inv.packs||1);
          await saveWorkspace(db,w);
        }
      }
      if(action==="void") inv.status="void";
      if(action==="refund"){ inv.status="refunded"; inv.refundNote=optText(body.note,300); }
      if(action==="resend"){
        await docPut(db,"emails",wid,{kind:"invoice",to:inv.billTo?.email||"",subject:"Invoice "+inv.number+" from Climeam",status:env.EMAIL_PROVIDER_API_KEY?"queued":"not_connected"});
      }
      await docPut(db,"billing_invoices",wid,inv);
      await audit(db,ctx,"admin_invoice_"+action,wid,{invoiceId:inv.id});
      return json({ok:true,invoice:inv});
    }
    const adminWs=path.match(/^\/api\/admin\/workspaces\/([0-9a-f-]{36})(?:\/([a-z-]+))?$/i);
    if(adminWs){
      requireAdmin(ctx);
      const w=await getWorkspace(db,adminWs[1]);
      if(!w) err(404,"not_found","Workspace not found.");
      const action=adminWs[2]||"";
      if(!action&&method==="GET") return json(await fullView(db,w));
      if(action==="visit"&&method==="POST"){
        await run(db,"UPDATE sessions SET visit_workspace_id=?,visit_until=?,workspace_id=? WHERE id=?",w.id,addDays(0,1/24),w.id,ctx.sessionId);
        await audit(db,ctx,"admin_visit_started",w.id,{reason:optText(body.reason,200)});
        return json({ok:true,workspaceId:w.id});
      }
      if(action==="credits"&&(method==="POST"||method==="PATCH")){
        if(body.addConversations) w.data.credits.limit=(w.data.credits.limit||0)+Math.round(Number(body.addConversations)||0);
        if(body.walletTopUpUsd) w.data.credits.walletUsd=Math.round(((w.data.credits.walletUsd||0)+Number(body.walletTopUpUsd))*100)/100;
        if(body.setUsed!==undefined) w.data.credits.used=Math.max(0,Math.round(Number(body.setUsed)||0));
        await saveWorkspace(db,w); await audit(db,ctx,"credits_changed",w.id,body);
        return json({ok:true,credits:workspaceView(w).credits});
      }
      if((action==="service-access"||action==="services")&&method==="PATCH"){
        w.data.serviceOverrides={...(w.data.serviceOverrides||{}),...(body.services||body||{})};
        await saveWorkspace(db,w); return json({ok:true});
      }
      if(action==="limits"&&method==="PATCH"){
        if("crmLevel" in body) w.data.crmOverride=body.crmLevel||null;
        if("teamSeats" in body) w.data.seatsOverride=body.teamSeats?Number(body.teamSeats):null;
        if(body.conversationLimit) w.data.credits.limit=Math.round(Number(body.conversationLimit));
        if(body.aiLimitUsd!==undefined) w.data.aiLimitUsd=Number(body.aiLimitUsd);
        if(body.note!==undefined) w.data.note=optText(body.note,500)||"";
        await saveWorkspace(db,w); return json({ok:true});
      }
      if(action==="plan"&&method==="PATCH"){
        if(!PLANS[body.planKey]) err(400,"invalid_input","Choose a plan.",{planKey:"Choose a plan."});
        w.plan_key=body.planKey; w.data.credits.limit=PLANS[body.planKey].conversationsPerMonth;
        await saveWorkspace(db,w); await audit(db,ctx,"plan_changed",w.id,{planKey:body.planKey});
        return json({ok:true});
      }
      if(action==="status"&&method==="PATCH"){
        if(!["trial","active","past_due","paused","cancelled"].includes(body.status)) err(400,"invalid_input","Check status.");
        w.status=body.status; await saveWorkspace(db,w); return json({ok:true});
      }
      if(action==="billing"&&method==="PATCH"){
        if("autoBilling" in body) w.data.billingProfile.autoBilling=Boolean(body.autoBilling);
        if("couponCode" in body) w.data.billingProfile.couponCode=body.couponCode||null;
        await saveWorkspace(db,w); return json({ok:true});
      }
      if(action==="details"&&method==="PATCH"){
        if(body.businessName) w.business_name=text(body.businessName,1,100,"businessName");
        if(body.industry) w.data.industry=body.industry;
        if(body.currency) w.data.currency=body.currency;
        if(body.timezone) w.data.timezone=zoneOf(body.timezone);
        await saveWorkspace(db,w); return json({ok:true});
      }
      if(action==="invoices"&&method==="POST"){
        const title=text(body.title||"Climeam service",1,160,"title"),amount=money(body.amount);
        const number=await nextRef(db,"platform","invoice","CLM");
        const inv=await docPut(db,"billing_invoices",w.id,{number,kind:"manual",businessName:w.business_name,
          items:[{name:title,quantity:1,unitPrice:amount,total:amount}],subtotal:amount,discount:0,taxLabel:"VAT",taxRate:0,taxAmount:0,
          total:amount,amount,currency:"USD",status:"open",issuedAt:nowIso(),dueDate:addDays(0,7),note:"",
          billTo:{companyName:w.data.billingProfile.companyName,email:w.data.billingProfile.billingEmail,address:w.data.billingProfile.address||"",taxId:w.data.billingProfile.taxId||""}});
        await audit(db,ctx,"admin_invoice_created",w.id,{invoiceId:inv.id,number});
        return json({ok:true,invoice:inv},201);
      }
      err(404,"not_found","Admin action not found.");
    }

    // ---- client dashboard / setup / pending ----
    const clientDash=path.match(/^\/api\/client\/workspaces\/([0-9a-f-]{36})\/dashboard$/i);
    if(clientDash&&method==="GET"){
      requireUser(ctx);
      const wid=clientDash[1];
      if(!ctx.memberships.some(m=>m.id===wid)&&!ctx.user.isCompanyAdmin&&ctx.visit?.workspaceId!==wid)
        err(403,"workspace_access_denied","You are not a member of this workspace.");
      const w=await getWorkspace(db,wid); if(!w) err(404,"not_found","Workspace not found.");
      const weekAgo=new Date(Date.now()-7*86400000).toISOString();
      const [view,agg,custom]=await Promise.all([lightView(db,w),
        one(db,`SELECT
          SUM(CASE WHEN collection='conversations' AND json_extract(data,'$.status')='open' THEN 1 ELSE 0 END) AS inbox_waiting,
          SUM(CASE WHEN collection='conversations' AND json_extract(data,'$.status')='needs_human' THEN 1 ELSE 0 END) AS needs_human,
          SUM(CASE WHEN collection='bookings' AND COALESCE(json_extract(data,'$.startsAt'),created_at)>? THEN 1 ELSE 0 END) AS bookings_week,
          SUM(CASE WHEN collection='orders' AND json_extract(data,'$.status') IN ('pending','confirmed') THEN 1 ELSE 0 END) AS open_orders,
          SUM(CASE WHEN collection='customer_invoices' AND json_extract(data,'$.status') IN ('sent','partially_paid','draft') THEN 1 ELSE 0 END) AS unpaid_inv,
          SUM(CASE WHEN collection='contacts' THEN 1 ELSE 0 END) AS contacts
          FROM docs WHERE workspace_id=?`,weekAgo,wid),
        settingGet(db,"customize_client_"+wid,null)]);
      view.counts={inboxWaiting:agg?.inbox_waiting||0,needsHuman:agg?.needs_human||0,bookingsWeek:agg?.bookings_week||0,
        openOrders:agg?.open_orders||0,unpaidInvoices:agg?.unpaid_inv||0,contacts:agg?.contacts||0};
      if(custom?.value) view.custom=custom.value;
      return json(view);
    }
    // One-request home bundle: me + dashboard + pending + setup + inbox, server-parallel.
    if(path==="/api/client/home"&&method==="GET"){
      requireUser(ctx);
      const wid=requireWorkspace(ctx);
      const sub=(p)=>handle(new Request(new URL(p,req.url),{method:"GET",headers:req.headers}),env)
        .then(async r=>{ const d=await r.json().catch(()=>null); return r.ok?d:null; }).catch(()=>null);
      const [dashboard,pending,setup,inbox]=await Promise.all([
        sub("/api/client/workspaces/"+wid+"/dashboard"),sub("/api/pending"),sub("/api/setup"),sub("/api/inbox/conversations")]);
      return json({me:{signedIn:true,firstPassword:ctx.firstPassword||null,user:ctx.user,workspaces:ctx.memberships,
        workspaceId:ctx.workspaceId,role:ctx.role,visit:ctx.visit||null,adminNeedsMfa:false,preferences:ctx.preferences||null},
        dashboard,pending,setup,inbox});
    }
    if(path==="/api/pending"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const [convs,orders,cinv,tasks,channels,erp,msgs,bookings]=await Promise.all([
        docList(db,"conversations",wid,200),docList(db,"orders",wid,200),docList(db,"customer_invoices",wid,200),
        docList(db,"tasks",wid,200),docList(db,"channels",wid,20),docList(db,"erp_connections",wid,20),
        docList(db,"messages",wid,300),docList(db,"bookings",wid,200)]);
      const contacts=await docList(db,"contacts",wid,500);
      const nameOf=(id)=>contacts.find(c=>c.id===id)?.name||"Customer";
      const today=new Date().toISOString().slice(0,10);
      const pack=(items)=>({total:items.length,items:items.slice(0,20)});
      return json({
        chats:pack(convs.filter(c=>c.status==="needs_human").map(c=>({id:c.id,name:nameOf(c.contactId),channel:c.channel,reason:"needs_human",text:"",at:c.lastMessageAt||c.createdAt}))),
        unsent:pack(msgs.filter(m=>m.delivery==="not_connected").map(m=>({id:m.id,name:"",channel:"",reason:"not_sent",text:m.text,at:m.createdAt}))),
        orders:pack(orders.filter(o=>o.status==="pending").map(o=>({id:o.id,reference:o.reference,name:o.name,total:o.total,currency:o.currency,at:o.createdAt}))),
        invoices:pack(cinv.filter(i=>["sent","partially_paid"].includes(i.status)).map(i=>({id:i.id,number:i.number,name:i.customerName,due:i.dueDate,currency:i.currency,at:i.createdAt}))),
        tasks:pack(tasks.filter(t=>t.status==="open").map(t=>({id:t.id,title:t.title,at:t.dueAt||t.createdAt}))),
        links:pack([...channels.filter(c=>c.status!=="connected").map(c=>({id:c.id,kind:"channel",at:c.createdAt})),
                    ...erp.filter(e=>e.status!=="connected").map(e=>({id:e.id,kind:"erp",at:e.createdAt}))]),
        today:{aiReplies:msgs.filter(m=>m.from==="ai"&&String(m.createdAt).startsWith(today)).length,
          teamReplies:msgs.filter(m=>m.from==="human"&&String(m.createdAt).startsWith(today)).length,
          bookings:bookings.filter(b=>String(b.startsAt||"").startsWith(today)).map(b=>({id:b.id,name:b.name,service:b.service,startsAt:b.startsAt}))},
      });
    }
    if(path==="/api/setup"&&method==="GET"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid);
      const view=await lightView(db,w);
      const [products,faqs]=await Promise.all([docList(db,"products",wid,200),docList(db,"faqs",wid,200)]);
      const agent={...w.data.agent,products:products.map(p=>({id:p.id,name:p.name,kind:p.kind||"product",price:p.price??null,unit:p.unit||"",durationMinutes:p.durationMinutes||null,description:p.description||"",active:p.active!==false})),
        faqs:faqs.map(f=>({id:f.id,q:f.q,a:f.a}))};
      const marks=w.data.onboarding||{};
      const onboarding=[["business",Boolean(w.data.agent.about)],["products",products.length>0],["faqs",faqs.length>0],
        ["widget",Boolean(w.data.widget.enabled)],["channel",false]]
        .map(([item,auto])=>({item,done:Boolean(marks[item]||auto),auto}));
      return json({...view,agent,widget:w.data.widget,appUrl:base,onboarding,
        ai:{provider:aiProvider(env),model:aiModel(env)||CF_AI_MODEL,limitUsd:w.data.aiLimitUsd??10,spentUsd:w.data.ai?.spentUsd||0,
          inputTokens:w.data.ai?.inputTokens||0,outputTokens:w.data.ai?.outputTokens||0,calls:w.data.ai?.calls||0,
          useOwnKey:false,ownKeyHint:null,connected:aiConnected(env),
          models:[{key:CF_AI_MODEL,name:"Cloudflare Workers AI - Llama 3.1 8B Fast"},{key:"gemini-3.1-flash-lite",name:"Gemini Flash Lite (fallback)"}]}});
    }
    if(path==="/api/setup/agent"&&method==="PUT"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const w=await getWorkspace(db,wid);
      if("autoReply" in body) w.data.autoReply=Boolean(body.autoReply);
      if(body.model) w.data.ai={...(w.data.ai||{}),model:body.model};
      if(body.monthlyLimitUsd!==undefined) w.data.aiLimitUsd=Number(body.monthlyLimitUsd);
      const fields=["name","industry","currency","timezone","agentName","tone","greeting","about","address","phone","delivery","deliveryFee","freeDeliveryOver","payment","extraRules","handoverRule","healthRules","hours","slotMinutes","slotCapacity"];
      for(const f of fields) if(f in body) w.data.agent[f]=body[f];
      if(body.name) w.business_name=body.name;
      if(body.currency) w.data.currency=body.currency;
      if(body.timezone) w.data.timezone=zoneOf(body.timezone);
      if(body.industry) w.data.industry=body.industry;
      await saveWorkspace(db,w); await audit(db,ctx,"agent_setup_changed",wid);
      return json({ok:true});
    }
    if(path==="/api/setup/onboarding"&&method==="PUT"){
      const wid=requireWorkspace(ctx,true); const w=await getWorkspace(db,wid);
      w.data.onboarding={...(w.data.onboarding||{}),[body.item]:Boolean(body.done)};
      await saveWorkspace(db,w); return json({ok:true});
    }
    if(path==="/api/setup/products"&&method==="POST"){
      const wid=requireWorkspace(ctx,true);
      const p=await docPut(db,"products",wid,{name:text(body.name,1,160,"name"),kind:body.kind==="service"?"service":"product",
        price:body.price===null||body.price===undefined?null:money(body.price,"price"),unit:optText(body.unit,40)||"",
        durationMinutes:body.durationMinutes?Number(body.durationMinutes):null,description:optText(body.description,1000)||"",active:true});
      return json({ok:true,product:p},201);
    }
    if(path==="/api/setup/products/import"&&method==="POST"){
      const wid=requireWorkspace(ctx,true);
      const items=Array.isArray(body.items)?body.items.slice(0,500):[];
      const existing=await docList(db,"products",wid,1000); let added=0,changed=0;
      for(const it of items){ if(!it.name) continue;
        const found=existing.find(p=>p.name.toLowerCase()===String(it.name).toLowerCase());
        await docPut(db,"products",wid,{...(found||{}),name:String(it.name).slice(0,160),kind:it.kind==="service"?"service":"product",
          price:it.price===undefined?null:Number(it.price),unit:it.unit||"",description:it.description||"",active:true});
        found?changed++:added++;
      }
      return json({ok:true,added,changed});
    }
    const prodRoute=path.match(/^\/api\/setup\/products\/([0-9a-f-]{36})$/i);
    if(prodRoute&&method==="PATCH"){
      const wid=requireWorkspace(ctx,true); const p=await docGet(db,"products",prodRoute[1],wid);
      if(!p) err(404,"not_found","Product not found.");
      Object.assign(p,body); p.id=prodRoute[1]; await docPut(db,"products",wid,p); return json({ok:true,product:p});
    }
    if(prodRoute&&method==="DELETE"){
      const wid=requireWorkspace(ctx,true); await docDel(db,"products",prodRoute[1],wid); return json({ok:true});
    }
    if(path==="/api/setup/faqs"&&method==="POST"){
      const wid=requireWorkspace(ctx,true);
      const f=await docPut(db,"faqs",wid,{q:text(body.q||body.question,1,500,"q"),a:text(body.a||body.answer,1,2000,"a")});
      return json({ok:true,faq:f},201);
    }
    const faqRoute=path.match(/^\/api\/setup\/faqs\/([0-9a-f-]{36})$/i);
    if(faqRoute&&method==="DELETE"){
      const wid=requireWorkspace(ctx,true); await docDel(db,"faqs",faqRoute[1],wid); return json({ok:true});
    }
    if(path==="/api/setup/ai-key"&&(method==="PUT"||method==="DELETE")){
      requireWorkspace(ctx,true);
      return json({ok:true,connected:aiConnected(env),provider:aiProvider(env),model:aiModel(env),
        message:env.AI?.run?"Cloudflare Workers AI is connected by the AI binding. No key was saved in browser.":env.GEMINI_API_KEY?"Gemini fallback is connected by Climeam server secret. No key was saved in browser.":"Workers AI binding is not set yet. Rule based replies are working."});
    }
    if(path==="/api/setup/widget"&&method==="PUT"){
      const wid=requireWorkspace(ctx,true); const w=await getWorkspace(db,wid);
      if("enabled" in body) w.data.widget.enabled=Boolean(body.enabled);
      if("allowedOrigins" in body) w.data.widget.allowedOrigins=normalizeAllowedOrigins(body.allowedOrigins);
      if(body.title) w.data.widget.title=body.title;
      if(body.colour) w.data.widget.colour=body.colour;
      await saveWorkspace(db,w); return json({ok:true,widget:w.data.widget});
    }
    if(path==="/api/ai/test-reply"&&method==="POST"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid);
      const msg=text(body.message,1,4000,"message");
      const history=(Array.isArray(body.history)?body.history:[]).map(h=>({from:h.from,text:h.text}));
      const startedAt=Date.now(), plannedDelayMs=botDelayMs(env);
      const out=await aiReply(env,db,w,msg,history);
      await waitHumanDelay(env,startedAt,plannedDelayMs);
      return json({ok:true,reply:{text:out.reply,state:body.state||null,by:["cloudflare","gemini"].includes(out.decision)?"ai":"rules",provider:out.provider||out.decision,model:out.model||null,
        delayMs:plannedDelayMs,language:out.language||detectLanguage(msg),
        warning:out.needsHuman?"Needs team help":undefined},decision:out.decision,needsHuman:out.needsHuman,delayMs:plannedDelayMs});
    }

    // ---- billing ----
    async function billingData(wid){
      const w=await getWorkspace(db,wid); const view=await lightView(db,w);
      const [invoices,wallet,emails,attempts,payoneer,billingCfg,coupons]=await Promise.all([
        docList(db,"billing_invoices",wid,100),docList(db,"wallet",wid,50),docList(db,"emails",wid,50),
        docList(db,"payment_attempts",wid,100),settingGet(db,"payoneer",{on:false,link:""}),
        settingGet(db,"billing",{}),docList(db,"coupons","",100)]);
      const started={}; attempts.filter(a=>a.provider==="payoneer").forEach(a=>{ if(!started[a.invoiceId]) started[a.invoiceId]=a.status; });
      const prof=w.data.billingProfile||{};
      const coupon=coupons.find(c=>c.code===prof.couponCode&&c.active!==false);
      return {...view,gateway:false,methods:payoneer.on?["payoneer"]:[],started,payoneerLink:payoneer.link||"",
        testMode:false,emailConnected:Boolean(env.EMAIL_PROVIDER_API_KEY),
        currency:billingCfg.currency||"USD",taxLabel:billingCfg.taxLabel||"VAT",taxRate:Number(billingCfg.taxRate||0),
        profile:{companyName:prof.companyName||w.business_name,billingEmail:prof.billingEmail||ctx.user.email,
          sendTo:prof.billingEmail||ctx.user.email,address:prof.address||"",taxId:prof.taxId||"",
          autoBilling:prof.autoBilling!==false,autoTopUp:Boolean(prof.autoTopUp),topUpMaxPacks:prof.topUpMaxPacks||1,
          coupon:coupon?{code:coupon.code,percentOff:coupon.percentOff}:null},
        invoices,wallet:wallet.map(x=>({reference:x.reference,type:x.type,amount:x.amount,at:x.createdAt})),
        emails:emails.map(e=>({at:e.createdAt,kind:e.kind,to:e.to,subject:e.subject,status:e.status}))};
    }
    if(path==="/api/billing/email-settings"&&method==="GET"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid); const p=w.data.billingProfile||{};
      return json({companyName:p.companyName,billingEmail:p.billingEmail,address:p.address||"",taxId:p.taxId||"",autoBilling:p.autoBilling!==false,autoTopUp:Boolean(p.autoTopUp),emailConnected:Boolean(env.EMAIL_PROVIDER_API_KEY)});
    }
    if(path==="/api/billing"||path.startsWith("/api/billing/")){
      const wid=requireWorkspace(ctx);
      if(!["owner","admin"].includes(ctx.role)) err(403,"not_allowed","Only an owner or admin can open Billing.");
      const w=await getWorkspace(db,wid);
      if(path==="/api/billing"&&method==="GET") return json(await billingData(wid));
      if(path==="/api/billing/profile"&&method==="PUT"){
        const p=w.data.billingProfile||{};
        p.companyName=optText(body.companyName,160)||p.companyName;
        if(body.billingEmail) p.billingEmail=emailOf(body.billingEmail);
        p.sendTo=p.billingEmail;
        if("address" in body) p.address=optText(body.address,500)||"";
        if("taxId" in body) p.taxId=optText(body.taxId,100)||"";
        if(body.topUpMaxPacks) p.topUpMaxPacks=Math.min(20,Math.max(1,Math.round(Number(body.topUpMaxPacks))));
        if("autoTopUp" in body) p.autoTopUp=Boolean(body.autoTopUp);
        if("autoBilling" in body) p.autoBilling=Boolean(body.autoBilling);
        w.data.billingProfile=p; await saveWorkspace(db,w);
        await audit(db,ctx,"billing_profile_changed",wid);
        return json({ok:true,profile:(await billingData(wid)).profile});
      }
      async function makeInvoice(kind,name,unitPrice,quantity,planKey){
        const cfg=await settingGet(db,"billing",{});
        const coupons=await docList(db,"coupons","",100);
        const coupon=coupons.find(c=>c.code===w.data.billingProfile.couponCode&&c.active!==false);
        const subtotal=Math.round(unitPrice*quantity*100)/100;
        const discount=Math.round(subtotal*Number(coupon?.percentOff||0))/100;
        const taxRate=Number(cfg.taxRate||0),taxAmount=Math.round((subtotal-discount)*taxRate)/100;
        const total=Math.round((subtotal-discount+taxAmount)*100)/100;
        const number=await nextRef(db,"platform","invoice","CLM");
        const inv=await docPut(db,"billing_invoices",wid,{number,kind,planKey:planKey||null,packs:kind==="credit_pack"?quantity:null,
          businessName:w.business_name,items:[{name,quantity,unitPrice,total:subtotal}],subtotal,discount,
          taxLabel:cfg.taxLabel||"VAT",taxRate,taxAmount,total,amount:total,currency:cfg.currency||"USD",
          status:"open",issuedAt:nowIso(),dueDate:addDays(0,7),note:kind==="credit_pack"?quantity*500+" conversations":name,
          billTo:{companyName:w.data.billingProfile.companyName,email:w.data.billingProfile.billingEmail,address:w.data.billingProfile.address||"",taxId:w.data.billingProfile.taxId||""}});
        await docPut(db,"emails",wid,{kind:"invoice",to:w.data.billingProfile.billingEmail||ctx.user.email,
          subject:"Invoice "+number+" from Climeam",status:env.EMAIL_PROVIDER_API_KEY?"queued":"not_connected"});
        await audit(db,ctx,kind==="credit_pack"?"credit_pack_ordered":"plan_ordered",wid,{invoiceId:inv.id,number,amount:total});
        return inv;
      }
      if(path==="/api/billing/plan"&&method==="POST"){
        if(!PLANS[body.planKey]) err(400,"invalid_input","Choose a plan.",{planKey:"Choose a plan."});
        const invoice=await makeInvoice("subscription",PLANS[body.planKey].name+" plan, 1 month",PLANS[body.planKey].priceUsdMonthly,1,body.planKey);
        return json({ok:true,invoice,gateway:false,message:"Invoice created. The plan starts when payment is confirmed by Climeam."});
      }
      if(path==="/api/billing/pack"&&method==="POST"){
        const packs=Math.round(Number(body.packs));
        if(!Number.isInteger(packs)||packs<1||packs>20) err(400,"invalid_input","Choose 1 to 20 packs.",{packs:"Choose 1 to 20 packs."});
        const invoice=await makeInvoice("credit_pack","Credit pack, "+500*packs+" conversations",19,packs,null);
        return json({ok:true,invoice,gateway:false,message:"Invoice created. Credits start when payment is confirmed by Climeam."});
      }
      if((path==="/api/billing/cancel"||path==="/api/billing/resume")&&method==="POST"){
        const cancel=path.endsWith("cancel");
        w.data.subscription.cancelAtPeriodEnd=cancel; await saveWorkspace(db,w);
        await audit(db,ctx,cancel?"plan_cancelled":"plan_resumed",wid);
        return json({ok:true,cancelAtPeriodEnd:cancel,endsAt:w.data.subscription.periodEnd});
      }
      if(path==="/api/billing/checkout"&&method==="POST")
        return json({error:"not_connected",message:"Online card/PayPal payment is not connected yet. Climeam confirms payment by hand. Write to support for payment details."},501);
      if(path==="/api/billing/payoneer"&&method==="POST"){
        const inv=await docGet(db,"billing_invoices",String(body.invoiceId||""),wid);
        if(!inv) err(404,"invoice_not_found","Invoice not found.");
        if(inv.status!=="open") err(409,"invoice_closed","This invoice is closed.");
        const reference=optText(body.reference,100);
        await docPut(db,"payment_attempts",wid,{invoiceId:inv.id,provider:"payoneer",reference,status:reference?"reported":"requested"});
        await audit(db,ctx,reference?"payoneer_reported":"payoneer_requested",wid,{invoiceId:inv.id});
        return json({ok:true,status:reference?"reported":"requested",message:"Thank you. The team checks it."});
      }
      if(path==="/api/billing/invoices"&&method==="GET"){
        const invoices=await docList(db,"billing_invoices",wid,50);
        return json({invoices});
      }
      const pdfMatch=path.match(/^\/api\/billing\/invoices\/([0-9a-f-]{36})\/pdf$/i);
      if(pdfMatch&&method==="GET"){
        const inv=await docGet(db,"billing_invoices",pdfMatch[1],wid);
        if(!inv) err(404,"invoice_not_found","Invoice not found.");
        const html=`<!doctype html><title>${esc(inv.number)}</title><style>body{font-family:Arial,sans-serif;margin:40px;color:#101A22}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:10px;text-align:left}.r{text-align:right}</style><h1>Climeam Billing</h1><h2>Invoice ${esc(inv.number)}</h2><p>Status: ${esc(inv.status)}<br>Due: ${esc(inv.dueDate||"")}</p><table><tr><th>Item</th><th class=r>Amount</th></tr>${(inv.items||[]).map(x=>`<tr><td>${esc(x.name)}</td><td class=r>${esc(inv.currency)} ${Number(x.total??x.unitPrice).toFixed(2)}</td></tr>`).join("")}<tr><td><b>Total</b></td><td class=r><b>${esc(inv.currency)} ${Number(inv.total).toFixed(2)}</b></td></tr></table><p>Thank you for using Climeam.</p><script>print()</script>`;
        return new Response(html,{headers:{...cors(),"Content-Type":"text/html; charset=utf-8","Content-Disposition":`attachment; filename="${inv.number}.html"`}});
      }
      err(404,"not_found","Billing route not found.");
    }

    // ---- CRM ----
    const contactShape=(c)=>({id:c.id,name:c.name,phone:c.phone||null,email:c.email||null,address:c.address||null,
      channel:c.channel||"manual",stage:c.stage||"new",tags:c.tags||[],notes:c.notes||[],
      optInAt:c.optInAt||null,optedOutAt:c.optedOutAt||null,createdAt:c.createdAt,lastContactAt:c.lastContactAt||null});
    if(path==="/api/crm/contacts"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      let contacts=await docList(db,"contacts",wid,1000);
      const q=(url.searchParams.get("q")||"").toLowerCase();
      if(q) contacts=contacts.filter(c=>JSON.stringify(c).toLowerCase().includes(q));
      const limit=Math.min(500,Math.max(1,Number(url.searchParams.get("limit"))||200));
      return json({contacts:contacts.slice(0,limit).map(contactShape),total:contacts.length});
    }
    if(path==="/api/crm/contacts"&&method==="POST"){
      const wid=requireWorkspace(ctx,true);
      const c=await docPut(db,"contacts",wid,{name:text(body.name,1,120,"name"),phone:optText(body.phone,40),
        email:body.email?emailOf(body.email):null,address:optText(body.address,300),channel:optText(body.channel,40)||"manual",
        stage:"new",tags:Array.isArray(body.tags)?body.tags.slice(0,20):[],notes:[],
        optInAt:body.optIn?nowIso():null,optedOutAt:null,lastContactAt:nowIso()});
      return json({ok:true,contact:contactShape(c)},201);
    }
    if(path==="/api/crm/contacts/import"&&method==="POST"){
      const wid=requireWorkspace(ctx,true);
      const items=Array.isArray(body.items)?body.items.slice(0,1000):[];
      const existing=await docList(db,"contacts",wid,2000); let added=0,changed=0;
      for(const it of items){ if(!it.name&&!it.phone&&!it.email) continue;
        const found=existing.find(c=>(it.email&&c.email===String(it.email).toLowerCase())||(it.phone&&c.phone===String(it.phone)));
        await docPut(db,"contacts",wid,{...(found||{}),name:String(it.name||found?.name||"Customer").slice(0,120),
          phone:it.phone?String(it.phone).slice(0,40):found?.phone||null,
          email:it.email?String(it.email).toLowerCase():found?.email||null,
          address:it.address||found?.address||null,channel:found?.channel||"import",stage:found?.stage||"new",
          tags:found?.tags||[],notes:found?.notes||[],optInAt:body.optIn?nowIso():found?.optInAt||null,lastContactAt:nowIso()});
        found?changed++:added++;
      }
      return json({ok:true,added,changed});
    }
    const contactRoute=path.match(/^\/api\/crm\/contacts\/([0-9a-f-]{36})(\/notes)?$/i);
    if(contactRoute){
      const wid=requireWorkspace(ctx,method!=="GET");
      const c=await docGet(db,"contacts",contactRoute[1],wid);
      if(!c) err(404,"contact_not_found","Contact not found.");
      if(contactRoute[2]&&method==="POST"){
        c.notes=[...(c.notes||[]),{id:uid(),text:text(body.text,1,2000,"text"),by:ctx.user.name,at:nowIso()}];
        await docPut(db,"contacts",wid,c); return json({ok:true,contact:contactShape(c)});
      }
      if(method==="GET"){
        const [convs,bookings,orders,cinv]=await Promise.all([
          docList(db,"conversations",wid,500),docList(db,"bookings",wid,500),
          docList(db,"orders",wid,500),docList(db,"customer_invoices",wid,500)]);
        return json({contact:contactShape(c),
          chats:convs.filter(x=>x.contactId===c.id).map(x=>({id:x.id,channel:x.channel,status:x.status,at:x.lastMessageAt||x.createdAt})),
          bookings:bookings.filter(x=>x.contactId===c.id).map(x=>({id:x.id,reference:x.reference,service:x.service,status:x.status,at:x.startsAt})),
          orders:orders.filter(x=>x.contactId===c.id).map(x=>({id:x.id,reference:x.reference,total:x.total,currency:x.currency,status:x.status,at:x.createdAt})),
          invoices:cinv.filter(x=>x.contactId===c.id).map(x=>({id:x.id,number:x.number,total:x.total,currency:x.currency,status:x.status,at:x.createdAt}))});
      }
      if(method==="PATCH"){
        for(const f of ["name","phone","email","stage","address","tags"]) if(f in body) c[f]=body[f];
        if("optIn" in body){ c.optInAt=body.optIn?nowIso():c.optInAt; c.optedOutAt=body.optIn?null:nowIso(); }
        await docPut(db,"contacts",wid,c); return json({ok:true,contact:contactShape(c)});
      }
      if(method==="DELETE"){
        if(!boss(ctx)) err(403,"not_allowed","Only owner or admin can delete contacts.");
        await docDel(db,"contacts",c.id,wid); return json({ok:true});
      }
    }
    if(path==="/api/crm/tasks"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const tasks=await docList(db,"tasks",wid,500);
      return json({tasks:tasks.map(t=>({id:t.id,title:t.title,contactId:t.contactId||null,dueAt:t.dueAt||null,status:t.status||"open",createdAt:t.createdAt}))});
    }
    if(path==="/api/crm/tasks"&&method==="POST"){
      const wid=requireWorkspace(ctx,true);
      const t=await docPut(db,"tasks",wid,{title:text(body.title,1,200,"title"),contactId:body.contactId||null,dueAt:body.dueAt||null,status:"open"});
      return json({ok:true,task:t},201);
    }
    const taskRoute=path.match(/^\/api\/crm\/tasks\/([0-9a-f-]{36})$/i);
    if(taskRoute&&method==="PATCH"){
      const wid=requireWorkspace(ctx,true); const t=await docGet(db,"tasks",taskRoute[1],wid);
      if(!t) err(404,"not_found","Task not found.");
      if("done" in body) t.status=body.done?"done":"open";
      if(body.title) t.title=body.title;
      if("dueAt" in body) t.dueAt=body.dueAt;
      await docPut(db,"tasks",wid,t); return json({ok:true,task:t});
    }

    // ---- bookings / orders / customer invoices ----
    async function ensureContact(wid,b){
      if(b.contactId){ const c=await docGet(db,"contacts",b.contactId,wid); if(!c) err(404,"contact_not_found","Contact not found."); return c; }
      if(b.customerName||b.name){
        return docPut(db,"contacts",wid,{name:text(b.customerName||b.name,1,120,"customerName"),phone:optText(b.phone,40),
          email:b.email?emailOf(b.email):null,address:optText(b.address||b.deliveryAddress,300),
          channel:optText(b.channel||b.sourceChannel,40)||"manual",stage:"new",tags:[],notes:[],lastContactAt:nowIso()});
      }
      return null;
    }
    const itemsOf=(b)=>{
      if(!Array.isArray(b.items)||!b.items.length||b.items.length>100) err(400,"invalid_input","Add at least one item.",{items:"Add at least one item."});
      return b.items.map(x=>({productId:x.productId||null,name:text(x.name,1,160,"itemName"),
        quantity:Math.max(0.01,Number(x.quantity)||1),unitPrice:money(x.unitPrice,"unitPrice"),
        total:Math.round((Number(x.quantity)||1)*money(x.unitPrice,"unitPrice")*100)/100}));
    };
    if(path==="/api/bookings"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const bookings=await docList(db,"bookings",wid,500);
      return json({bookings:bookings.map(b=>({id:b.id,reference:b.reference,name:b.name,phone:b.phone,service:b.service,
        partySize:b.partySize||null,startsAt:b.startsAt,status:b.status,source:b.source||"manual",invoiceId:b.invoiceId||null,createdAt:b.createdAt}))});
    }
    if(path==="/api/bookings/slots"&&method==="GET"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid);
      const date=url.searchParams.get("date")||new Date().toISOString().slice(0,10);
      const bookings=await docList(db,"bookings",wid,1000);
      const slotMinutes=w.data.agent.slotMinutes||30, capacity=w.data.agent.slotCapacity||1;
      const times=[];
      for(let mins=9*60;mins<21*60;mins+=slotMinutes){
        const hh=String(Math.floor(mins/60)).padStart(2,"0"),mm=String(mins%60).padStart(2,"0");
        const at=`${date}T${hh}:${mm}`;
        const taken=bookings.filter(b=>String(b.startsAt||"").startsWith(at)&&b.status!=="cancelled").length;
        if(taken<capacity) times.push(`${hh}:${mm}`);
      }
      return json({date,times});
    }
    if(path==="/api/bookings"&&method==="POST"){
      const wid=requireWorkspace(ctx,true);
      const starts=body.startsAt?new Date(body.startsAt):(body.date&&body.time?new Date(`${body.date}T${body.time}:00`):new Date(NaN));
      if(isNaN(starts)) err(400,"invalid_input","Check startsAt.",{startsAt:"Use a valid date and time."});
      const contact=await ensureContact(wid,body);
      const booking=await docPut(db,"bookings",wid,{reference:await nextRef(db,wid,"booking","BK"),
        contactId:contact?.id||null,name:body.name||contact?.name||"Customer",phone:body.phone||contact?.phone||null,
        service:optText(body.service,160)||"Booking",partySize:body.partySize?Number(body.partySize):null,
        startsAt:starts.toISOString(),status:"confirmed",source:body.source||"manual",notes:optText(body.notes,500)});
      await audit(db,ctx,"booking_created",wid,{bookingId:booking.id});
      return json({ok:true,booking},201);
    }
    const bookingRoute=path.match(/^\/api\/bookings\/([0-9a-f-]{36})$/i);
    if(bookingRoute&&method==="PATCH"){
      const wid=requireWorkspace(ctx,true); const b=await docGet(db,"bookings",bookingRoute[1],wid);
      if(!b) err(404,"not_found","Booking not found.");
      if(body.status) b.status=body.status;
      if(body.date&&body.time) b.startsAt=new Date(`${body.date}T${body.time}:00`).toISOString();
      if(body.startsAt) b.startsAt=new Date(body.startsAt).toISOString();
      await docPut(db,"bookings",wid,b); return json({ok:true,booking:b});
    }
    if(path==="/api/orders"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const orders=await docList(db,"orders",wid,500);
      return json({orders:orders.map(o=>({id:o.id,reference:o.reference,createdAt:o.createdAt,name:o.name,phone:o.phone,
        summary:(o.items||[]).map(i=>i.quantity+" x "+i.name).join(", "),items:o.items,total:o.total,currency:o.currency,
        paymentStatus:o.paymentStatus||"unpaid",codConfirmedAt:o.codConfirmedAt||null,status:o.status,invoiceId:o.invoiceId||null}))});
    }
    if(path==="/api/orders/check"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const phone=url.searchParams.get("phone")||"";
      const orders=(await docList(db,"orders",wid,1000)).filter(o=>String(o.phone||"").includes(phone));
      return json({orders:orders.length,delivered:orders.filter(o=>o.status==="delivered").length,
        cancelled:orders.filter(o=>o.status==="cancelled").length,last:orders[0]?.createdAt||null,
        advice:orders.some(o=>o.status==="cancelled")?"Check before confirming COD.":"No warning from past orders."});
    }
    if(path==="/api/orders"&&method==="POST"){
      const wid=requireWorkspace(ctx,true); const w=await getWorkspace(db,wid);
      const items=itemsOf(body);
      const subtotal=Math.round(items.reduce((n,x)=>n+x.total,0)*100)/100;
      const discount=money(body.discount??0,"discount"),delivery=money(body.deliveryCharge??0,"deliveryCharge"),tax=money(body.tax??0,"tax");
      const total=Math.max(0,Math.round((subtotal-discount+delivery+tax)*100)/100);
      const contact=await ensureContact(wid,body);
      const order=await docPut(db,"orders",wid,{reference:await nextRef(db,wid,"order","ORD"),
        contactId:contact?.id||null,name:body.name||contact?.name||"Customer",phone:body.phone||contact?.phone||null,
        email:body.email||contact?.email||null,address:body.address||contact?.address||null,
        paymentMethod:body.paymentMethod||null,paymentStatus:"unpaid",items,subtotal,discount,deliveryCharge:delivery,tax,total,
        currency:w.data.currency||"USD",status:"pending",notes:optText(body.notes,1000)});
      await audit(db,ctx,"order_created",wid,{orderId:order.id,total});
      return json({ok:true,order},201);
    }
    const orderRoute=path.match(/^\/api\/orders\/([0-9a-f-]{36})$/i);
    if(orderRoute&&method==="PATCH"){
      const wid=requireWorkspace(ctx,true); const o=await docGet(db,"orders",orderRoute[1],wid);
      if(!o) err(404,"not_found","Order not found.");
      if(body.status) o.status=body.status;
      if(body.paymentStatus) o.paymentStatus=body.paymentStatus;
      if(body.codConfirmed) o.codConfirmedAt=nowIso();
      await docPut(db,"orders",wid,o); return json({ok:true,order:o});
    }
    const invShape=(i)=>({...i,dueAmount:Math.max(0,Math.round((Number(i.total||0)-Number(i.paidAmount||0))*100)/100),
      shownStatus:i.status==="sent"&&i.dueDate&&new Date(i.dueDate)<new Date()?"overdue":i.status});
    if(path==="/api/invoices"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const invoices=await docList(db,"customer_invoices",wid,500);
      return json({invoices:invoices.map(i=>{const s=invShape(i);return {id:s.id,number:s.number,customerName:s.customerName,
        orderReference:s.orderReference||null,bookingReference:s.bookingReference||null,total:s.total,dueAmount:s.dueAmount,
        currency:s.currency,dueDate:s.dueDate,shownStatus:s.shownStatus,status:s.status,createdAt:s.createdAt};})});
    }
    if(path==="/api/invoices"&&method==="POST"){
      const wid=requireWorkspace(ctx,true); const w=await getWorkspace(db,wid);
      let source={};
      if(body.orderId){ const o=await docGet(db,"orders",body.orderId,wid); if(!o) err(404,"not_found","Order not found.");
        source={contactId:o.contactId,customerName:o.name,phone:o.phone,email:o.email,address:o.address,items:o.items,
          discount:o.discount||0,deliveryCharge:o.deliveryCharge||0,orderReference:o.reference,orderId:o.id}; }
      else if(body.bookingId){ const b=await docGet(db,"bookings",body.bookingId,wid); if(!b) err(404,"not_found","Booking not found.");
        source={contactId:b.contactId,customerName:b.name,phone:b.phone,items:[{name:b.service,quantity:1,unitPrice:money(body.amount??0),total:money(body.amount??0)}],bookingReference:b.reference,bookingId:b.id}; }
      const items=source.items||itemsOf(body);
      const subtotal=Math.round(items.reduce((n,x)=>n+(x.total??x.quantity*x.unitPrice),0)*100)/100;
      const discount=money(body.discount??source.discount??0,"discount");
      const delivery=money(body.deliveryCharge??source.deliveryCharge??0,"deliveryCharge");
      const taxRate=Number(body.taxRate??w.data.invoiceSettings.taxRate??0);
      const taxAmount=Math.round((subtotal-discount)*taxRate)/100;
      const total=Math.max(0,Math.round((subtotal-discount+delivery+taxAmount)*100)/100);
      const contact=source.contactId?null:await ensureContact(wid,body).catch(()=>null);
      const invoice=await docPut(db,"customer_invoices",wid,{
        number:await nextRef(db,wid,"customer_invoice",w.data.invoiceSettings.prefix||"INV"),
        contactId:source.contactId||contact?.id||null,
        customerName:body.customerName||source.customerName||contact?.name||"Customer",
        phone:body.phone||source.phone||contact?.phone||null,email:body.email||source.email||contact?.email||null,
        address:body.address||source.address||contact?.address||null,
        orderReference:source.orderReference||null,bookingReference:source.bookingReference||null,
        orderId:source.orderId||null,bookingId:source.bookingId||null,
        items,subtotal,discount,deliveryCharge:delivery,taxLabel:body.taxLabel||w.data.invoiceSettings.taxLabel||"VAT",
        taxRate,taxAmount,total,paidAmount:0,currency:w.data.currency||"USD",status:"draft",
        issueDate:nowIso(),dueDate:body.dueDate||addDays(0,w.data.invoiceSettings.dueDays||7),
        notes:optText(body.notes,1000)||"",payments:[]});
      if(source.orderId){ const o=await docGet(db,"orders",source.orderId,wid); o.invoiceId=invoice.id; await docPut(db,"orders",wid,o); }
      if(source.bookingId){ const b=await docGet(db,"bookings",source.bookingId,wid); b.invoiceId=invoice.id; await docPut(db,"bookings",wid,b); }
      return json({ok:true,invoice:invShape(invoice)},201);
    }
    const custInv=path.match(/^\/api\/invoices\/([0-9a-f-]{36})(\/(payments|cancel|send|pdf))?$/i);
    if(custInv){
      const wid=requireWorkspace(ctx,method!=="GET"); const w=await getWorkspace(db,wid);
      const inv=await docGet(db,"customer_invoices",custInv[1],wid);
      if(!inv) err(404,"invoice_not_found","Invoice not found.");
      const action=custInv[3]||"";
      if(!action&&method==="GET"){
        return json({invoice:invShape(inv),business:{name:w.business_name,address:w.data.invoiceSettings.businessAddress||w.data.agent.address||"",
          phone:w.data.agent.phone||"",taxId:w.data.invoiceSettings.taxId||"",footer:w.data.invoiceSettings.footer||""}});
      }
      if(!action&&method==="PATCH"){
        if(inv.status!=="draft") err(409,"invoice_closed","Only draft invoices can be edited.");
        Object.assign(inv,body); inv.id=custInv[1];
        if(body.items){ inv.items=itemsOf(body); inv.subtotal=Math.round(inv.items.reduce((n,x)=>n+x.total,0)*100)/100;
          inv.total=Math.max(0,Math.round((inv.subtotal-(inv.discount||0)+(inv.deliveryCharge||0)+(inv.taxAmount||0))*100)/100); }
        await docPut(db,"customer_invoices",wid,inv); return json({ok:true,invoice:invShape(inv)});
      }
      if(action==="payments"&&method==="POST"){
        const amount=Number(body.amount); if(!Number.isFinite(amount)||amount===0) err(400,"invalid_input","Check amount.");
        inv.payments=[...(inv.payments||[]),{at:nowIso(),amount,method:body.method||"cash",note:optText(body.note,300)}];
        inv.paidAmount=Math.round(((inv.paidAmount||0)+amount)*100)/100;
        inv.status=inv.paidAmount>=inv.total?"paid":inv.paidAmount>0?"partially_paid":"sent";
        await docPut(db,"customer_invoices",wid,inv); return json({ok:true,invoice:invShape(inv)});
      }
      if(action==="cancel"&&method==="POST"){ inv.status="cancelled"; await docPut(db,"customer_invoices",wid,inv); return json({ok:true}); }
      if(action==="send"&&method==="POST"){
        inv.status=inv.status==="draft"?"sent":inv.status; inv.sentBy=body.by||"hand"; inv.sentAt=nowIso();
        await docPut(db,"customer_invoices",wid,inv);
        return json({ok:true,message:body.by==="email"&&!env.EMAIL_PROVIDER_API_KEY?"Invoice marked sent. Email service is not connected yet.":"Invoice marked sent."});
      }
      if(action==="pdf"&&method==="GET"){
        const html=`<!doctype html><title>${esc(inv.number)}</title><style>body{font-family:Arial,sans-serif;margin:40px;color:#101A22}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:10px;text-align:left}.r{text-align:right}</style><h1>${esc(w.business_name)}</h1><h2>Invoice ${esc(inv.number)}</h2><p>${esc(inv.customerName)}<br>Status: ${esc(inv.status)}<br>Due: ${esc(inv.dueDate||"")}</p><table><tr><th>Item</th><th class=r>Amount</th></tr>${(inv.items||[]).map(x=>`<tr><td>${esc(x.name)}</td><td class=r>${esc(inv.currency)} ${Number(x.total??x.quantity*x.unitPrice).toFixed(2)}</td></tr>`).join("")}<tr><td><b>Total</b></td><td class=r><b>${esc(inv.currency)} ${Number(inv.total).toFixed(2)}</b></td></tr></table><script>print()</script>`;
        return new Response(html,{headers:{...cors(),"Content-Type":"text/html; charset=utf-8","Content-Disposition":`attachment; filename="${inv.number}.html"`}});
      }
    }
    if(path==="/api/invoice-settings"&&method==="GET"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid);
      return json({settings:w.data.invoiceSettings,emailConnected:Boolean(env.EMAIL_PROVIDER_API_KEY)});
    }
    if(path==="/api/invoice-settings"&&method==="PUT"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const w=await getWorkspace(db,wid);
      w.data.invoiceSettings={...w.data.invoiceSettings,...body};
      await saveWorkspace(db,w); return json({ok:true,settings:w.data.invoiceSettings});
    }

    // ---- channels + Meta connect ----
    if(path==="/api/channels"&&method==="GET"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid);
      const view=workspaceView(w);
      const allowed=(svc)=>view.services.find(s=>s.service===svc)?.allowed||false;
      const rows=await docList(db,"channels",wid,20);
      const names={whatsapp:"WhatsApp",facebook:"Facebook",instagram:"Instagram",telegram:"Telegram",tiktok:"TikTok",x:"X"};
      const channels=["whatsapp","facebook","instagram","telegram","tiktok","x"].map(type=>{
        const c=rows.find(x=>x.type===type);
        const oauthReady=type==="telegram"?true:type==="tiktok"?tiktokReady(env):type==="x"?xReady(env):metaOauthReady(env);
        return {type,name:names[type],allowed:allowed(type)||((type==="telegram")&&w.status==="trial"),
          status:c?.status||(oauthReady?"not_connected":"setup_required"),
          externalId:c?.externalId||null,account:c?.displayName||null,error:c?.error||null,oauthReady,
          note:type==="telegram"?"Create a bot with @BotFather, paste its token. Messages come to this inbox."
            :type==="tiktok"?(oauthReady?"Connect with TikTok login. DM access also needs TikTok approval.":"TikTok app keys + approval needed on Climeam server. Not live yet.")
            :type==="x"?(oauthReady?"Connect with X login. DM access also needs X app approval.":"X app keys + approval needed on Climeam server. Not live yet."):null,
          webhookUrl:type==="telegram"&&c?base+"/webhooks/telegram/"+c.id:null,
          ...(c?.status==="connected"&&["whatsapp","facebook","instagram"].includes(type)?metaTokenInfo(c.config||{}):{tokenExpiresAt:null,tokenDaysLeft:null,tokenWarning:null})};
      });
      channels.push({type:"website",name:"Website chat",allowed:allowed("website_chat")||w.status==="trial",
        status:w.data.widget.enabled?"connected":"not_connected",externalId:w.data.widget.key,account:w.business_name,error:null});
      const fbRow=rows.find(x=>x.type==="facebook"), igRow=rows.find(x=>x.type==="instagram");
      const pending=(await docList(db,"meta_pending",wid,5)).find(x=>x.expiresAt>nowIso());
      return json({selectedPage:fbRow?{id:fbRow.externalId,name:fbRow.displayName,instagram:igRow?{id:igRow.externalId,username:igRow.displayName}:null}:null,
        pendingPages:pending?(pending.pages||[]).map(pg=>({id:pg.id,name:pg.name,instagram:pg.igId?{id:pg.igId,username:pg.igUsername}:null})):[],
        server:{meta:true,appId:metaAppId(env),oauthReady:metaOauthReady(env),webhookReady:metaWebhookReady(env),
        webhookUrl:base+"/webhooks/meta",redirectUri:base+"/api/channels/meta/callback",metaScopes:metaScopes(env),instagramMessagingScope:"requested",metaConfigId:metaConfigId(env),metaTokenExpiryDays:60,
        privacyUrl:base+"/privacy.html",dataDeletionUrl:base+"/data-deletion.html",telegramReady:true,tiktokOauthReady:tiktokReady(env),xOauthReady:xReady(env)},channels});
    }
    if(path==="/api/channels/meta/start"&&method==="POST"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const channel=["whatsapp","facebook","instagram"].includes(body.channel)?body.channel:null;
      if(!channel) err(400,"invalid_input","Choose a channel.",{channel:"Choose WhatsApp, Facebook or Instagram."});
      const w=await getWorkspace(db,wid); const view=workspaceView(w);
      if(!view.services.find(s=>s.service===channel)?.allowed)
        err(403,"plan_locked","This channel is not in the current plan. Upgrade or ask Climeam to enable it.");
      if(!metaOauthReady(env))
        err(503,"meta_setup_required","Meta server secret setup is pending in Cloudflare. Connect will work after Climeam finishes server setup.");
      const state=token32();
      await run(db,"INSERT INTO oauth_states(id,token_hash,workspace_id,user_id,channel,expires_at,created_at) VALUES(?,?,?,?,?,?,?)",
        uid(),await sha256hex(state),wid,ctx.user.id,channel,new Date(Date.now()+15*60000).toISOString(),nowIso());
      const cfgId=channel==="whatsapp"?null:metaConfigId(env);
      const authParams={client_id:metaAppId(env),redirect_uri:base+"/api/channels/meta/callback",state,
        response_type:"code",auth_type:"rerequest"};
      if(cfgId){ authParams.config_id=cfgId; authParams.override_default_response_type="true"; }
      else authParams.scope=metaScopes(env)[channel];
      const authUrl="https://www.facebook.com/"+(env.META_GRAPH_VERSION||"v23.0")+"/dialog/oauth?"+new URLSearchParams(authParams).toString();
      return json({ok:true,authUrl});
    }
    if(path==="/api/channels/meta/callback"&&method==="GET"){
      const code=url.searchParams.get("code"),state=url.searchParams.get("state")||"";
      const fail=(msg)=>Response.redirect(base+"/#/app/channels?meta=error&message="+encodeURIComponent(msg),302);
      if(url.searchParams.get("error")) return fail(url.searchParams.get("error_description")||"Meta connection was cancelled.");
      if(!code||!state) return fail("Meta did not return a connection code.");
      const st=await one(db,"SELECT * FROM oauth_states WHERE token_hash=? AND expires_at>?",await sha256hex(state),nowIso());
      if(!st) return fail("Connection link expired. Please click Connect again.");
      await run(db,"DELETE FROM oauth_states WHERE id=?",st.id);
      try{
        const ver=(env.META_GRAPH_VERSION||"v23.0").replace(/[^a-z0-9.]/gi,"");
        const tokRes=await fetch(`https://graph.facebook.com/${ver}/oauth/access_token?`+new URLSearchParams({
          client_id:metaAppId(env),client_secret:env.META_APP_SECRET||"",redirect_uri:base+"/api/channels/meta/callback",code}).toString());
        const tokData=await tokRes.json().catch(()=>({}));
        if(!tokRes.ok||!tokData.access_token) throw new Error(tokData?.error?.message||"Meta token exchange failed.");
        let userToken=tokData.access_token;
        const usingConfig=st.channel!=="whatsapp"&&Boolean(metaConfigId(env));
        let tokenExpiresAt=Number(tokData.expires_in)>0?new Date(Date.now()+Number(tokData.expires_in)*1000).toISOString()
          :usingConfig?new Date(Date.now()+60*86400000).toISOString():null;
        // debug_token gives exact expiry/scopes when Meta allows it.
        try{ const dbg=await graph(env,"/debug_token?input_token="+encodeURIComponent(userToken),`${metaAppId(env)}|${env.META_APP_SECRET||""}`);
          const exp=dbg?.data?.expires_at||dbg?.data?.data_access_expires_at;
          if(Number(exp)>0) tokenExpiresAt=new Date(Number(exp)*1000).toISOString(); }catch{}
        const tokenMeta={tokenExpiresAt,tokenType:usingConfig?"system_user_60d":"user",metaConfigId:usingConfig?metaConfigId(env):null};
        // Exchange for long-lived token so connection does not die in ~1 hour.
        // Skip for FLB system-user token: config already sets 60-day expiry.
        if(!usingConfig) try{ const ll=await fetch(`https://graph.facebook.com/${ver}/oauth/access_token?`+new URLSearchParams({
          grant_type:"fb_exchange_token",client_id:metaAppId(env),client_secret:env.META_APP_SECRET||"",fb_exchange_token:userToken}).toString());
          const lld=await ll.json().catch(()=>({})); if(ll.ok&&lld.access_token) userToken=lld.access_token; }catch{}
        if(st.channel==="whatsapp"){
          const businesses=await graph(env,"/me/businesses?fields=id,name,owned_whatsapp_business_accounts{id,name,phone_numbers{id,display_phone_number,verified_name}}",userToken);
          let found=null;
          for(const b of businesses.data||[]) for(const waba of b.owned_whatsapp_business_accounts?.data||[])
            for(const phone of waba.phone_numbers?.data||[]) if(!found) found={waba,phone};
          if(!found) throw new Error("No WhatsApp Business phone number found in this Meta account.");
          await graph(env,`/${found.waba.id}/subscribed_apps`,userToken,{method:"POST"}).catch(()=>{});
          await saveMetaChannel(db,env,st.workspace_id,"whatsapp",found.phone.id,
            found.phone.verified_name||found.phone.display_phone_number||found.waba.name,userToken,
            {wabaId:found.waba.id,phoneNumber:found.phone.display_phone_number||null,...tokenMeta});
        }else{
          // Discover every Page the consent granted (paginated), plus Business
          // Manager owned/client Pages, and both IG link field names.
          const igOf=(pg)=>pg?.instagram_business_account||pg?.connected_instagram_account||null;
          let pages=[]; let next="/me/accounts?limit=100&fields=id,name,access_token,instagram_business_account{id,username},connected_instagram_account{id,username}";
          for(let i=0;i<5&&next;i++){ const acc=await graph(env,next,userToken); pages.push(...(acc.data||[]));
            const nxt=acc.paging?.next; if(nxt){ const u=new URL(nxt); u.searchParams.delete("access_token"); next=u.pathname.replace(/^\/v[0-9.]+/,"")+"?"+u.searchParams.toString(); } else next=null; }
          if(!pages.some(p=>igOf(p))){
            try{ const biz=await graph(env,"/me/businesses?fields=id,owned_pages{id,name,access_token,instagram_business_account{id,username},connected_instagram_account{id,username}},client_pages{id,name,access_token,instagram_business_account{id,username},connected_instagram_account{id,username}}",userToken);
              for(const b of biz.data||[]) for(const pg of [...(b.owned_pages?.data||[]),...(b.client_pages?.data||[])])
                if(pg.access_token&&!pages.some(x=>x.id===pg.id)) pages.push(pg);
            }catch{}
          }
          // Direct per-Page lookup if list response omitted the IG link.
          for(const pg of pages){ if(!igOf(pg)&&pg.access_token){ try{ const onePg=await graph(env,`/${pg.id}?fields=instagram_business_account{id,username},connected_instagram_account{id,username}`,pg.access_token);
            if(igOf(onePg)) Object.assign(pg,onePg); }catch{} } }
          const igPages=pages.filter(p=>igOf(p));
          if(st.channel==="instagram"&&!igPages.length) throw new Error("No Instagram professional account linked to a Facebook Page was found. In Meta, link Instagram to your Facebook Page, select that Page and Instagram account in the Meta popup, then connect again.");
          if(!pages.length) throw new Error("No Facebook Page found in this Meta account.");
          // Multiple candidate Pages: let the owner pick in the Page selector
          // instead of silently taking the first Page (wrong Page = no IG).
          const candidates=st.channel==="instagram"?igPages:pages;
          if(candidates.length>1){
            const pendingPages=[];
            for(const pg of pages){ const ig=igOf(pg); pendingPages.push({id:pg.id,name:pg.name,igId:ig?.id||null,igUsername:ig?.username||null,encryptedToken:await encryptToken(env,pg.access_token)}); }
            for(const oldP of await docList(db,"meta_pending",st.workspace_id,5)) await docDel(db,"meta_pending",oldP.id,st.workspace_id);
            await docPut(db,"meta_pending",st.workspace_id,{pages:pendingPages,channel:st.channel,...tokenMeta,expiresAt:new Date(Date.now()+30*60000).toISOString()});
            return Response.redirect(base+"/#/app/channels?meta=select-page",302);
          }
          const page=candidates[0]; const ig=igOf(page);
          // One consent connects BOTH: Facebook Page and its linked Instagram.
          await connectMetaPage(db,env,st.workspace_id,page,ig,page.access_token,tokenMeta);
          if(!ig) await audit(db,{user:{id:st.user_id}},"meta_instagram_not_linked",st.workspace_id,{pageId:page.id});
        }
        await audit(db,{user:{id:st.user_id}},"meta_channel_connected",st.workspace_id,{channel:st.channel});
        return Response.redirect(base+"/#/app/channels?meta=connected&channel="+st.channel,302);
      }catch(e){
        return fail(String(e.message||e).slice(0,300));
      }
    }
    if(path==="/api/channels/meta/select-page"&&method==="POST"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const pending=(await docList(db,"meta_pending",wid,5)).find(x=>x.expiresAt>nowIso());
      if(!pending) err(409,"no_pending_pages","No Page selection is waiting. Click Connect with Meta again.");
      const pg=(pending.pages||[]).find(x=>String(x.id)===String(body.pageId||""));
      if(!pg) err(400,"invalid_input","Choose one of the Pages from the list.");
      const token=await decryptToken(env,pg.encryptedToken);
      const ig=pg.igId?{id:pg.igId,username:pg.igUsername}:null;
      const out=await connectMetaPage(db,env,wid,pg,ig,token,{tokenExpiresAt:pending.tokenExpiresAt||null,tokenType:pending.tokenType||null,metaConfigId:pending.metaConfigId||null});
      await docDel(db,"meta_pending",pending.id,wid);
      await audit(db,ctx,"meta_page_selected",wid,{pageId:pg.id,instagramConnected:out.instagramConnected});
      return json({ok:true,selectedPage:{id:pg.id,name:pg.name},instagramConnected:out.instagramConnected,subscribeError:out.subscribeError,
        message:ig?`Page ${pg.name} and Instagram ${pg.igUsername||""} connected.`:`Page ${pg.name} connected. No Instagram is linked to this Page in Meta.`});
    }
    if(path==="/api/channels/meta/sync-instagram"&&method==="POST"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const rows=await docList(db,"channels",wid,20); const fb=rows.find(x=>x.type==="facebook"&&x.status==="connected");
      if(!fb) err(409,"facebook_not_connected","Connect Facebook first, then Instagram syncs from its Page.");
      const token=await decryptToken(env,fb.config?.encryptedToken);
      let pg; try{ pg=await graph(env,`/${fb.externalId}?fields=id,name,instagram_business_account{id,username},connected_instagram_account{id,username}`,token); }
      catch(e){ err(502,"meta_api_error","Meta could not read the Instagram link for Page "+(fb.displayName||fb.externalId)+". Click Change Page and connect again, selecting the Page and Instagram account. ("+String(e.message||e).slice(0,140)+")"); }
      const ig=pg.instagram_business_account||pg.connected_instagram_account;
      if(!ig) err(409,"instagram_not_linked",`No Instagram professional account is linked to Facebook Page "${fb.displayName||fb.externalId}" in Meta, or the old Facebook token cannot see it. Link Instagram to this Page in Meta, then click Change Page and connect again selecting both.`);
      const out=await connectMetaPage(db,env,wid,{id:fb.externalId,name:pg.name||fb.displayName},ig,token,{tokenExpiresAt:fb.config?.tokenExpiresAt||null,tokenType:fb.config?.tokenType||null,metaConfigId:fb.config?.metaConfigId||null});
      await audit(db,ctx,"meta_instagram_synced",wid,{pageId:fb.externalId,instagramId:ig.id});
      return json({ok:true,instagramConnected:true,instagram:{id:ig.id,username:ig.username||null},subscribeError:out.subscribeError,
        message:`Instagram ${ig.username||""} connected from Page ${fb.displayName||""}.`});
    }
    if(path==="/api/channels/meta/data-deletion"&&method==="POST"){
      const signed=body.signed_request||"";
      const [sig,payloadPart]=String(signed).split(".");
      if(!sig||!payloadPart) err(400,"invalid_input","signed_request is required.");
      let payload={}; try{ payload=JSON.parse(new TextDecoder().decode(unb64(payloadPart))); }catch{ err(400,"invalid_input","Bad signed_request."); }
      if(env.META_APP_SECRET){
        const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.META_APP_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
        const mac=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(payloadPart));
        if(!safeEq(sig,b64(mac))) err(403,"signature_failed","Signature failed.");
      }
      const code="DEL-"+uid().slice(0,8).toUpperCase();
      await docPut(db,"data_deletion_requests","",{code,metaUserId:payload.user_id||null,status:"received"});
      return json({url:base+"/data-deletion.html?code="+code,confirmation_code:code});
    }
    // ---- Telegram (BotFather token, real webhook) + TikTok/X OAuth ----
    if(path==="/api/channels/telegram/connect"&&method==="POST"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const w=await getWorkspace(db,wid); const view=workspaceView(w);
      if(!view.services.find(s=>s.service==="telegram")?.allowed&&w.status!=="trial")
        err(403,"plan_locked","Telegram is not in the current plan. Upgrade or ask Climeam to enable it.");
      if(!env.META_TOKEN_ENCRYPTION_KEY) err(503,"setup_required","Server token encryption secret is not set yet.");
      const token=text(body.token,20,200,"token").trim();
      if(!/^\d+:[A-Za-z0-9_-]{20,}$/.test(token)) err(400,"invalid_input","Paste the full bot token from @BotFather, like 123456789:AA...",{token:"Bot token format is not right."});
      const me=await telegramApi(env,token,"getMe");
      const existing=(await docList(db,"channels",wid,20)).find(c=>c.type==="telegram");
      const secret=token32();
      const saved=await docPut(db,"channels",wid,{...(existing||{}),type:"telegram",externalId:String(me.id),
        displayName:me.username?"@"+me.username:(me.first_name||"Telegram bot"),status:"connected",
        config:{encryptedToken:await encryptToken(env,token),webhookSecretHash:await sha256hex(secret),connectedAt:nowIso(),tokenHint:"encrypted server side"},error:null});
      try{ await telegramApi(env,token,"setWebhook",{url:base+"/webhooks/telegram/"+saved.id,secret_token:secret,allowed_updates:["message"]}); }
      catch(e){ saved.status="error"; saved.error="Bot token saved, but Telegram webhook setup failed: "+String(e.message||e).slice(0,180); await docPut(db,"channels",wid,saved); throw e; }
      await audit(db,ctx,"telegram_connected",wid,{bot:me.username||me.id});
      return json({ok:true,status:"connected",account:saved.displayName,webhookUrl:base+"/webhooks/telegram/"+saved.id,
        message:"Telegram "+saved.displayName+" connected. Send it a message to test."});
    }
    const socialStart=path.match(/^\/api\/channels\/(tiktok|x)\/start$/);
    if(socialStart&&method==="POST"){
      const type=socialStart[1], wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const ready=type==="tiktok"?tiktokReady(env):xReady(env);
      if(!ready) err(503,"setup_required",type==="tiktok"
        ?"TikTok is not live yet. Climeam must add TikTok developer app keys on the server and get TikTok approval for messages. No customer step can skip this."
        :"X is not live yet. Climeam must add X developer app keys on the server and get X approval for direct messages. No customer step can skip this.");
      const w=await getWorkspace(db,wid); const view=workspaceView(w);
      if(!view.services.find(s=>s.service===type)?.allowed)
        err(403,"plan_locked",(type==="tiktok"?"TikTok":"X")+" is not in the current plan. Upgrade or ask Climeam to enable it.");
      const state=token32(), verifier=token32()+token32();
      await run(db,"INSERT INTO oauth_states(id,token_hash,workspace_id,user_id,channel,expires_at,created_at) VALUES(?,?,?,?,?,?,?)",
        uid(),await sha256hex(state),wid,ctx.user.id,type,new Date(Date.now()+15*60000).toISOString(),nowIso());
      await docPut(db,"oauth_pkce",wid,{stateHash:await sha256hex(state),verifier,expiresAt:new Date(Date.now()+15*60000).toISOString()});
      const redirect=base+"/api/channels/"+type+"/callback";
      let authUrl;
      if(type==="tiktok") authUrl="https://www.tiktok.com/v2/auth/authorize/?"+new URLSearchParams({client_key:env.TIKTOK_CLIENT_KEY,scope:"user.info.basic",response_type:"code",redirect_uri:redirect,state}).toString();
      else { const challenge=b64(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)));
        authUrl="https://twitter.com/i/oauth2/authorize?"+new URLSearchParams({response_type:"code",client_id:env.X_CLIENT_ID,redirect_uri:redirect,scope:"tweet.read users.read dm.read dm.write offline.access",state,code_challenge:challenge,code_challenge_method:"S256"}).toString(); }
      return json({ok:true,authUrl});
    }
    const socialCb=path.match(/^\/api\/channels\/(tiktok|x)\/callback$/);
    if(socialCb&&method==="GET"){
      const type=socialCb[1], code=url.searchParams.get("code"), state=url.searchParams.get("state")||"";
      const fail=(msg)=>Response.redirect(base+"/#/app/channels?"+type+"=error&message="+encodeURIComponent(msg),302);
      if(url.searchParams.get("error")) return fail(url.searchParams.get("error_description")||"Connection was cancelled.");
      if(!code||!state) return fail("No connection code returned.");
      const st=await one(db,"SELECT * FROM oauth_states WHERE token_hash=? AND channel=? AND expires_at>?",await sha256hex(state),type,nowIso());
      if(!st) return fail("Connection link expired. Click Connect again.");
      await run(db,"DELETE FROM oauth_states WHERE id=?",st.id);
      try{
        const redirect=base+"/api/channels/"+type+"/callback"; let tok,account=null,externalId=null;
        if(type==="tiktok"){
          const r=await fetch((env.TIKTOK_API_BASE||"https://open.tiktokapis.com")+"/v2/oauth/token/",{method:"POST",
            headers:{"Content-Type":"application/x-www-form-urlencoded"},
            body:new URLSearchParams({client_key:env.TIKTOK_CLIENT_KEY,client_secret:env.TIKTOK_CLIENT_SECRET,code,grant_type:"authorization_code",redirect_uri:redirect})});
          tok=await r.json().catch(()=>({})); if(!r.ok||!tok.access_token) throw new Error(tok.error_description||tok.message||"TikTok token exchange failed.");
          externalId=tok.open_id||null; account=externalId?"TikTok "+externalId:"TikTok account";
        }else{
          const stateHash=await sha256hex(state); const pk=(await docList(db,"oauth_pkce",st.workspace_id,10)).find(x=>x.stateHash===stateHash);
          const r=await fetch((env.X_API_BASE||"https://api.twitter.com")+"/2/oauth2/token",{method:"POST",
            headers:{"Content-Type":"application/x-www-form-urlencoded",Authorization:"Basic "+btoa(env.X_CLIENT_ID+":"+env.X_CLIENT_SECRET)},
            body:new URLSearchParams({code,grant_type:"authorization_code",redirect_uri:redirect,code_verifier:pk?.verifier||""})});
          tok=await r.json().catch(()=>({})); if(!r.ok||!tok.access_token) throw new Error(tok.error_description||"X token exchange failed.");
          try{ const meR=await fetch((env.X_API_BASE||"https://api.twitter.com")+"/2/users/me",{headers:{Authorization:"Bearer "+tok.access_token}});
            const me=await meR.json().catch(()=>({})); externalId=me.data?.id||null; account=me.data?.username?"@"+me.data.username:"X account"; }catch{ account="X account"; }
        }
        const existing=(await docList(db,"channels",st.workspace_id,20)).find(c=>c.type===type);
        await docPut(db,"channels",st.workspace_id,{...(existing||{}),type,externalId,displayName:account,status:"connected",
          config:{encryptedToken:await encryptToken(env,tok.access_token),refreshToken:tok.refresh_token?await encryptToken(env,tok.refresh_token):null,
            connectedAt:nowIso(),tokenHint:"encrypted server side",note:"DM send/read still needs platform approval."},error:null});
        await audit(db,{user:{id:st.user_id}},type+"_connected",st.workspace_id,{});
        return Response.redirect(base+"/#/app/channels?"+type+"=connected",302);
      }catch(e){ return fail(String(e.message||e).slice(0,300)); }
    }
    const channelRoute=path.match(/^\/api\/channels\/(whatsapp|facebook|instagram|website|telegram|tiktok|x)$/);
    if(channelRoute&&method==="PUT"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const type=channelRoute[1];
      if(type==="website"){ const w=await getWorkspace(db,wid); w.data.widget.enabled=true; await saveWorkspace(db,w); return json({ok:true}); }
      if(!env.META_TOKEN_ENCRYPTION_KEY) err(503,"meta_setup_required","Meta token encryption secret is not set yet.");
      const encryptedToken=await encryptToken(env,text(body.token,10,2000,"token"));
      const existing=(await docList(db,"channels",wid,20)).find(c=>c.type===type);
      await docPut(db,"channels",wid,{...(existing||{}),type,externalId:String(body.externalId||""),displayName:body.displayName||null,
        status:"pending",config:{encryptedToken,connectedAt:nowIso(),tokenHint:"encrypted server side"},error:null});
      return json({ok:true,status:"pending"});
    }
    if(channelRoute&&method==="DELETE"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const type=channelRoute[1];
      if(type==="website"){ const w=await getWorkspace(db,wid); w.data.widget.enabled=false; await saveWorkspace(db,w); return json({ok:true}); }
      const existing=(await docList(db,"channels",wid,20)).find(c=>c.type===type);
      if(existing&&type==="telegram"&&existing.config?.encryptedToken){ try{ const t=await decryptToken(env,existing.config.encryptedToken); await telegramApi(env,t,"deleteWebhook",{drop_pending_updates:false}); }catch{} }
      if(existing){ existing.status="not_connected"; existing.config={}; existing.externalId=null; existing.displayName=null;
        await docPut(db,"channels",wid,existing); }
      await audit(db,ctx,"channel_disconnected",wid,{channel:type});
      return json({ok:true});
    }

    // ---- inbox ----
    const chanName=(c)=>({whatsapp:"WhatsApp",facebook:"Facebook",instagram:"Instagram",website:"Website",telegram:"Telegram",tiktok:"TikTok",x:"X"}[c]||c);
    async function convShape(wid,c,contacts,msgs){
      const contact=contacts.find(x=>x.id===c.contactId);
      const mine=msgs.filter(m=>m.conversationId===c.id).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
      const last=mine[mine.length-1];
      return {id:c.id,contactId:c.contactId,name:contact?.name||"Customer",phone:contact?.phone||null,
        channel:chanName(c.channel),channelKey:c.channel,status:c.status,aiPaused:Boolean(c.aiPaused),
        humanReason:c.humanReason||null,aiReplies:mine.filter(m=>m.from==="ai").length,unread:c.unread||0,
        notSent:mine.some(m=>m.delivery==="not_connected"),lastMessage:last?.text||"",lastMessageAt:c.lastMessageAt||last?.createdAt||c.createdAt,
        lastFrom:last?.from||null,readAt:c.readAt||null};
    }
    if(path==="/api/inbox/conversations"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const [convs,contacts,msgs]=await Promise.all([docList(db,"conversations",wid,200),docList(db,"contacts",wid,500),docList(db,"messages",wid,800)]);
      const out=[];
      for(const c of convs) out.push(await convShape(wid,c,contacts,msgs));
      out.sort((a,b)=>String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)));
      return json({conversations:out});
    }
    const convRoute=path.match(/^\/api\/inbox\/conversations\/([0-9a-f-]{36})(\/reply)?$/i);
    if(convRoute){
      const wid=requireWorkspace(ctx,method!=="GET");
      const conv=await docGet(db,"conversations",convRoute[1],wid);
      if(!conv) err(404,"not_found","Conversation not found.");
      if(convRoute[2]&&method==="POST"){
        const txt=text(body.text,1,4000,"text");
        let delivery=conv.channel==="website"?"sent":"not_connected";
        if(delivery!=="sent"){
          const ch=(await docList(db,"channels",wid,20)).find(c=>c.type===conv.channel&&c.status==="connected");
          const contact=await docGet(db,"contacts",conv.contactId,wid);
          const recipient=contact?.metaSenderId||contact?.phone;
          if(ch&&recipient){ try{ if(conv.channel==="telegram") await sendTelegramMessage(env,ch,recipient,txt);
            else if(["whatsapp","facebook","instagram"].includes(conv.channel)) await sendMetaMessage(env,ch,recipient,txt);
            else throw new Error("not live"); delivery="sent"; }catch(e){ delivery="not_connected"; } }
        }
        const m=await docPut(db,"messages",wid,{conversationId:conv.id,from:"human",text:txt,delivery,author:ctx.user.name});
        conv.lastMessageAt=nowIso(); conv.unread=0; await docPut(db,"conversations",wid,conv);
        return json({ok:true,id:m.id,delivery,
          message:delivery==="sent"?"Reply sent.":"Saved, but not sent. Connect this channel first, or check its token/approval."});
      }
      if(method==="GET"){
        const [contacts,msgs]=await Promise.all([docList(db,"contacts",wid,1000),docList(db,"messages",wid,2000)]);
        const mine=msgs.filter(m=>m.conversationId===conv.id).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
        return json({conversation:await convShape(wid,conv,contacts,msgs),
          messages:mine.map(m=>({id:m.id,from:m.from,text:m.text,at:m.createdAt,by:m.by||null,author:m.author||null,delivery:m.delivery||null}))});
      }
      if(method==="PATCH"){
        if("read" in body){ conv.unread=body.read?0:conv.unread; conv.readAt=body.read?nowIso():conv.readAt; }
        if("aiPaused" in body) conv.aiPaused=Boolean(body.aiPaused);
        if(body.status) conv.status=body.status;
        await docPut(db,"conversations",wid,conv); return json({ok:true});
      }
    }

    // ---- website chat widget + legacy ----
    async function workspaceByWidgetKey(key){
      const rows=await all(db,"SELECT * FROM workspaces LIMIT 500");
      for(const r of rows){ const d=J(r.data,{}); if(d.widget?.key===key||r.subdomain===key||r.id===key) return {...r,data:d}; }
      return null;
    }
    async function chatStart(w){
      const tok=token32();
      const contact=await docPut(db,"contacts",w.id,{name:"Website visitor",phone:null,email:null,address:null,channel:"website",stage:"new",tags:[],notes:[],lastContactAt:nowIso()});
      const conv=await docPut(db,"conversations",w.id,{contactId:contact.id,channel:"website",status:"open",aiPaused:false,unread:0,lastMessageAt:nowIso()});
      await run(db,"INSERT INTO visitors(id,token_hash,workspace_id,contact_id,conversation_id,expires_at,created_at) VALUES(?,?,?,?,?,?,?)",
        uid(),await sha256hex(tok),w.id,contact.id,conv.id,addDays(0,30),nowIso());
      return {token:tok,contact,conv};
    }
    async function chatVisitor(tok){
      if(!tok) return null;
      return one(db,"SELECT * FROM visitors WHERE token_hash=? AND expires_at>?",await sha256hex(tok),nowIso());
    }
    async function chatMessage(w,visitor,msg){
      const startedAt=Date.now(), plannedDelayMs=botDelayMs(env);
      await docPut(db,"messages",w.id,{conversationId:visitor.conversation_id,from:"customer",text:msg,delivery:"sent"});
      const msgs=(await docList(db,"messages",w.id,2000)).filter(m=>m.conversationId===visitor.conversation_id)
        .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
      const history=msgs.slice(-21,-1).map(m=>({from:m.from,text:m.text}));
      const conv=await docGet(db,"conversations",visitor.conversation_id,w.id);
      let reply=null;
      if(w.data.autoReply!==false&&!conv?.aiPaused){
        const out=await aiReply(env,db,w,msg,history);
        await waitHumanDelay(env,startedAt,plannedDelayMs);
        reply=await docPut(db,"messages",w.id,{conversationId:visitor.conversation_id,from:"ai",text:out.reply,by:["cloudflare","gemini"].includes(out.decision)?"ai":"rules",delivery:"sent",delayMs:plannedDelayMs,language:out.language||null});
        w.data.credits.used=(w.data.credits.used||0)+1;
        w.data.credits.aiReplies=(w.data.credits.aiReplies||0)+1;
        await saveWorkspace(db,w);
        if(conv){ conv.status=out.needsHuman?"needs_human":"open"; conv.humanReason=out.needsHuman?"Needs team help":null; }
      }
      if(conv){ conv.lastMessageAt=nowIso(); conv.unread=(conv.unread||0)+1; await docPut(db,"conversations",w.id,conv); }
      return reply;
    }
    const widgetRoute=path.match(/^\/api\/chat\/([^/]+)\/(config|start|messages)$/);
    if(widgetRoute){
      const w=await workspaceByWidgetKey(decodeURIComponent(widgetRoute[1]));
      if(!w) err(404,"widget_not_found","Chat is not available.");
      checkWidgetOrigin(w);
      if(method==="OPTIONS") return new Response(null,{status:204,headers:cors()});
      if(!w.data.widget.enabled) err(404,"widget_not_found","Chat is not available.");
      const action=widgetRoute[2];
      if(action==="config"&&method==="GET")
        return json({colour:w.data.widget.colour,title:w.data.widget.title,agentOn:w.data.autoReply!==false,
          agentName:w.data.agent.agentName||w.business_name,business:w.business_name,
          greeting:w.data.agent.greeting||`Hello, welcome to ${w.business_name}. How can we help?`,branding:true});
      if(action==="start"&&method==="POST"){
        const {token}=await chatStart(w); return json({ok:true,token});
      }
      const visitor=await chatVisitor(req.headers.get("x-chat-token")||url.searchParams.get("visitorToken")||body.visitorToken||"");
      if(!visitor||visitor.workspace_id!==w.id) err(401,"chat_session_required","Chat session expired. Please start again.");
      if(action==="messages"&&method==="GET"){
        const msgs=(await docList(db,"messages",w.id,2000)).filter(m=>m.conversationId===visitor.conversation_id)
          .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
        return json({messages:msgs.map(m=>({id:m.id,from:m.from==="human"?"person":m.from,text:m.text,at:m.createdAt}))});
      }
      if(action==="messages"&&method==="POST"){
        const msg=text(body.text||body.message,1,4000,"text");
        const reply=await chatMessage(w,visitor,msg);
        return json({ok:true,reply:reply?{id:reply.id,from:"ai",text:reply.text}:null});
      }
    }
    if(path==="/api/website-chat/session"&&method==="POST"){
      const key=text(body.publicKey||body.subdomain||body.workspaceId,3,100,"publicKey");
      const w=await workspaceByWidgetKey(key);
      if(!w) err(404,"widget_not_found","Chat is not available.");
      checkWidgetOrigin(w);
      const {token}=await chatStart(w);
      return json({ok:true,visitorToken:token,token,workspaceId:w.id,businessName:w.business_name});
    }
    if(path==="/api/website-chat/message"&&method==="POST"){
      const visitor=await chatVisitor(body.visitorToken||"");
      if(!visitor) err(401,"chat_session_required","Chat session expired.");
      const w=await getWorkspace(db,visitor.workspace_id);
      if(!w) err(404,"widget_not_found","Chat is not available.");
      checkWidgetOrigin(w);
      const reply=await chatMessage(w,visitor,text(body.message,1,4000,"message"));
      return json({ok:true,reply:reply?.text||null});
    }
    if(path==="/api/website-chat/messages"&&method==="GET"){
      const visitor=await chatVisitor(url.searchParams.get("visitorToken")||"");
      if(!visitor) err(401,"chat_session_required","Chat session expired.");
      const w=await getWorkspace(db,visitor.workspace_id);
      if(!w) err(404,"widget_not_found","Chat is not available.");
      checkWidgetOrigin(w);
      const msgs=(await docList(db,"messages",visitor.workspace_id,2000)).filter(m=>m.conversationId===visitor.conversation_id)
        .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
      return json({messages:msgs.map(m=>({id:m.id,from:m.from,text:m.text,at:m.createdAt}))});
    }

    // ---- small tools ----
    const TOOL_KINDS={"quick-replies":"quick_replies","templates":"templates","flows":"flows","campaigns":"campaigns","support":"support"};
    const toolMatch=path.match(/^\/api\/(quick-replies|templates|flows|campaigns|support)(?:\/([0-9a-f-]{36})(\/send)?)?$/i);
    if(toolMatch){
      const kind=toolMatch[1],collection=TOOL_KINDS[kind],id=toolMatch[2],send=toolMatch[3];
      const wid=requireWorkspace(ctx,method!=="GET");
      if(!id&&method==="GET"){
        const items=await docList(db,collection,wid,500);
        if(kind==="campaigns"){
          const contacts=await docList(db,"contacts",wid,2000);
          const stages=["new","contacted","booked","ordered","won","lost"];
          const audience=stages.map(stage=>{ const inStage=contacts.filter(c=>c.stage===stage);
            return {stage,total:inStage.length,optedOut:inStage.filter(c=>c.optedOutAt).length,
              allowed:inStage.filter(c=>c.optInAt&&!c.optedOutAt).length}; });
          return json({items:items.map(i=>({id:i.id,name:i.name,body:i.body,stage:i.stage,status:i.status||"draft",createdAt:i.createdAt})),audience});
        }
        return json({items});
      }
      if(!id&&method==="POST"){
        let obj;
        if(kind==="quick-replies") obj={title:text(body.title,1,120,"title"),body:text(body.body,1,2000,"body")};
        else if(kind==="templates") obj={name:text(body.name,1,120,"name"),channel:body.channel||"whatsapp",body:text(body.body,1,4000,"body"),status:"draft"};
        else if(kind==="flows") obj={name:text(body.name,1,120,"name"),definition:{keywords:body.keywords||body.definition?.keywords||[],reply:body.reply||body.definition?.reply||""},enabled:true};
        else if(kind==="campaigns") obj={name:text(body.name,1,120,"name"),stage:body.stage||"new",body:text(body.body,1,4000,"body"),status:"draft"};
        else obj={subject:text(body.subject,1,200,"subject"),body:text(body.body,1,4000,"body"),status:"open",businessName:(await getWorkspace(db,wid))?.business_name||""};
        const saved=await docPut(db,collection,wid,obj);
        return json({ok:true,item:saved},201);
      }
      if(id&&send&&method==="POST"){
        if(kind==="campaigns")
          return json({error:"not_connected",message:"Campaign sending needs live WhatsApp and an approved Meta template. Nothing was sent."},409);
        return json({error:"not_connected",message:"Sending is not connected for this tool yet. Nothing was sent."},409);
      }
      if(id&&method==="PATCH"&&kind==="flows"){
        const f=await docGet(db,collection,id,wid); if(!f) err(404,"not_found","Flow not found.");
        if("enabled" in body) f.enabled=Boolean(body.enabled);
        Object.assign(f,body); f.id=id; await docPut(db,collection,wid,f); return json({ok:true,item:f});
      }
      if(id&&method==="DELETE"){ await docDel(db,collection,id,wid); return json({ok:true}); }
    }
    if(path==="/api/automations"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const saved=await docList(db,"automations",wid,100);
      const defaults=[["new_lead_reply","Reply to new leads"],["booking_reminder","Booking reminder"],
        ["order_update","Order update"],["payment_reminder","Payment reminder"],["review_request","Review request"]];
      return json({items:defaults.map(([type,name])=>({type,name,enabled:Boolean(saved.find(s=>s.type===type)?.enabled)})),
        emailConnected:Boolean(env.EMAIL_PROVIDER_API_KEY)});
    }
    if(path==="/api/automations"&&method==="PUT"){
      const wid=requireWorkspace(ctx,true);
      const existing=(await docList(db,"automations",wid,100)).find(s=>s.type===body.type);
      await docPut(db,"automations",wid,{...(existing||{}),type:text(body.type,1,60,"type"),enabled:Boolean(body.enabled)});
      return json({ok:true});
    }
    if(path==="/api/reports"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const [contacts,bookings,orders,msgs,convs]=await Promise.all([
        docList(db,"contacts",wid,2000),docList(db,"bookings",wid,1000),docList(db,"orders",wid,1000),
        docList(db,"messages",wid,3000),docList(db,"conversations",wid,1000)]);
      const days=[];
      for(let i=13;i>=0;i--){
        const day=new Date(Date.now()-i*86400000).toISOString().slice(0,10);
        days.push({day,received:msgs.filter(m=>m.from==="customer"&&String(m.createdAt).startsWith(day)).length,
          ai:msgs.filter(m=>m.from==="ai"&&String(m.createdAt).startsWith(day)).length});
      }
      const chanKeys=["whatsapp","facebook","instagram","website"];
      const stages=["new","contacted","booked","ordered","won","lost"].map(stage=>({stage,n:contacts.filter(c=>c.stage===stage).length}));
      const phones=orders.map(o=>o.phone).filter(Boolean);
      return json({
        totals:{leads:contacts.length,bookings:bookings.length,orders:orders.length,
          orderValue:Math.round(orders.reduce((n,o)=>n+Number(o.total||0),0)*100)/100,
          toPeople:convs.filter(c=>c.status==="needs_human").length,
          repeatCustomers:phones.filter((p,i)=>phones.indexOf(p)!==i).length},
        days,
        channels:chanKeys.map(ch=>({channel:ch,chats:convs.filter(c=>c.channel===ch).length,
          aiReplies:msgs.filter(m=>m.from==="ai"&&convs.find(c=>c.id===m.conversationId)?.channel===ch).length})),
        stages});
    }

    // ---- Ecommerce store connect (Shopify / WooCommerce / custom) ----
    if(path==="/api/ecommerce"&&method==="GET"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid); const view=workspaceView(w);
      const conns=await docList(db,"ecommerce_connections",wid,20);
      return json({allowed:view.services.find(x=>x.service==="ecommerce_sync")?.allowed||w.status==="trial",systems:ECOM_SYSTEMS,
        connections:conns.filter(c=>c.status!=="disconnected").map(c=>({id:c.id,system:c.system,label:c.label,storeUrl:c.storeUrl,status:c.status,
          keyHint:c.keyHint||null,lastSyncAt:c.lastSyncAt||null,lastTestAt:c.lastTestAt||null,lastWebhookAt:c.lastWebhookAt||null,lastError:c.lastError||null,
          counts:c.counts||null,webhookUrl:base+"/webhooks/ecommerce/"+c.id}))});
    }
    const ecomPut=path.match(/^\/api\/ecommerce\/(shopify|woocommerce|custom)$/);
    if(ecomPut&&method==="PUT"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const system=ecomPut[1]; const storeUrl=ecomStoreUrl(body.storeUrl,system,env);
      const existing=(await docList(db,"ecommerce_connections",wid,20)).find(c=>c.system===system&&c.status!=="disconnected");
      const oldSecrets=existing?await ecomSecrets(env,existing):{};
      const secrets={...oldSecrets}; let hasNew=false;
      for(const [k] of ECOM_SYSTEMS.find(x=>x.key===system).secrets) if(body.secrets?.[k]){ secrets[k]=String(body.secrets[k]).trim(); hasNew=true; }
      const required=system==="shopify"?["accessToken"]:system==="woocommerce"?["consumerKey","consumerSecret"]:["apiKey"];
      if(required.some(k=>!secrets[k])) err(400,"invalid_input","Enter the store API key/token. It is saved encrypted, never shown again.");
      if(!env.META_TOKEN_ENCRYPTION_KEY) err(503,"setup_required","Server encryption secret is not set yet. Store keys cannot be saved safely.");
      const saved=await docPut(db,"ecommerce_connections",wid,{...(existing||{}),system,label:ECOM_SYSTEMS.find(x=>x.key===system).name,
        storeUrl,status:existing?.status==="connected"&&!hasNew?"connected":"pending",keyHint:"saved encrypted",
        encryptedSecrets:await encryptToken(env,JSON.stringify(secrets)),lastError:null});
      await audit(db,ctx,"ecommerce_connected",wid,{system,storeUrl});
      return json({ok:true,id:saved.id,webhookUrl:base+"/webhooks/ecommerce/"+saved.id,
        message:"Saved. Tap Test connection, then Sync products and orders. Add the webhook address in your store for live orders."});
    }
    const ecomAction=path.match(/^\/api\/ecommerce\/([0-9a-f-]{36})\/(test|sync|disconnect|log)$/i);
    if(ecomAction){
      const wid=requireWorkspace(ctx,method!=="GET");
      const conn=await docGet(db,"ecommerce_connections",ecomAction[1],wid);
      if(!conn) err(404,"not_found","Store connection not found.");
      const action=ecomAction[2]; const secrets=await ecomSecrets(env,conn);
      if(action==="log"&&method==="GET"){
        const log=(await docList(db,"ecommerce_log",wid,200)).filter(l=>l.connectionId===conn.id);
        return json({log:log.map(l=>({ok:l.ok,object:l.object,message:l.message,at:l.createdAt}))});
      }
      if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      if(action==="disconnect"&&method==="POST"){
        conn.status="disconnected"; conn.encryptedSecrets=null; conn.keyHint=null;
        await docPut(db,"ecommerce_connections",wid,conn); return json({ok:true});
      }
      if((action==="test"||action==="sync")&&method==="POST"){
        try{
          let shopName=null,products=[],orders=[];
          if(conn.system==="shopify"){
            const shop=await ecomFetch(env,conn,secrets,"/admin/api/2024-10/shop.json"); shopName=shop.shop?.name||null;
            if(action==="sync"){ products=(await ecomFetch(env,conn,secrets,"/admin/api/2024-10/products.json?limit=100")).products||[];
              orders=(await ecomFetch(env,conn,secrets,"/admin/api/2024-10/orders.json?status=any&limit=50")).orders||[]; }
          }else if(conn.system==="woocommerce"){
            products=await ecomFetch(env,conn,secrets,"/wp-json/wc/v3/products?per_page="+(action==="sync"?"100":"1"));
            if(action==="sync") orders=await ecomFetch(env,conn,secrets,"/wp-json/wc/v3/orders?per_page=50");
          }else{
            const ping=await ecomFetch(env,conn,secrets,"/products"); products=Array.isArray(ping)?ping:(ping.products||[]);
            if(action==="sync"){ const od=await ecomFetch(env,conn,secrets,"/orders"); orders=Array.isArray(od)?od:(od.orders||[]); }
            else products=products.slice(0,1);
          }
          conn.status="connected"; conn.lastError=null; conn.lastTestAt=nowIso(); if(shopName) conn.label=shopName;
          let counts=null;
          if(action==="sync"){ counts=await ecomUpsert(db,wid,conn.system,products,orders); conn.counts=counts; conn.lastSyncAt=nowIso(); }
          await docPut(db,"ecommerce_connections",wid,conn);
          const message=action==="test"?("Connection works"+(shopName?": "+shopName:"")+"."):`Sync done: ${counts.productsAdded} products added, ${counts.productsUpdated} updated, ${counts.ordersAdded} orders added, ${counts.ordersUpdated} updated. AI now knows these prices.`;
          await docPut(db,"ecommerce_log",wid,{connectionId:conn.id,ok:true,object:action,message});
          return json({ok:true,message,counts});
        }catch(e){
          conn.status="error"; conn.lastError=String(e.message||e).slice(0,300); await docPut(db,"ecommerce_connections",wid,conn);
          await docPut(db,"ecommerce_log",wid,{connectionId:conn.id,ok:false,object:action,message:conn.lastError});
          return json({ok:false,message:conn.lastError});
        }
      }
    }
    // ---- ERP ----
    const ERP_SYSTEMS=[
      {key:"hubspot",name:"HubSpot",objects:["contacts","deals"],receives:["contacts"],needsUrl:false,secrets:[["apiKey","API key"]],settings:[],mapping:{}},
      {key:"salesforce",name:"Salesforce",objects:["contacts","orders"],receives:["contacts"],needsUrl:true,secrets:[["token","Access token"]],settings:[],mapping:{}},
      {key:"zoho",name:"Zoho",objects:["contacts","invoices"],receives:["contacts"],needsUrl:false,secrets:[["token","Access token"]],settings:[],mapping:{}},
      {key:"gohighlevel",name:"GoHighLevel",objects:["contacts","bookings"],receives:["contacts"],needsUrl:false,secrets:[["apiKey","API key"]],settings:[["locationId","Location ID"]],mapping:{}},
      {key:"odoo",name:"Odoo",objects:["contacts","orders","invoices"],receives:["orders"],needsUrl:true,secrets:[["apiKey","API key"]],settings:[["database","Database"]],mapping:{}},
      {key:"erpnext",name:"ERPNext",objects:["contacts","orders","invoices"],receives:["orders"],needsUrl:true,secrets:[["apiKey","API key"],["apiSecret","API secret"]],settings:[],mapping:{}},
      {key:"sap",name:"SAP",objects:["orders","invoices"],receives:["orders"],needsUrl:true,secrets:[["token","Access token"]],settings:[],mapping:{}},
      {key:"custom",name:"Custom API / Webhook",objects:["contacts","bookings","orders","invoices"],receives:["contacts","orders"],needsUrl:true,secrets:[["apiKey","API key"]],settings:[],mapping:{}},
    ];
    if(path==="/api/erp"&&method==="GET"){
      const wid=requireWorkspace(ctx); const w=await getWorkspace(db,wid);
      const view=workspaceView(w);
      const connections=await docList(db,"erp_connections",wid,50);
      return json({allowed:view.services.find(s=>s.service==="erp_sync")?.allowed||false,systems:ERP_SYSTEMS,
        fields:{contacts:["name","phone","email","address"],bookings:["name","phone","service","startsAt"],
          orders:["reference","name","phone","total","status"],invoices:["number","customerName","total","status"]},
        connections:connections.map(c=>({id:c.id,system:c.system,label:c.label||c.system,direction:c.direction||"both",
          objects:c.objects||[],status:c.status,lastSyncAt:c.lastSyncAt||null,lastError:c.lastError||null,
          keyHint:c.keyHint||null,baseUrl:c.baseUrl||"",settings:c.settings||{},fieldMap:c.fieldMap||{}}))});
    }
    const erpPut=path.match(/^\/api\/erp\/([a-z]+)$/);
    if(erpPut&&method==="PUT"&&ERP_SYSTEMS.some(s=>s.key===erpPut[1])){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const existing=(await docList(db,"erp_connections",wid,50)).find(c=>c.system===erpPut[1]);
      const hasSecret=body.secrets&&Object.values(body.secrets).some(v=>v);
      let encryptedSecrets=existing?.encryptedSecrets||null;
      if(hasSecret){
        if(!env.META_TOKEN_ENCRYPTION_KEY) err(503,"setup_required","Server encryption secret is not set yet. ERP keys cannot be saved safely.");
        encryptedSecrets=await encryptToken(env,JSON.stringify(body.secrets));
      }
      const saved=await docPut(db,"erp_connections",wid,{...(existing||{}),system:erpPut[1],
        label:ERP_SYSTEMS.find(s=>s.key===erpPut[1]).name,direction:body.direction||"both",
        objects:body.objects||[],baseUrl:body.baseUrl||"",settings:body.settings||{},fieldMap:body.fieldMap||{},
        status:"pending",keyHint:hasSecret?"saved encrypted":existing?.keyHint||null,encryptedSecrets,lastError:null});
      return json({ok:true,id:saved.id});
    }
    const erpAction=path.match(/^\/api\/erp\/([0-9a-f-]{36})\/(test|sync|disconnect|log)$/i);
    if(erpAction){
      const wid=requireWorkspace(ctx,method!=="GET");
      const conn=await docGet(db,"erp_connections",erpAction[1],wid);
      if(!conn) err(404,"not_found","ERP connection not found.");
      const action=erpAction[2];
      if(action==="log"&&method==="GET"){
        const log=(await docList(db,"erp_log",wid,200)).filter(l=>l.connectionId===conn.id);
        return json({log:log.map(l=>({ok:l.ok,object:l.object,message:l.message,at:l.createdAt}))});
      }
      if(action==="disconnect"&&method==="POST"){
        conn.status="disconnected"; conn.encryptedSecrets=null; conn.keyHint=null;
        await docPut(db,"erp_connections",wid,conn); return json({ok:true});
      }
      if((action==="test"||action==="sync")&&method==="POST"){
        const message="ERP live sync adapter is not enabled yet. Settings are saved safely. No data was sent.";
        await docPut(db,"erp_log",wid,{connectionId:conn.id,ok:false,object:action,message});
        return json({ok:false,message});
      }
    }
    // ---- team / export / audit ----
    if(path==="/api/team"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const members=await all(db,"SELECT m.id,u.full_name AS name,u.email,m.role,u.mfa_enabled_at FROM members m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=?",wid);
      const invites=await all(db,"SELECT id,email,role,expires_at AS expiresAt FROM links WHERE workspace_id=? AND kind='team_invite' AND used_at IS NULL AND expires_at>?",wid,nowIso());
      return json({members:members.map(m=>({id:m.id,name:m.name,email:m.email,role:m.role,mfaEnabled:Boolean(m.mfa_enabled_at)})),invites});
    }
    if(path==="/api/team/invites"&&method==="POST"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const mail=emailOf(body.email),role=["admin","agent","viewer"].includes(body.role)?body.role:"agent";
      const tok=token32();
      await run(db,"INSERT INTO links(id,kind,token_hash,workspace_id,email,role,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)",
        uid(),"team_invite",await sha256hex(tok),wid,mail,role,addDays(0,7),nowIso());
      await audit(db,ctx,"team_invite_created",wid,{email:mail,role});
      return json({ok:true,link:base+"/#/invite/"+tok},201);
    }
    const memberRoute=path.match(/^\/api\/team\/members\/([0-9a-f-]{36})$/i);
    if(memberRoute&&(method==="PATCH"||method==="DELETE")){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      const m=await one(db,"SELECT * FROM members WHERE id=? AND workspace_id=?",memberRoute[1],wid);
      if(!m) err(404,"not_found","Member not found.");
      if(m.role==="owner") err(403,"not_allowed","Owner cannot be changed here.");
      if(method==="PATCH"){
        const role=["owner","admin","agent","viewer"].includes(body.role)?body.role:m.role;
        await run(db,"UPDATE members SET role=? WHERE id=?",role,m.id);
      }else await run(db,"DELETE FROM members WHERE id=?",m.id);
      await audit(db,ctx,method==="PATCH"?"team_role_changed":"team_member_removed",wid,{memberId:m.id});
      return json({ok:true});
    }
    const inviteRoute=path.match(/^\/api\/team\/invites\/([0-9a-f-]{36})$/i);
    if(inviteRoute&&method==="DELETE"){
      const wid=requireWorkspace(ctx,true); if(!boss(ctx)) err(403,"not_allowed","Only owner or admin.");
      await run(db,"DELETE FROM links WHERE id=? AND workspace_id=?",inviteRoute[1],wid);
      return json({ok:true});
    }
    const exportRoute=path.match(/^\/api\/export\/(contacts|bookings|orders|invoices)$/);
    if(exportRoute&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const kind=exportRoute[1];
      const collection=kind==="invoices"?"customer_invoices":kind;
      const items=await docList(db,collection,wid,1000);
      const columns=kind==="contacts"?["name","phone","email","stage","channel","createdAt"]
        :kind==="bookings"?["reference","name","phone","service","startsAt","status"]
        :kind==="orders"?["reference","name","phone","total","currency","status","createdAt"]
        :["number","customerName","total","currency","status","dueDate"];
      return json({columns,rows:items.map(i=>columns.map(c=>i[c]??""))});
    }
    if(path==="/api/audit"&&method==="GET"){
      const wid=requireWorkspace(ctx);
      const rows=await all(db,"SELECT a.action,a.created_at AS at,u.full_name AS actor FROM audit a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.workspace_id=? ORDER BY a.created_at DESC LIMIT 100",wid);
      return json({entries:rows.map(r=>({at:r.at,actor:r.actor||"System",action:r.action}))});
    }

    if(path.startsWith("/api/")) return json({error:"not_connected",message:"This route is not connected in the Cloudflare API yet.",route:method+" "+path},501);
    return json({error:"not_found",message:"Not found."},404);
  }catch(e){
    if(e instanceof HttpError) return json({error:e.code,message:e.message,fields:e.fields||{}},e.status);
    console.error("climeam api error",String(e?.stack||e).slice(0,1000));
    return json({error:"server_error",message:"Something went wrong on the server. Please try again."},500);
  }
}

// Deadline wrapper: a dashboard/API route must answer, never hang. If the
// inner handler is still running at the deadline, return a clear 503 the
// frontend turns into "slow or offline" + Try again (instead of stuck
// loading). AI/chat/webhook routes get longer. Timing header for diagnosis.
export async function handle(req,env,execCtx){
  const url=new URL(req.url), path=url.pathname;
  const slow=/ai|chat|webhook|test-reply/.test(path);
  const deadline=slow?25000:/dashboard|client\/home/.test(path)?9000:12000;
  const t0=Date.now();
  let timer;
  const timeout=new Promise(resolve=>{ timer=setTimeout(()=>resolve(new Response(JSON.stringify({error:"slow_timeout",message:"This is taking too long. Please tap Try again.",fields:{}}),{status:503,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Climeam-Version":VERSION,"X-Climeam-Ms":String(Date.now()-t0)}})),deadline); });
  try{
    const res=await Promise.race([handleInner(req,env,execCtx),timeout]);
    const headers=new Headers(res.headers); headers.set("X-Climeam-Ms",String(Date.now()-t0));
    return new Response(res.body,{status:res.status,headers});
  } finally { clearTimeout(timer); }
}
