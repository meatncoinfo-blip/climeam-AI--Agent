## 0.9.9 - Website chat works on client websites (per-workspace CORS)
- Fix: public website-chat routes (/api/chat/<key>/config|start|messages) now honour each workspace's saved Website addresses. Before, global CORS only allowed Climeam's own domains, so the widget config fetch was blocked on client sites (e.g. meatnco.com, www.meatnco.com, http://localhost:3004) and the chat button never appeared.
- Allowed browser Origin gets exact Access-Control-Allow-Origin + Vary: Origin on responses, errors and OPTIONS preflight (Content-Type, x-chat-token; GET, POST, OPTIONS). A browser Origin that is not saved for that workspace is refused 403 origin_not_allowed with no CORS header. No Origin header (server/proxy) and Climeam app/hosted-chat origins keep working.
- Legacy /api/website-chat session/message/messages enforce the same per-workspace origin check where the workspace is identified; no wildcard CORS anywhere. Dashboard/admin authenticated APIs unchanged: external origins still get no CORS there.
- Saving Website addresses now validates and stores canonical origins only (scheme://host[:port], no path/trailing slash, deduped, max 20, clear 400 for invalid). Older saved values with trailing slash/path/case still match. Channels hint shows exact-address examples including www and localhost test address.

## 0.9.8 - Telegram / TikTok / X connect options
- Client Channels: new Telegram, TikTok and X card with brand icons; inbox channel pills/filter/avatar for Telegram/TikTok/X; admin Manage toggles Telegram/TikTok/X (Pro plan).
- Telegram real: @BotFather token paste in client panel, token encrypted, getMe verify, setWebhook /webhooks/telegram/<id> with secret header, inbound messages to inbox, human-delay AI auto reply + credits, team reply sends back, disconnect deletes webhook + token.
- Fix Online store missing from left menu (CLIENT_MENU had no ecommerce entry, shell filtered it out); Channels now also shows Online store card (Shopify/WooCommerce/Other with status + Connect/Manage).
- TikTok/X honest placeholders: connect buttons + OAuth start/callback code ready, but until Climeam developer app keys (TIKTOK_CLIENT_KEY/SECRET, X_CLIENT_ID/SECRET) are set on server and platform DM approval granted, status shows Setup needed and connect returns clear not-live message. No fake connected state.

## 0.9.7 - Ecommerce connect: Shopify / WooCommerce / custom store
- User panel Online store screen: store address + API key/token (encrypted server side, never shown again), Test connection (real store API call), Sync products and orders into AI catalogue + Orders (upsert, no duplicates), disconnect deletes key.
- Shopify Admin API (read_products/read_orders token), WooCommerce REST API (consumer key/secret), custom ecommerce site GET /products + /orders JSON.
- Live webhook per store /webhooks/ecommerce/<id> with signature check (Shopify/Woo base64 HMAC, custom sha256 hex or secret header); order/product payloads upsert. Sync log + counts + last sync/webhook in panel. SSRF guard: public https stores only.
- No Telegram/TikTok/X in this release (later, owner direction).

## 0.9.6 - Human order flow: price -> order? -> name -> address -> phone -> total
- Bot talks like a human in short texts (owner direction): price question gets only item + price + unit, then "Would you like to order?" in the customer language (English/Bangla/Banglish). No description dump.
- Yes -> quantity if unknown -> name only -> delivery address only -> phone number only. One question per message, never re-asks given details, reads past messages in the chat.
- Then short summary with exact maths from the client panel catalogue + deliveryFee (area fee in delivery text, e.g. Dhaka 100 / Gazipur-Tongi 150, and free-delivery-over respected): quantity x item, delivery charge, total including delivery, COD if set, name/address/phone, reply YES to confirm or NO to stop. Delivery charge is never invented when not set.
- YES creates a real pending order in Orders with reference, item, subtotal, delivery charge and total; bot thanks customer by name. NO at any step stops politely. Deterministic flow runs before the model on Meta, website chat and AI test so prices/totals are exact; same steps are also in the model prompt for free-form chats.
- Rule fallback price/order replies shortened to match.

## 0.9.5 - Human reply delay 5-10s + language match + tone learning
- Every bot reply (Meta WhatsApp/Facebook/Instagram, website chat, AI test) waits a random 5-10 seconds total from the customer message, like a person typing. AI generation time counts inside the wait. Health reports botReplyDelayMs {min:5000,max:10000,random:true}; test/chat replies report delayMs + language.
- Meta webhook replies run in background (waitUntil) so Meta gets 200 fast and does not retry; per-conversation queue keeps reply order for rapid messages.
- Human talk: bot speaks as a team member, short natural chat style, never says AI/bot/assistant (model self-labels are stripped server-side). Widget header/footer and greeting hint no longer say AI assistant. Dashboard provider label corrected to Cloudflare Workers AI / Gemini.
- Language match strict: Bangla script -> Bangla, Banglish -> Banglish, English -> English, mixed mirrors mix. Rule fallback has Bangla/Banglish lines for greeting, price, delivery, payment, order, booking, hours, address.
- Reads past messages in the same chat (last 20) and does not re-ask given details. Learns common tone/topics/greeting/formality from the workspace's past chats as aggregate counts only; no other customer text, name, phone, address or order ever enters the prompt.
- Inbox: channel always icon + text pill with brand colour (WhatsApp/Facebook/Instagram/Website) in chat list, avatar badge, open chat header and Channels screen; separate labels Customer via <channel> / Auto reply / Team reply in list preview and thread, with distinct bubble colours.
- Fix [object HTMLElement] on Channels (Instagram connected / Page selector) and header workspace name: own() returns an element, was string-concatenated.

## 0.9.4 - FLB config + Instagram messaging + token warning
- Meta: instagram_manage_messages Ready for testing; Facebook Login for Business config 1736035434978896 (system-user, 60-day, Pages+IG, 7 permissions).
- Facebook/Instagram connect now sends config_id + override_default_response_type (config replaces scope); META_FLB_CONFIG_ID env overrides, empty falls back to scope dialog incl. instagram_manage_messages.
- Token expiry captured (expires_in/debug_token, else connected+60d), stored per channel; Channels shows refresh-by date and warning from 14 days before expiry / expired. Reconnect refreshes. System-user token is 60 days, not never, per config.
- Skip fb_exchange_token for FLB system-user token.

## 0.9.3 - Instagram invalid scope fix
- Meta dialog error: Invalid Scopes instagram_manage_messages. That permission is not added to this app in Meta dashboard yet, so removed from default Facebook Login dialog. Do not use instagram_business_manage_messages (Instagram Login only).
- Default scopes: pages_show_list,pages_read_engagement,pages_manage_metadata,pages_messaging,instagram_basic,business_management. IG linked to Page still found via instagram_basic.
- After adding instagram_manage_messages in Meta dashboard (App Review > Permissions and Features / Instagram use case), set Cloudflare META_INSTAGRAM_MANAGE_MESSAGES=1 and reconnect to request it. Until then Meta may refuse IG DM send/read.

## 0.9.2 - Page selector + Instagram sync
- Channels page shows Selected Facebook Page, linked Instagram, Sync Instagram and Change Page.
- Multiple Pages in Meta consent now show a Page selector instead of silently taking the first Page.
- Sync Instagram reads the IG account linked to the connected Page and connects it; clear error if not linked / old token cannot see it.

## 0.9.1 - Instagram connect fix
- Instagram OAuth now requests full Page messaging scopes (pages_manage_metadata, pages_read_engagement, pages_messaging) that were missing, so Page webhook subscribe no longer silently fails.
- One Meta consent connects both Facebook Page and linked Instagram; auth_type=rerequest forces asset/permission selection again.
- Page discovery paginated + Business Manager owned/client Pages + connected_instagram_account + per-Page IG lookup. Subscribe errors saved on channel instead of hidden.

## 0.9.0 - Full admin manage per client
- Why owner could not manage: server customers page was read-only list; Open went to SPA. Backend service/credit/plan routes existed but no manage screen.
- Customers list now has Manage button per client -> /admin/customer/<id> server page, no SPA/loading.
- Manage: plan, status, credit limit/used/end date, wallet, CRM level, team seats, AI limit, staff note, auto reply, auto billing, widget.
- Services: all service toggles explicit (tick allowed, untick blocked even if plan includes), saved to serviceOverrides.
- Permissions: workspace work permissions (connect channels, edit AI, manage team/billing, campaigns, export) + people role selects (owner/admin/agent/viewer), saved backend + audit log.
- Tests: 76 passed, 0 failed local mock D1 + mock Workers AI.

## 0.8.9 - Server-rendered admin customers (definitive stuck-loop fix)
- Live diagnosis: API healthy/fast (health ~0.6s, admin/open ~1.4s, customers ~1.1s, 5 customers, 28KB). SPA hash/watchdog/session flow was the stuck point.
- /admin and /admin/customers now server-render customers HTML in one response. No SPA, no JS, no hash route, no watchdog, no loading screen.
- Admin customers separate from client dashboard; client sign-in link separate with password. Full SPA admin remains at /admin.html.
- Admin password still off per owner direction; warning shown. Do not share admin link.

## 0.8.8 - Admin customers panel fast + admin/client separate
- Root cause stuck Overview: /admin waited auth/me, then admin/open (3.3s live, ~12 sequential D1 trips incl. re-seeding samples every open), then dashboard. Duplicate open calls raced sessions. Opening shell had no watchdog.
- Backend: admin/open one combined read, seeding skipped once done (samples_seeded_v1), session+audit parallel, mePayload parallel, no expired-session delete per open.
- Admin home is now Customers panel (/admin -> #/company/customers), nav Customers first, header "Company Admin - All clients".
- Client separate: Client sign in at /#/signin (password), Client Dashboard at /#/app/home with clear header. Admin no password.
- Single-flight openAdmin, 8s opening watchdog with Try again, dashboard watchdog 10s.

## 0.8.7 - Admin panel opens with no password (owner direction)

- Owner said 2027-01-01: no password work in the admin panel. `/admin` now opens the company dashboard directly: the page reuses a valid admin session or calls new `POST /api/admin/open`, which creates the owner admin session with no password, code or token, seeds Meat & Co. + Premier Pro Demo + Pilot Test Clinic, and audit-logs `company_admin_opened_no_password`.
- SECURITY WARNING: anyone who has the admin link can open the full admin panel and see/change every customer. The warning is shown on the admin opening page and on every admin screen. Do not share the admin link. Turning password protection back on needs a new release.
- Client accounts are unchanged: client sign-in still needs the client password, wrong client password still returns 401, and a client session is still blocked from the admin dashboard (403).
- Health and bootstrap status now report `adminNoPassword: true` / `passwordRequired: false` so the state is never hidden.
- Owner recovery secret is no longer needed for admin access; delete `OWNER_RECOVERY_SECRET` in Cloudflare after deploy.

## 0.8.6 - Meta outbound send + email adapter (backend audit)

- Root gap: webhook saved Meta messages but no code sent replies back. Added decryptToken + sendMetaMessage (WhatsApp/Facebook/Instagram), webhook auto AI reply with history + credit deduction, human inbox reply now sends via Meta.
- Fixed subscribed_fields names, WhatsApp WABA subscribed_apps, long-lived token exchange.
- Email adapter (Resend) wired to test-email endpoints; needs EMAIL_PROVIDER_API_KEY + EMAIL_FROM secrets + verified domain. Health now shows connections object.
## 0.8.5 - Fix stuck on sign-in after correct password

- Login, owner recovery and first-admin creation return the signed-in user in the same response; the page opens the dashboard at once without a second slow auth check.
- Vault/password-manager autofill no longer blocks the signed-in redirect (only real typing does).
- Version-mismatch reload no longer interrupts a login submit; forms show Please wait.

## 0.8.4 - Fix session cleared by auth timeout, dashboard render guard

- Auth check timeout/network error no longer deletes a just-reset/login session; it retries once and keeps token. This was leaving dashboard loading/sign-in loop when auth/me was slow.
- Admin/client/later panels only mark settled after screen renders; render errors fall to watchdog/error panel, never stuck loading.
- Admin dashboard payload capped lighter (docs 600, invoices/support/emails per customer capped) for faster first load.

## 0.8.3 - Fix dashboard stuck loading after login/reset

- Client route shows loading shell at once; admin/client 7s watchdog shows slow/offline + Try again/Sign in again, never stuck.
- API timeouts: dashboard/home 6s, GET 8s; removed retry that doubled hang to 24s. Server deadline 9s dashboard / 12s API / 25s AI-webhook returns 503 slow_timeout, X-Climeam-Ms timing header.
- later() panels: 8s watchdog + Try again.

## 0.8.2 - Fix blank dashboard splash, custom-domain cache mismatch, session persist

- Root cause 1 (cache/version mismatch): v0.8.1 shipped HTML still pointing at bundle.js?v=0.8.0 while assets are immutable for a year, so browsers that had visited v0.8.0 kept running the old JS against the new API; the custom domain and pages.dev could show different versions. HTML now carries a climeam-version meta, bundle/css/theme URLs are stamped with version + content hash by build-frontend.mjs (which fails if VERSION and api VERSION disagree), HTML/admin shell are no-store, API responses carry X-Climeam-Version, and the frontend reloads once with a fresh URL if API and page versions differ. A 6s watchdog replaces a stuck splash with a reload/sign-in link, and route render errors show a recovery panel instead of a blank splash.
- Root cause 2 (session lost): a stale localStorage Bearer token hid a valid cookie session and /api/auth/me cleared the cookie; also a slow auth check started before login/reset could finish after and clear the new session. Server now tries Bearer then cookie, auth/me returns and re-sets the working session token, MFA verify accepts either, and the frontend guards token clearing by token identity + auth generation, with one retry in enter().
- Canonical domain: production alias climeam-ai-agent.pages.dev redirects to https://climeamai.meatnco.com preserving path/hash (unique preview deployments and ?preview=1 are left alone), because cookies/localStorage are per-host and signing in on one host looked signed out on the other.
- Tests: local D1/SQLite mock + mock Workers AI, recovery on 62 passed 0 failed, recovery off 57 passed 0 failed (new: version header, stale Bearer + valid cookie). Worker shell checks for custom domain, pages.dev and preview host: 9 passed 0 failed. Syntax checks pass.

## 0.8.1 - Owner admin password recovery, no token burden on owner

- Live check 2027-01-01: admin saad@climeam.com exists (bootstrap status adminExists true), wrong password correctly returns 401, but owner could not sign in with the password they had. Email sending is still not connected, so an emailed reset link cannot work yet.
- New POST /api/admin/recover, OFF by default. It only works while OWNER_RECOVERY_SECRET (32+ chars) is set in Cloudflare by whoever controls the Cloudflare account, which is the proof of ownership. The owner never sees, creates or types that secret: Muse sets it, fills the recovery form on /admin with a generated password saved to the vault/browser, then deletes the secret and redeploys so recovery closes again. With no secret set, recovery returns 404 recovery_disabled and there is no unauthenticated reset.
- Recovery is owner-email only (saad@climeam.com), rate limited, constant-time secret check, clears MFA/temporary/disabled state and all old sessions/reset links, reseeds Meat & Co. + Premier Pro Demo + Pilot Test Clinic, and returns a live admin session. Bootstrap status now also reports ownerExists, ownerIsAdmin and recoveryEnabled.
- Staff sign-in shows the owner reset form only while recovery is on; otherwise it says the admin account is ready and to ask Muse to reset, no setup token needed from the owner.
- Tests: local D1/SQLite mock + mock Workers AI, recovery on 60 passed 0 failed (admin wrong password 401, recovery wrong code 403, reset, old password fails, new password login, admin dashboard with Premier, client register/login/dashboard, wrong client password 401, Premier Pro 2,000 credits and all service access allowed). Recovery off 55 passed 0 failed (recovery 404).
- Client test account in smoke test is local-only test data (owner@test.example); no live client password was created or shared. Live client vault test still needs the parent browser step.

## 0.8.0 - Fix admin hang / white splash, faster health and dashboard

- /admin and /admin#/signin show the staff sign-in form immediately; the session check runs in the background with a 4 second cap and only a valid admin session moves to the overview. No valid session: sign-in stays. A company page shows a checking shell with a sign-in link, never a blank splash.
- Stale sessions are cleared: auth timeout/error or signed-out clears the local token and caches; the server clears the stale cookie on /api/auth/me; dashboard 401/403 goes straight to sign-in, other dashboard errors show Try again / Sign in again instead of loading forever.
- Speed: health and plans skip schema work; schema setup is one small version read on cold isolates instead of 14 CREATE + 13 PRAGMA round trips; admin dashboard customers load in 3 batched queries (was 7 per workspace) in parallel with enquiries/audit; auth/site/bootstrap requests time out at 4s with no retry, dashboard at 8s, and the dashboard response is cached 20s in the tab.
- Includes v0.7.9 Premier Pro all-access, v0.7.8 dashboards and v0.7.7 token-free first admin.

## 0.7.9 - Premier Pro all-access test client

- Seed creates/checks Premier Pro Demo: Pro plan, active, 2,000 credits, every service override enabled, website chat on. Admin can open it with staff visit. No known-password login is created.
- Includes v0.7.8 trendy dashboards, Meat & Co. sample and easy Meta connect flow.

## 0.7.8 - Trendy clear client and admin dashboards
- Client home first screen: live/action status hero, plan and credits tags, big KPI cards for inbox, credits, orders and bookings, quick action tiles, guided setup with next step highlighted.
- Admin overview first screen: business health hero, AI/Meta/email/payment/worker health chips, big KPI cards for customers, revenue, profit and alerts, quick action tiles.
- Light theme, large icons, mobile-first tap cards, reduced-motion support. No extra API calls; same fast home bundle.
- Includes v0.7.7 token-free first admin and admin session fix.
- Meat & Co. sample connected workspace seeded once: website chat connected, 4 sample products, 3 FAQs, sample customer/chat/order clearly marked sample. Meta channels are not faked as connected.
- Channels page now starts with clear 3-step Meta connect flow: Connect, select own account, Allow.
- Speed kept: one-request home bundle, bundled JS/CSS gzip about 115KB + 19KB, immutable asset cache.

## 0.7.7 - No setup token for first admin, fix admin session/dashboard stuck

- First admin creation needs no setup token (owner deleted it). Safety: only saad@climeam.com, only while zero company admins exist, rate limited, one conditional atomic claim. After an admin exists bootstrap stays closed (409); no unauthenticated password reset.
- Bootstrap returns a live session (cookie + token) and seeds Meat & Co. + Pilot Test Clinic in the same response, removing the second-login step that could lose the session. Upgrading an existing owner account clears stale MFA/temporary-password state.
- Admin dashboard renders a loading shell immediately (no stuck sign-in screen), customers load in parallel, enter() goes straight to #/company/overview and verifies the admin session before navigating.
- Stale home-promise/API cache cleared on sign-in/out so a signed-out me cannot overwrite a fresh session.
- Create-admin form shows only when no admin exists yet.

## 0.7.6 - Fix /admin redirect loop

- Root cause: `_redirects` rewrite `/admin -> /admin.html` looped with Pages clean URLs (`/admin.html` 308 -> `/admin`); live `/admin` returned 308 to itself.
- Removed `frontend/_redirects`. `_routes.json` now sends `/admin`, `/admin/*`, `/admin.html`, `/login` to the worker, which serves the SPA shell at `/admin` with 200 and no redirect.

## 0.7.5 - Fix admin page does not exist
- Clear admin routes: /admin, /admin.html, #/admin, #/login, #/company redirect to admin.
- Admin first-time create form on /admin for saad@climeam.com (setup token), auto sign-in + seed.
- Bootstrap upgrades existing saad user if no admin yet; bootstrap status API.

## 0.7.4 - Fix live create account server error
- Root cause: password hashing used PBKDF2 210,000 iterations. Cloudflare Workers WebCrypto rejects PBKDF2 above 100,000 iterations in production, so live register (and login/bootstrap) returned 500 "Something went wrong on the server" while local tests passed.
- Fix: PBKDF2 pinned to the Workers maximum 100,000 iterations for new hashes. Stored hashes above the cap now fail as wrong password (reset required) instead of 500. Note: a Supabase-copied admin hash at 210,000 cannot be verified on Workers; use bootstrap/reset for admin.
- Account creation is now one atomic D1 batch (user + workspace + owner member), duplicate email returns 409, register checks terms server-side.
- Schema guard adds any missing columns to tables created by older builds, so schema drift cannot break register/login.
- Failed 0.7.3 attempts threw before the user row was inserted, so the same email can register again after deploy.

## 0.7.3 - Cloudflare Workers AI primary bot
- Primary AI is Cloudflare Workers AI via env.AI binding, model @cf/meta/llama-3.1-8b-instruct-fp8-fast (cheap/fast, free 10,000 Neurons/day allocation). No AI API key or Gemini billing needed.
- Fallback order: Cloudflare Workers AI, then Gemini only if GEMINI_API_KEY is set, then built-in rules/FAQ/product replies. Health reports aiProvider cloudflare when AI binding is present.
- Business prompt trimmed for Neuron saving; history limited to last 10 messages; reply cap 350 tokens; 12s timeout then fallback.
- Deploy: add Workers AI binding named AI in Pages Production settings, upload 0.7.3 ZIP, verify /api/health and AI test reply decision cloudflare.

## 0.7.2 - Fix Pages ZIP upload (advanced mode _worker.js)
- Dashboard ZIP upload does not compile functions/: files were uploaded as static assets, so /api/health returned the SPA HTML.
- API now ships as one self-contained frontend/_worker.js (Pages advanced mode), generated by backend/cloudflare/build-worker.mjs from backend/cloudflare/src/api.js. functions/ removed.
- _routes.json unchanged: only /api/* and /webhooks/* invoke the worker; all other paths stay static assets. Worker falls back to env.ASSETS for non-API paths.
- Health version string: 0.7.2-cloudflare-d1-worker.

## 0.7.1 - Fast client dashboard
- One-request home bundle GET /api/client/home (me+dashboard+pending+setup+inbox), prefetched in parallel on first load.
- Dashboard light view: counts in one SQL aggregate, payload smaller, auth context one JOIN query.
- Frontend GET cache 20s + in-flight dedupe for dashboard screens, cleared on any write.
- JS/CSS bundled: 23 files to theme.js + bundle.css + bundle.js (gzip about 112KB + 17KB), immutable cache headers already set.
- Local D1 proof: dashboard 51ms to 15-22ms, home bundle 29-63ms in 1 request vs 94-145ms sequential rounds before.

## 0.7.0 - Cloudflare Workers + D1 (Supabase removed)
- Backend moved to Cloudflare Pages Functions (Workers runtime) + D1, same origin climeamai.meatnco.com. No Supabase, no DNS change.
- All routes rebuilt: auth/admin/client, billing/credits, CRM, bookings, orders, customer invoices, channels, Meta OAuth/webhook, Gemini website chat + widget /api/chat, reports, ERP settings, team, export, audit, MFA.
- Website chat widget API implemented (was missing). Health about 9ms warm in local D1 test, 39/39 smoke tests pass.
- Meta URLs become https://climeamai.meatnco.com/webhooks/meta and /api/channels/meta/callback.
- Deploy steps + secret names in backend/cloudflare/DEPLOY.md. Secrets only in Cloudflare settings.

## 0.6.6 - Meta instant connect foundation
- Privacy and data deletion pages for Meta app review.
- Meta OAuth connect flow for WhatsApp, Facebook and Instagram per workspace.
- Encrypted token storage, signed Meta webhook verify/receive, channel status.
- Server secrets still required before live token saving: META_APP_SECRET, META_WEBHOOK_VERIFY_TOKEN, META_TOKEN_ENCRYPTION_KEY.

## 0.6.6
- Fix Reports Something went wrong: backend returns ISO day YYYY-MM-DD (was Thu Dec 17, invalid date in frontend formatter). Frontend day formatter guards invalid dates.

## 0.6.4
- Fix Channels widget response shape and Reports numeric data.

# Changelog

## 0.6.3
- Connected all remaining client API routes: inbox, CRM detail/tasks/import/notes, bookings slots/actions, orders actions/check, customer invoices actions/settings, AI setup writes, channels, quick replies, templates, flows, campaigns, automations, reports, ERP, team, export, audit, support, contact, languages, MFA.

## v0.6.2 - 2026-12-30
- Fix Client Billing and credits: GET /api/billing credits/plan/invoices/profile connected
- Plan order, credit pack order, cancel/resume, billing profile save, Payoneer report, invoice download
- Online card/PayPal checkout honest not connected until payment provider connected

## v0.6.1 - 2026-12-30
- Fix My dashboard/Home landing on Settings for admin account with no client workspace: goes to Admin dashboard
- Workspace header name fallback, never '-'
- Footer: Client sign in + Admin sign in links
- Fresh visit renders within 900ms instead of blocking on Loading

## v0.6.0 - 2026-12-30
- Try Demo trial form: real 14-day trial account, temporary password, first-password change (email sending not connected, emailed:false honest)
- Migration 008 trial access applied to Supabase
- 0.6.0 frontend merged with live Gemini/Admin API/speed/sign-in fixes
- Backend Supabase Edge v27, API 0.6.0-pilot-edge, Gemini preserved

## v0.5.7 - 2026-12-30
- Admin API connected: Overview, Customers, Billing, Requests, Customize, Audit, Setup, Customer detail, Account sessions
- Gemini AI connected for website chat with rule-based fallback
- Sign-in CORS fix, speed fixes, loading states
- Frontend Cloudflare Pages, backend Supabase Edge v26
