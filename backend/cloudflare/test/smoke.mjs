// Smoke test against a running local Worker: node smoke.mjs http://127.0.0.1:8799
const BASE = process.argv[2] || "http://127.0.0.1:8799";
let pass = 0, fail = 0;
async function call(method, path, body, token, headers = {}) {
  const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}
function check(name, cond, extra = "") { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } }

const health = await call("GET", "/api/health");
check("health cloudflare ai", health.data.ok && health.data.database === "connected" && health.data.version === "0.9.9-cloudflare-website-chat-cors" && health.data.botReplyDelayMs?.min===5000 && health.data.botReplyDelayMs?.max===10000 && health.data.botReplyDelayMs?.random===true && health.data.connections.adminNoPassword === true && health.data.aiProvider === "cloudflare" && health.data.aiModel === "@cf/meta/llama-3.1-8b-instruct-fp8-fast", JSON.stringify(health.data).slice(0, 200));
const bootStatus = await call("GET", "/api/admin/bootstrap/status");
check("admin bootstrap status no token", bootStatus.data.ok && bootStatus.data.tokenRequired === false && bootStatus.data.passwordRequired === false && bootStatus.data.adminNoPassword === true && bootStatus.data.adminUrl.endsWith("/admin"), JSON.stringify(bootStatus.data));
const wrongAdmin = await call("POST", "/api/admin/bootstrap", { email: "other@test.example", password: "Test-Admin-Pass-2026!", name: "Other" });
check("bootstrap owner email only", wrongAdmin.status === 403 || wrongAdmin.data.error === "admin_exists", wrongAdmin.status + " " + JSON.stringify(wrongAdmin.data));
const boot = await call("POST", "/api/admin/bootstrap", { email: "saad@climeam.com", password: "Test-Admin-Pass-2026!", name: "Saad" });
check("admin bootstrap no token (or exists)", (boot.status === 201 && Boolean(boot.data.sessionToken)) || boot.data.error === "admin_exists", JSON.stringify(boot.data));
if (boot.data.sessionToken) {
  check("bootstrap sets session cookie", (boot.headers.get("set-cookie") || "").includes("HttpOnly"), boot.headers.get("set-cookie") || "none");
  const bootMe = await call("GET", "/api/auth/me", null, boot.data.sessionToken);
  check("bootstrap session persists", bootMe.data.signedIn && bootMe.data.user.isCompanyAdmin, JSON.stringify(bootMe.data).slice(0, 200));
  const again = await call("POST", "/api/admin/bootstrap", { email: "saad@climeam.com", password: "Another-Admin-Pass-2026!", name: "Saad" });
  check("bootstrap closed after first admin", again.status === 409 && again.data.error === "admin_exists", again.status + " " + JSON.stringify(again.data));
}
const adminLogin = await call("POST", "/api/auth/login", { email: "saad@climeam.com", password: "Test-Admin-Pass-2026!" });
check("admin login returns user for instant redirect", Boolean(adminLogin.data.sessionToken) && adminLogin.data.signedIn && adminLogin.data.user.isCompanyAdmin, JSON.stringify(adminLogin.data).slice(0,200));
const admin = adminLogin.data.sessionToken;
const me = await call("GET", "/api/auth/me", null, admin);
check("admin me", me.data.signedIn && me.data.user.isCompanyAdmin, JSON.stringify(me.data).slice(0, 200));
const staleMe = await call("GET", "/api/auth/me", null, "stale-invalid-token");
check("stale session signed out + cookie cleared", staleMe.data.signedIn === false && (staleMe.headers.get("set-cookie") || "").includes("Max-Age=0"), JSON.stringify(staleMe.data));
check("version header matches health", health.headers.get("x-climeam-version") === health.data.version, health.headers.get("x-climeam-version") || "none");
const cookieFallback = await call("GET", "/api/auth/me", null, "stale-invalid-token", { Cookie: "__Host-climeam_session=" + admin });
check("stale bearer does not hide valid cookie", cookieFallback.data.signedIn && cookieFallback.data.user.isCompanyAdmin && cookieFallback.data.sessionToken === admin, JSON.stringify(cookieFallback.data).slice(0,200));
const freshMe = await call("GET", "/api/auth/me");
check("fresh no-session signed out", freshMe.data.signedIn === false, JSON.stringify(freshMe.data));
const staleDash = await call("GET", "/api/admin/dashboard", null, "stale-invalid-token");
check("stale dashboard 401 fast", staleDash.status === 401, staleDash.status);
const seed = await call("POST", "/api/admin/seed", {}, admin);
check("seed workspaces", seed.data.ok, JSON.stringify(seed.data));
const dash = await call("GET", "/api/admin/dashboard", null, admin);
check("admin dashboard", Array.isArray(dash.data.customers) && dash.data.customers.length >= 2, JSON.stringify(dash.data.totals));
const adminPage = await call("GET", "/admin/customers");
check("server-rendered admin customers no SPA", adminPage.status===200 && String(adminPage.data).includes("Company Admin") && String(adminPage.data).includes("Customers") && !String(adminPage.data).includes("Loading"), String(adminPage.data).slice(0,200));
check("server admin shows Meat & Co.", String(adminPage.data).includes("Meat &amp; Co."), String(adminPage.data).slice(0,300));
check("server admin Manage button", String(adminPage.data).includes("/admin/customer/") && String(adminPage.data).includes("Manage"));
const meat = dash.data.customers.find(c => c.workspace.businessName === "Meat & Co.");
check("Meat & Co. 300 credits", meat && meat.credits.limit === 300 && meat.credits.remaining === 300, JSON.stringify(meat?.credits));
const premier = dash.data.customers.find(c => c.workspace.businessName === "Premier Pro Demo");
check("Premier Pro 2000 credits", premier && premier.workspace.planKey === "pro" && premier.credits.limit === 2000, JSON.stringify(premier?.credits));
check("Premier all service access", premier && premier.services.length >= 39 && premier.services.every(x => x.allowed), JSON.stringify(premier?.services?.filter(x=>!x.allowed)));
// v0.9.0 full admin manage per client (server page + form save)
const managePage = await call("GET", "/admin/customer/" + meat.workspace.id);
check("admin manage page services+permissions", managePage.status===200 && String(managePage.data).includes("Services this client gets") && String(managePage.data).includes("Work permissions") && String(managePage.data).includes("Save all changes") && String(managePage.data).includes('name="service_whatsapp"'), String(managePage.data).slice(0,200));
const form = new URLSearchParams({planKey:"growth",status:"active",creditLimit:"1500",creditUsed:"25",walletUsd:"12.50",creditEndDate:"2027-03-01",crmLevel:"advanced",teamSeats:"7",aiLimitUsd:"25",note:"VIP test",autoReply:"on",autoBilling:"on",widgetEnabled:"on",service_whatsapp:"on",service_booking:"on",perm_canConnectChannels:"on",perm_canEditAi:"on"});
const saveRes = await fetch(BASE + "/admin/customer/" + meat.workspace.id + "/save", {method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form,redirect:"manual"});
check("admin manage save redirects saved", saveRes.status===303 && (saveRes.headers.get("location")||"").includes("saved=1"), saveRes.status+" "+saveRes.headers.get("location"));
const dash2 = await call("GET", "/api/admin/dashboard", null, admin);
const meat2 = dash2.data.customers.find(c => c.workspace.id === meat.workspace.id);
check("manage saved plan/status/credits", meat2.workspace.planKey==="growth" && meat2.workspace.status==="active" && meat2.credits.limit===1500 && meat2.credits.used===25 && meat2.credits.walletUsd===12.5, JSON.stringify(meat2?.credits));
check("manage saved services toggle", meat2.services.find(x=>x.service==="whatsapp").allowed===true && meat2.services.find(x=>x.service==="instagram").allowed===false && meat2.services.find(x=>x.service==="booking").allowed===true, JSON.stringify(meat2?.services?.slice(0,5)));
check("manage saved permissions", meat2.permissions.canConnectChannels===true && meat2.permissions.canManageBilling===false && meat2.permissions.canUseCampaigns===false, JSON.stringify(meat2?.permissions));
check("manage saved limits", meat2.crmOverride==="advanced" && meat2.seatsOverride===7 && meat2.aiLimitUsd===25 && meat2.note==="VIP test", JSON.stringify({crm:meat2.crmOverride,seats:meat2.seatsOverride,ai:meat2.aiLimitUsd,note:meat2.note}));

// v0.8.7 owner direction: admin opens with NO password/code/token at all.
const openAdmin = await call("POST", "/api/admin/open", {});
check("admin opens no password", openAdmin.status === 200 && openAdmin.data.adminNoPassword === true && Boolean(openAdmin.data.sessionToken) && openAdmin.data.signedIn && openAdmin.data.user.isCompanyAdmin && openAdmin.data.user.email === "saad@climeam.com", JSON.stringify(openAdmin.data).slice(0,200));
check("admin open sets session cookie", (openAdmin.headers.get("set-cookie") || "").includes("HttpOnly"), openAdmin.headers.get("set-cookie") || "none");
const openMe = await call("GET", "/api/auth/me", null, openAdmin.data.sessionToken);
check("admin open session persists", openMe.data.signedIn && openMe.data.user.isCompanyAdmin, JSON.stringify(openMe.data).slice(0,200));
const openDash = await call("GET", "/api/admin/dashboard", null, openAdmin.data.sessionToken);
check("admin open dashboard loads", Array.isArray(openDash.data.customers) && openDash.data.customers.length >= 2, JSON.stringify(openDash.data.totals));
const openAgain = await call("POST", "/api/admin/open", {});
check("admin open again no password", openAgain.status === 200 && Boolean(openAgain.data.sessionToken), JSON.stringify(openAgain.data).slice(0,160));
// owner recovery: enabled only when OWNER_RECOVERY_SECRET is set in the server env
const recStatus = await call("GET", "/api/admin/bootstrap/status");
check("owner admin exists in status", recStatus.data.adminExists && recStatus.data.ownerExists && recStatus.data.ownerIsAdmin, JSON.stringify(recStatus.data));
const wrongAdminPw = await call("POST", "/api/auth/login", { email: "saad@climeam.com", password: "Wrong-Admin-Pass-2026!" });
check("admin wrong password is 401", wrongAdminPw.status === 401, wrongAdminPw.status + " " + JSON.stringify(wrongAdminPw.data));
if (recStatus.data.recoveryEnabled) {
  const badCode = await call("POST", "/api/admin/recover", { email: "saad@climeam.com", password: "Recovered-Owner-Pass-2026!", recoveryCode: "wrong-recovery-code-000000000000" });
  check("recovery wrong code is 403", badCode.status === 403, badCode.status + " " + JSON.stringify(badCode.data));
  const rec = await call("POST", "/api/admin/recover", { email: "saad@climeam.com", password: "Recovered-Owner-Pass-2026!", recoveryCode: process.env.OWNER_RECOVERY_SECRET });
  check("owner recovery resets + session", Boolean(rec.data.sessionToken) && rec.data.recoverySecretStillSet === true, JSON.stringify(rec.data).slice(0,200));
  const recMe = await call("GET", "/api/auth/me", null, rec.data.sessionToken);
  check("recovery session is admin", recMe.data.signedIn && recMe.data.user.isCompanyAdmin, JSON.stringify(recMe.data).slice(0,200));
  const recDash = await call("GET", "/api/admin/dashboard", null, rec.data.sessionToken);
  check("recovery admin dashboard + Premier", Array.isArray(recDash.data.customers) && recDash.data.customers.some(c => c.workspace.businessName === "Premier Pro Demo"), JSON.stringify(recDash.data.totals));
  const oldPw = await call("POST", "/api/auth/login", { email: "saad@climeam.com", password: "Test-Admin-Pass-2026!" });
  check("old admin password stops working", oldPw.status === 401, String(oldPw.status));
  const newPw = await call("POST", "/api/auth/login", { email: "saad@climeam.com", password: "Recovered-Owner-Pass-2026!" });
  check("new admin password login", Boolean(newPw.data.sessionToken), JSON.stringify(newPw.data).slice(0,160));
} else {
  const recOff = await call("POST", "/api/admin/recover", { email: "saad@climeam.com", password: "Recovered-Owner-Pass-2026!", recoveryCode: "anything-0000000000000000000000" });
  check("recovery off without Cloudflare secret", recOff.status === 404 && recOff.data.error === "recovery_disabled", recOff.status + " " + JSON.stringify(recOff.data));
}

const reg = await call("POST", "/api/auth/register", { name: "Test Owner", businessName: "Test Clinic", industry: "clinic", email: "owner@test.example", password: "Test-Client-Pass-2026!", acceptTerms: true, timezone: "Asia/Dhaka" });
check("client register (or exists)", Boolean(reg.data.sessionToken) || reg.data.error === "account_exists", JSON.stringify(reg.data));
let client = reg.data.sessionToken;
if (!client) { const l = await call("POST", "/api/auth/login", { email: "owner@test.example", password: "Test-Client-Pass-2026!" }); client = l.data.sessionToken; }
check("client login", Boolean(client));
const dup = await call("POST", "/api/auth/register", { name: "Test Owner", businessName: "Test Clinic", industry: "clinic", email: "owner@test.example", password: "Test-Client-Pass-2026!", acceptTerms: true, timezone: "Asia/Dhaka" });
check("duplicate register is 409 not 500", dup.status === 409 && dup.data.error === "account_exists", dup.status + " " + JSON.stringify(dup.data));
const wrong = await call("POST", "/api/auth/login", { email: "owner@test.example", password: "Wrong-Client-Pass-2026!" });
check("wrong password is 401 not 500", wrong.status === 401, wrong.status + " " + JSON.stringify(wrong.data));
const cme = await call("GET", "/api/auth/me", null, client);
const wid = cme.data.workspaceId;
check("client workspace", Boolean(wid), JSON.stringify(cme.data).slice(0, 200));
for (const [name, path] of [["client dashboard", `/api/client/workspaces/${wid}/dashboard`], ["setup", "/api/setup"], ["pending", "/api/pending"],
  ["channels", "/api/channels"], ["billing", "/api/billing"], ["reports", "/api/reports"], ["contacts", "/api/crm/contacts"],
  ["inbox", "/api/inbox/conversations"], ["bookings", "/api/bookings"], ["orders", "/api/orders"], ["invoices", "/api/invoices"],
  ["team", "/api/team"], ["erp", "/api/erp"], ["automations", "/api/automations"], ["campaigns", "/api/campaigns"], ["audit", "/api/audit"]]) {
  const r = await call("GET", path, null, client);
  check(name, r.status === 200, r.status + " " + JSON.stringify(r.data).slice(0, 160));
}
const channels = await call("GET", "/api/channels", null, client);
check("channels meta urls", channels.data.server.webhookUrl.endsWith("/webhooks/meta") && channels.data.channels.length === 7, JSON.stringify(channels.data.server));
check("page selector fields", channels.data.selectedPage===null && Array.isArray(channels.data.pendingPages), JSON.stringify(channels.data.selectedPage));
const syncIg = await call("POST", "/api/channels/meta/sync-instagram", {}, client);
check("sync instagram needs facebook first", syncIg.status===409 && syncIg.data.error==="facebook_not_connected", syncIg.status+" "+JSON.stringify(syncIg.data));
const selPage = await call("POST", "/api/channels/meta/select-page", {pageId:"1"}, client);
check("select page needs pending", selPage.status===409 && selPage.data.error==="no_pending_pages", selPage.status+" "+JSON.stringify(selPage.data));
check("instagram messaging scope enabled", ["pages_manage_metadata","pages_read_engagement","pages_messaging","instagram_basic","instagram_manage_messages"].every(x=>channels.data.server.metaScopes.instagram.includes(x)) && !channels.data.server.metaScopes.instagram.includes("instagram_business") && channels.data.server.instagramMessagingScope==="requested", JSON.stringify(channels.data.server.metaScopes));
check("FLB config id + 60d token", channels.data.server.metaConfigId==="1736035434978896" && channels.data.server.metaTokenExpiryDays===60, JSON.stringify(channels.data.server));
check("channel token warning fields", channels.data.channels.filter(x=>x.type!=="website").every(x=>"tokenExpiresAt" in x && "tokenWarning" in x), JSON.stringify(channels.data.channels));
const contact = await call("POST", "/api/crm/contacts", { name: "Rahim", phone: "01700000000", optIn: true }, client);
check("create contact", contact.status === 201, JSON.stringify(contact.data));
const order = await call("POST", "/api/orders", { name: "Rahim", phone: "01700000000", items: [{ name: "Beef", quantity: 2, unitPrice: 800 }], deliveryCharge: 60 }, client);
check("create order total", order.data.order?.total === 1660, JSON.stringify(order.data).slice(0, 200));
const inv = await call("POST", "/api/invoices", { orderId: order.data.order.id }, client);
check("invoice from order", Boolean(inv.data.invoice?.number), JSON.stringify(inv.data).slice(0, 200));
const booking = await call("POST", "/api/bookings", { name: "Rahim", phone: "01700000000", service: "Checkup", date: "2027-01-05", time: "10:00" }, client);
check("create booking", Boolean(booking.data.booking?.reference), JSON.stringify(booking.data).slice(0, 200));
const pack = await call("POST", "/api/billing/pack", { packs: 1 }, client);
check("credit pack invoice", pack.data.invoice?.total === 19, JSON.stringify(pack.data).slice(0, 200));
const aiT0 = Date.now();
const ai = await call("POST", "/api/ai/test-reply", { message: "What is your price?" }, client);
const aiMs = Date.now() - aiT0;
check("ai test reply cloudflare", Boolean(ai.data.reply?.text) && ai.data.decision === "cloudflare" && ai.data.reply.provider === "cloudflare", JSON.stringify(ai.data).slice(0, 200));
check("bot reply delay 5-10s random", ai.data.delayMs>=5000 && ai.data.delayMs<=10000 && aiMs>=4900 && aiMs<=12500, `delayMs=${ai.data.delayMs} elapsed=${aiMs}`);
check("bot never says AI assistant", !/ai assistant|i am an ai|as an ai|chatbot/i.test(ai.data.reply.text), ai.data.reply.text);
const aiBn = await call("POST", "/api/ai/test-reply", { message: "আসসালামু আলাইকুম, দাম কত?" }, client);
check("bangla reply language", aiBn.data.reply.language==="bangla" && /[\u0980-\u09FF]/.test(aiBn.data.reply.text), JSON.stringify(aiBn.data.reply).slice(0,200));
const aiBl = await call("POST", "/api/ai/test-reply", { message: "bhai dam koto, delivery kobe hobe?" }, client);
check("banglish reply language", aiBl.data.reply.language==="banglish" && !/ai assistant/i.test(aiBl.data.reply.text), JSON.stringify(aiBl.data.reply).slice(0,200));
// v0.9.6 human order flow: price short -> order? -> name -> address -> phone -> total+delivery -> confirm
await call("PUT", "/api/setup/agent", { currency: "BDT", deliveryFee: 100, delivery: "Dhaka 100, Gazipur/Tongi 150", payment: "Cash on delivery" }, client);
await call("POST", "/api/setup/products", { name: "Beef Bone-In", price: 899, unit: "kg", description: "Bone-in curry cut" }, client);
const ofHist = [];
async function ofStep(message) {
  const r = await call("POST", "/api/ai/test-reply", { message, history: ofHist }, client);
  ofHist.push({ from: "customer", text: message }, { from: "ai", text: r.data.reply.text });
  return r;
}
const of1 = await ofStep("Beef Bone-In 2kg price koto?");
check("order flow price short + ask order", of1.data.decision === "order_price" && of1.data.reply.text.includes("899") && of1.data.reply.text.includes("1,798") && /order korte chan/i.test(of1.data.reply.text) && of1.data.reply.text.length < 120, of1.data.reply.text);
const of2 = await ofStep("ji, nibo");
check("order flow yes asks name only", /nam ta bolun/i.test(of2.data.reply.text) && !/address|phone/i.test(of2.data.reply.text), of2.data.reply.text);
const of3 = await ofStep("Rahim Uddin");
check("order flow name then address only", /delivery address/i.test(of3.data.reply.text) && !/phone/i.test(of3.data.reply.text), of3.data.reply.text);
const of4 = await ofStep("House 5, Road 2, Uttara, Dhaka");
check("order flow address then phone only", /phone number/i.test(of4.data.reply.text), of4.data.reply.text);
const of5 = await ofStep("01712345678");
check("order flow total with delivery", of5.data.reply.text.includes("1,798") && of5.data.reply.text.includes("100") && of5.data.reply.text.includes("1,898") && /confirm korte yes/i.test(of5.data.reply.text), of5.data.reply.text);
const of6 = await ofStep("yes");
check("order flow confirm creates order", of6.data.decision === "order_confirmed" && /order confirm hoyeche/i.test(of6.data.reply.text) && /ORD-/.test(of6.data.reply.text), of6.data.reply.text);
const ordersAfter = await call("GET", "/api/orders", null, client);
check("chat order saved with total", ordersAfter.data.orders.some(o => o.total === 1898 && o.name === "Rahim Uddin" && o.phone === "01712345678"), JSON.stringify(ordersAfter.data.orders).slice(0, 240));
const ofEn = await call("POST", "/api/ai/test-reply", { message: "Beef Bone-In price?" }, client);
check("order flow english price", /would you like to order/i.test(ofEn.data.reply.text) && ofEn.data.reply.text.includes("899"), ofEn.data.reply.text);
const ofBn = await call("POST", "/api/ai/test-reply", { message: "Beef Bone-In \u09a6\u09be\u09ae \u0995\u09a4?" }, client);
check("order flow bangla price", ofBn.data.reply.language === "bangla" && ofBn.data.reply.text.includes("899"), ofBn.data.reply.text);

// v0.9.7 ecommerce connect: mock Shopify/Woo stores, sync, webhook
{
  const { createServer } = await import("node:http");
  const store = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    const u = req.url;
    if (u.startsWith("/admin/api/2024-10/shop.json")) return res.end(JSON.stringify({ shop: { name: "Mock Shopify" } }));
    if (u.startsWith("/admin/api/2024-10/products.json")) return res.end(JSON.stringify({ products: [{ id: 11, title: "Shopify Beef", body_html: "<p>Curry cut</p>", status: "active", variants: [{ price: "899.00", sku: "SB1", inventory_quantity: 5 }] }] }));
    if (u.startsWith("/admin/api/2024-10/orders.json")) return res.end(JSON.stringify({ orders: [{ id: 21, name: "#1001", total_price: "1898.00", currency: "BDT", financial_status: "pending", customer: { first_name: "Karim", phone: "01812345678" }, line_items: [{ title: "Shopify Beef", quantity: 2, price: "899.00" }] }] }));
    if (u.startsWith("/wp-json/wc/v3/products")) return res.end(JSON.stringify([{ id: 31, name: "Woo Chicken", price: "389", status: "publish", short_description: "Whole" }]));
    if (u.startsWith("/wp-json/wc/v3/orders")) return res.end(JSON.stringify([{ id: 41, number: "55", total: "489", currency: "BDT", billing: { first_name: "Nusrat", phone: "01912345678" }, line_items: [{ name: "Woo Chicken", quantity: 1, price: "389" }] }]));
    res.statusCode = 404; res.end("{}");
  });
  await new Promise(r => store.listen(8899, "127.0.0.1", r));
  const ec0 = await call("GET", "/api/ecommerce", null, client);
  check("ecommerce systems listed", ec0.data.systems.map(x=>x.key).join(",") === "shopify,woocommerce,custom", JSON.stringify(ec0.data).slice(0,200));
  const putS = await call("PUT", "/api/ecommerce/shopify", { storeUrl: "http://127.0.0.1:8899", secrets: { accessToken: "shpat_test", webhookSecret: "whsec-test" } }, client);
  check("shopify save encrypted + webhook url", putS.data.ok && putS.data.webhookUrl.includes("/webhooks/ecommerce/") && !JSON.stringify(putS.data).includes("shpat"), JSON.stringify(putS.data));
  const testS = await call("POST", "/api/ecommerce/" + putS.data.id + "/test", {}, client);
  check("shopify test connection", testS.data.ok && /Mock Shopify/.test(testS.data.message), JSON.stringify(testS.data));
  const syncS = await call("POST", "/api/ecommerce/" + putS.data.id + "/sync", {}, client);
  check("shopify sync products+orders", syncS.data.ok && syncS.data.counts.productsAdded === 1 && syncS.data.counts.ordersAdded === 1, JSON.stringify(syncS.data));
  const syncS2 = await call("POST", "/api/ecommerce/" + putS.data.id + "/sync", {}, client);
  check("shopify sync no duplicates", syncS2.data.counts.productsAdded === 0 && syncS2.data.counts.ordersAdded === 0 && syncS2.data.counts.productsUpdated === 1, JSON.stringify(syncS2.data.counts));
  const putW = await call("PUT", "/api/ecommerce/woocommerce", { storeUrl: "http://127.0.0.1:8899", secrets: { consumerKey: "ck_test", consumerSecret: "cs_test" } }, client);
  const syncW = await call("POST", "/api/ecommerce/" + putW.data.id + "/sync", {}, client);
  check("woo sync products+orders", syncW.data.ok && syncW.data.counts.productsAdded === 1 && syncW.data.counts.ordersAdded === 1, JSON.stringify(syncW.data));
  const ecList = await call("GET", "/api/ecommerce", null, client);
  check("ecommerce list no secrets", ecList.data.connections.length === 2 && !JSON.stringify(ecList.data).includes("shpat_test") && !JSON.stringify(ecList.data).includes("cs_test"), JSON.stringify(ecList.data).slice(0,240));
  const ords = await call("GET", "/api/orders", null, client);
  check("store orders in Orders", ords.data.orders.some(o=>o.reference==="#1001"&&o.total===1898) && ords.data.orders.some(o=>o.reference==="#55"), JSON.stringify(ords.data.orders).slice(0,240));
  // signed Shopify webhook order
  const whPayload = JSON.stringify({ id: 22, name: "#1002", total_price: "899.00", currency: "BDT", customer: { first_name: "Hook" }, line_items: [{ title: "Shopify Beef", quantity: 1, price: "899.00" }] });
  const wk = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec-test"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const wmac = await crypto.subtle.sign("HMAC", wk, new TextEncoder().encode(whPayload));
  const wsig = Buffer.from(wmac).toString("base64");
  const wh = await fetch(BASE + "/webhooks/ecommerce/" + putS.data.id, { method: "POST", headers: { "Content-Type": "application/json", "x-shopify-topic": "orders/create", "x-shopify-hmac-sha256": wsig }, body: whPayload });
  const whData = await wh.json();
  check("ecommerce webhook signed order", wh.status === 200 && whData.ordersAdded === 1, JSON.stringify(whData));
  const whBad = await fetch(BASE + "/webhooks/ecommerce/" + putS.data.id, { method: "POST", headers: { "Content-Type": "application/json", "x-shopify-topic": "orders/create", "x-shopify-hmac-sha256": "bad" }, body: whPayload });
  check("ecommerce webhook bad signature 403", whBad.status === 403, String(whBad.status));
  store.close();
}
// v0.9.8 Telegram real (mock Bot API) + TikTok/X honest setup-needed
{
  const { createServer } = await import("node:http");
  const sent = []; let hook = null;
  const tg = createServer((req, res) => { let b=""; req.on("data",c=>b+=c); req.on("end",()=>{ const body=JSON.parse(b||"{}");
    res.setHeader("Content-Type","application/json");
    if (req.url.endsWith("/getMe")) return res.end(JSON.stringify({ok:true,result:{id:777,username:"meatco_test_bot",first_name:"MeatCo"}}));
    if (req.url.endsWith("/setWebhook")) { hook=body; return res.end(JSON.stringify({ok:true,result:true})); }
    if (req.url.endsWith("/sendMessage")) { sent.push(body); return res.end(JSON.stringify({ok:true,result:{message_id:99}})); }
    if (req.url.endsWith("/deleteWebhook")) return res.end(JSON.stringify({ok:true,result:true}));
    res.end(JSON.stringify({ok:true,result:true})); }); });
  await new Promise(r=>tg.listen(8898,"127.0.0.1",r));
  const ch0 = await call("GET","/api/channels",null,client);
  const tgRow = ch0.data.channels.find(x=>x.type==="telegram"), ttRow = ch0.data.channels.find(x=>x.type==="tiktok"), xRow = ch0.data.channels.find(x=>x.type==="x");
  check("telegram/tiktok/x channel rows", Boolean(tgRow&&ttRow&&xRow) && ttRow.status==="setup_required" && xRow.status==="setup_required" && ttRow.oauthReady===false && xRow.oauthReady===false, JSON.stringify(ch0.data.channels.map(x=>[x.type,x.status])));
  const ttStart = await call("POST","/api/channels/tiktok/start",{},client);
  check("tiktok honest not live without keys", ttStart.status===503 && ttStart.data.error==="setup_required" && /not live yet/i.test(ttStart.data.message), JSON.stringify(ttStart.data));
  const xStart = await call("POST","/api/channels/x/start",{},client);
  check("x honest not live without keys", xStart.status===503 && xStart.data.error==="setup_required" && /not live yet/i.test(xStart.data.message), JSON.stringify(xStart.data));
  const badTok = await call("POST","/api/channels/telegram/connect",{token:"not-a-token"},client);
  check("telegram bad token format 400", badTok.status===400, JSON.stringify(badTok.data));
  const tgConn = await call("POST","/api/channels/telegram/connect",{token:"777:AAtest-token_1234567890abcdefghij"},client);
  check("telegram connect botfather token", tgConn.data.ok && tgConn.data.account==="@meatco_test_bot" && hook && hook.url.includes("/webhooks/telegram/") && Boolean(hook.secret_token), JSON.stringify(tgConn.data));
  const ch1 = await call("GET","/api/channels",null,client);
  check("telegram connected no token leaked", ch1.data.channels.find(x=>x.type==="telegram").status==="connected" && !JSON.stringify(ch1.data).includes("AAtest-token"), JSON.stringify(ch1.data.channels.find(x=>x.type==="telegram")));
  const whBad = await fetch(BASE+hook.url.replace(/^https?:\/\/[^/]+/,""),{method:"POST",headers:{"Content-Type":"application/json","x-telegram-bot-api-secret-token":"wrong"},body:JSON.stringify({message:{message_id:1,chat:{id:555},from:{first_name:"Karim"},text:"hi"}})});
  check("telegram webhook bad secret 403", whBad.status===403, String(whBad.status));
  const wh = await fetch(BASE+hook.url.replace(/^https?:\/\/[^/]+/,""),{method:"POST",headers:{"Content-Type":"application/json","x-telegram-bot-api-secret-token":hook.secret_token},body:JSON.stringify({message:{message_id:2,chat:{id:555},from:{first_name:"Karim"},text:"Beef Bone-In price?"}})});
  const whData = await wh.json();
  check("telegram webhook inbound + auto reply sent", wh.status===200 && whData.saved===1 && sent.length===1 && sent[0].chat_id==="555" && /899/.test(sent[0].text), JSON.stringify(whData)+" sent="+JSON.stringify(sent));
  const inboxTg = await call("GET","/api/inbox/conversations",null,client);
  const tgConv = inboxTg.data.conversations.find(c=>c.channel==="Telegram"&&c.channelKey==="telegram");
  check("inbox telegram channel label", Boolean(tgConv) && tgConv.lastFrom==="ai", JSON.stringify(tgConv));
  const human = await call("POST","/api/inbox/conversations/"+tgConv.id+"/reply",{text:"Team reply here"},client);
  check("telegram team reply sends", human.data.delivery==="sent" && sent.length===2 && sent[1].text==="Team reply here", JSON.stringify(human.data));
  const manage = await call("GET","/admin/customer/"+meat.workspace.id);
  check("admin toggles telegram tiktok x", ["service_telegram","service_tiktok","service_x"].every(k=>String(manage.data).includes(k)), "missing toggle");
  const disc = await call("DELETE","/api/channels/telegram",null,client);
  const ch2 = await call("GET","/api/channels",null,client);
  check("telegram disconnect", disc.data.ok && ch2.data.channels.find(x=>x.type==="telegram").status==="not_connected", JSON.stringify(ch2.data.channels.find(x=>x.type==="telegram")));
  tg.close();
}
// website chat widget
const setup = await call("GET", "/api/setup", null, client);
const wkey = setup.data.widget.key;
const cfg = await call("GET", `/api/chat/${wkey}/config`);
check("widget config", Boolean(cfg.data.business), JSON.stringify(cfg.data).slice(0, 160));
const start = await call("POST", `/api/chat/${wkey}/start`, {});
check("widget start", Boolean(start.data.token));
const chatT0 = Date.now();
const chat = await call("POST", `/api/chat/${wkey}/messages`, { text: "Hello, I want to book" }, null, { "x-chat-token": start.data.token });
check("widget reply", Boolean(chat.data.reply?.text), JSON.stringify(chat.data).slice(0, 200));
const inboxAfter = await call("GET", "/api/inbox/conversations", null, client);
check("inbox channel + lastFrom labels", inboxAfter.data.conversations.some(c=>c.channel==="Website" && c.channelKey==="website" && c.lastFrom==="ai"), JSON.stringify(inboxAfter.data.conversations?.slice(0,2)).slice(0,240));
check("widget reply delay 5-10s", Date.now()-chatT0>=4900 && Date.now()-chatT0<=12500, String(Date.now()-chatT0));
// v0.9.9 website-chat per-workspace CORS: client sites + localhost allowed,
// other browser origins refused, dashboard APIs never external-CORS.
{
  const putW = await call("PUT", "/api/setup/widget", { allowedOrigins: ["https://meatnco.com/", "https://www.meatnco.com/some/page", "http://localhost:3004/", "https://MEATNCO.com"] }, client);
  check("widget origins saved canonical deduped", putW.status === 200 && JSON.stringify(putW.data.widget.allowedOrigins) === JSON.stringify(["https://meatnco.com", "https://www.meatnco.com", "http://localhost:3004"]), JSON.stringify(putW.data));
  const badW = await call("PUT", "/api/setup/widget", { allowedOrigins: ["not a website"] }, client);
  check("widget invalid origin 400", badW.status === 400 && badW.data.error === "invalid_input", badW.status + " " + JSON.stringify(badW.data));
  for (const origin of ["https://meatnco.com", "https://www.meatnco.com", "http://localhost:3004"]) {
    const r = await call("GET", `/api/chat/${wkey}/config`, null, null, { Origin: origin });
    check("widget config CORS " + origin, r.status === 200 && r.headers.get("access-control-allow-origin") === origin && (r.headers.get("vary") || "").includes("Origin"), r.status + " acao=" + r.headers.get("access-control-allow-origin"));
  }
  const pre = await call("OPTIONS", `/api/chat/${wkey}/messages`, null, null, { Origin: "http://localhost:3004", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type, x-chat-token" });
  check("widget preflight allowed origin", pre.status === 204 && pre.headers.get("access-control-allow-origin") === "http://localhost:3004" && (pre.headers.get("access-control-allow-headers") || "").includes("x-chat-token") && (pre.headers.get("access-control-allow-methods") || "").includes("POST") && Boolean(pre.headers.get("access-control-max-age")), pre.status + " acao=" + pre.headers.get("access-control-allow-origin") + " headers=" + pre.headers.get("access-control-allow-headers") + " methods=" + pre.headers.get("access-control-allow-methods"));
  const preBad = await call("OPTIONS", `/api/chat/${wkey}/messages`, null, null, { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" });
  check("widget preflight disallowed origin 403 no CORS", preBad.status === 403 && preBad.data.error === "origin_not_allowed" && !preBad.headers.get("access-control-allow-origin"), preBad.status + " acao=" + preBad.headers.get("access-control-allow-origin"));
  const evilCfg = await call("GET", `/api/chat/${wkey}/config`, null, null, { Origin: "https://evil.example" });
  check("widget config disallowed origin 403 no CORS", evilCfg.status === 403 && evilCfg.data.error === "origin_not_allowed" && !evilCfg.headers.get("access-control-allow-origin"), evilCfg.status + " " + JSON.stringify(evilCfg.data));
  const evilStart = await call("POST", `/api/chat/${wkey}/start`, {}, null, { Origin: "https://evil.example" });
  check("widget start disallowed origin 403 no CORS", evilStart.status === 403 && evilStart.data.error === "origin_not_allowed" && !evilStart.headers.get("access-control-allow-origin"), evilStart.status + " " + JSON.stringify(evilStart.data));
  const appCfg = await call("GET", `/api/chat/${wkey}/config`, null, null, { Origin: "https://climeamai.meatnco.com" });
  check("widget config app origin still works", appCfg.status === 200 && appCfg.headers.get("access-control-allow-origin") === "https://climeamai.meatnco.com", appCfg.status + " acao=" + appCfg.headers.get("access-control-allow-origin"));
  const noOriginCfg = await call("GET", `/api/chat/${wkey}/config`);
  check("widget config no origin still works", noOriginCfg.status === 200 && Boolean(noOriginCfg.data.business), String(noOriginCfg.status));
  const allowedErr = await call("POST", `/api/chat/${wkey}/messages`, { text: "hi" }, null, { Origin: "https://www.meatnco.com", "x-chat-token": "bad-token" });
  check("widget allowed-origin error carries CORS", allowedErr.status === 401 && allowedErr.headers.get("access-control-allow-origin") === "https://www.meatnco.com", allowedErr.status + " acao=" + allowedErr.headers.get("access-control-allow-origin"));
  const dashExt = await call("GET", "/api/setup", null, client, { Origin: "https://meatnco.com" });
  check("dashboard API no external CORS", dashExt.status === 200 && !dashExt.headers.get("access-control-allow-origin"), dashExt.status + " acao=" + dashExt.headers.get("access-control-allow-origin"));
  const legacyOk = await call("POST", "/api/website-chat/session", { publicKey: wkey }, null, { Origin: "https://www.meatnco.com" });
  check("legacy session allowed origin CORS", legacyOk.status === 200 && Boolean(legacyOk.data.visitorToken) && legacyOk.headers.get("access-control-allow-origin") === "https://www.meatnco.com", legacyOk.status + " acao=" + legacyOk.headers.get("access-control-allow-origin"));
  const legacyBad = await call("POST", "/api/website-chat/session", { publicKey: wkey }, null, { Origin: "https://evil.example" });
  check("legacy session disallowed origin 403 no CORS", legacyBad.status === 403 && legacyBad.data.error === "origin_not_allowed" && !legacyBad.headers.get("access-control-allow-origin"), legacyBad.status + " " + JSON.stringify(legacyBad.data));
}
// meta webhook verify + signed post (no channel connected: saved 0, still 200)
const verify = await fetch(BASE + "/webhooks/meta?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=CH123");
check("meta webhook verify", (await verify.text()) === "CH123");
const payload = JSON.stringify({ object: "page", entry: [{ id: "123", messaging: [{ sender: { id: "u1" }, message: { mid: "m1", text: "hi" } }] }] });
const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("test-meta-secret-local"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
const sig = "sha256=" + [...new Uint8Array(mac)].map(x => x.toString(16).padStart(2, "0")).join("");
const hook = await fetch(BASE + "/webhooks/meta", { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": sig }, body: payload });
const hookData = await hook.json();
check("meta webhook signed post", hook.status === 200 && hookData.received === 1, JSON.stringify(hookData));
// isolation: client cannot read admin
const denied = await call("GET", "/api/admin/dashboard", null, client);
check("client blocked from admin", denied.status === 403, String(denied.status));
const homeT0 = Date.now(); const home = await call("GET", "/api/client/home", null, client); console.log(`client home ms: ${Date.now() - homeT0}`);
check("home bundle one request", Boolean(home.data.me && home.data.dashboard && home.data.pending && home.data.setup && home.data.inbox), JSON.stringify(Object.keys(home.data)));
// timing
const t0 = Date.now(); await call("GET", "/api/health"); const t1 = Date.now();
console.log(`health warm ms: ${t1 - t0}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
