# Climeam v0.8.2 Cloudflare deploy guide (parent browser steps)

Architecture: Cloudflare Pages frontend + _worker.js advanced-mode API (Workers runtime).
IMPORTANT: dashboard ZIP upload does NOT compile a functions/ directory (uploaded
as static assets, /api/health returns SPA). The ZIP must contain root _worker.js
+ _routes.json and must NOT contain functions/.
+ D1 database, all same origin https://climeamai.meatnco.com
API: /api/*  Webhook: /webhooks/meta  Meta callback: /api/channels/meta/callback
No Supabase. No DNS change. Rollback: re-upload the 0.6.6 Pages ZIP.

Do these in order. Do not put any secret value in chat or files.

## 1. Create D1 database
Cloudflare dashboard -> Workers & Pages -> D1 SQL Database -> Create database
Name: climeam-ai-agent
(Optional: open Console and run backend/cloudflare/schema.sql. The API also
creates tables automatically on first request.)

## 2. Bind D1 + set variables/secrets on Pages project climeam-ai-agent
Pages -> climeam-ai-agent -> Settings -> Bindings (Production):
- D1 database binding: Variable name DB -> climeam-ai-agent
- Workers AI binding: Variable name AI -> Workers AI (required for primary AI bot; no API key)
Settings -> Variables and Secrets (Production):
- META_APP_ID = 1541403741138669            (plain variable)
- APP_BASE_URL = https://climeamai.meatnco.com (plain variable)
- CLOUDFLARE_AI_MODEL = @cf/meta/llama-3.1-8b-instruct-fp8-fast (plain variable, optional; code default is same)
- GEMINI_MODEL = gemini-3.1-flash-lite      (plain variable, fallback only)
- GEMINI_API_KEY = optional fallback secret only. Cloudflare Workers AI is
  primary and needs no key/billing for the free 10,000 Neurons/day allocation.
  Do not set up Gemini billing just for this deploy.
- META_APP_SECRET = secret. Meta app 1541403741138669 -> App settings ->
  Basic -> Show (user enters password) -> copy only into Cloudflare.
- META_WEBHOOK_VERIFY_TOKEN = secret. Generate a new long random value in
  the browser, save in Cloudflare, use the same value in Meta webhook setup.
- META_TOKEN_ENCRYPTION_KEY = secret. Generate a new long random value,
  save only in Cloudflare. (No Meta tokens are saved yet, so a new key is safe.)
- No ADMIN_SETUP_TOKEN: first-admin creation is token-free (owner email only,
  only while zero admins exist). Delete that secret if still present.

## 3. Upload frontend ZIP
Pages -> climeam-ai-agent -> Create deployment / Upload assets ->
climeam-ai-agent-cloudflare-pages-0.8.2.zip (root _worker.js + _routes.json, no functions/)
Verify: https://climeamai.meatnco.com/api/health
Expect: JSON (not HTML), ok true, version 0.8.2-cloudflare-session-cache-fix, database connected,
metaOauthReady true, metaWebhookReady true, aiProvider cloudflare,
aiModel @cf/meta/llama-3.1-8b-instruct-fp8-fast. If aiProvider is rule_based,
the AI binding is missing: add Workers AI binding named AI, then redeploy.

## 4. Admin saad@climeam.com
Admin URL: https://climeamai.meatnco.com/admin  (also #/admin and #/login redirect there)

v0.8.7: admin opens with NO password (owner direction). Anyone with the admin link can open it. Client sign-in still needs a password. Delete OWNER_RECOVERY_SECRET after deploying v0.8.7; it is no longer needed.
If no admin exists: open /admin, use "First time? Create company admin"
(no setup token) with saad@climeam.com + new password. It signs in and seeds
Meat & Co. + Pilot Test Clinic in the same response. The form disappears
once an admin exists.
(choose ONE below only if that form is unavailable)
WARNING (0.7.4): Workers cannot verify PBKDF2 hashes above 100,000 iterations.
A Supabase hash at 210,000 copied in Option A will NOT sign in. Prefer
Option B (bootstrap with a new password), unless the copied hash shows
100000 or fewer iterations.
Option A, keep current password (only if hash iterations <= 100000): in Supabase dashboard SQL editor
run: select email, full_name, password_hash from public.users
where email='saad@climeam.com';
Copy the hash only inside the browser into Cloudflare D1 Console:
insert into users(id,email,password_hash,full_name,is_company_admin,preferences,created_at,updated_at)
values (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6))),
'saad@climeam.com','PASTE_HASH_HERE','Abdullah Al Muttaki Saad',1,'{}',datetime('now'),datetime('now'));
Never paste the hash in chat.
Option B, new password: user opens /admin and creates the first admin with
saad@climeam.com + a new password they choose (12+ chars). No setup token.
Bootstrap only works while no company admin exists; after that it returns
409 and there is no unauthenticated reset.

## 4b. Owner admin password reset (v0.8.2, Muse does this, owner does nothing)
Admin saad@climeam.com already exists live; bootstrap is closed. To give the
owner a working generated password saved in the vault, with no password or
secret ever in chat:
1. Upload the 0.8.1 ZIP to Pages Production. Verify /api/health version
   0.8.2-cloudflare-session-cache-fix and /api/admin/bootstrap/status shows
   adminExists true, ownerIsAdmin true, recoveryEnabled false.
2. In Cloudflare Pages climeam-ai-agent Settings -> Variables and Secrets
   (Production), add Secret OWNER_RECOVERY_SECRET with a new random value of
   32+ characters generated in the browser. Never report the value.
3. Redeploy the same 0.8.1 ZIP (secret needs a new deployment to take
   effect). Verify bootstrap status recoveryEnabled true.
4. Open https://climeamai.meatnco.com/admin - the Owner password reset form
   shows. Fill email saad@climeam.com, the recovery code from step 2, and a
   new generated admin password (12+ chars, must not contain "saad") using
   the browser/vault secure fill so the password is saved for
   climeamai.meatnco.com. Submit: it must open the company dashboard.
5. Verify dashboard customers include Meat & Co. and Premier Pro Demo,
   reload and confirm the session persists, sign out, sign in again with the
   vault-saved password, and confirm a wrong password is rejected.
6. Delete OWNER_RECOVERY_SECRET in Cloudflare and redeploy the same ZIP.
   Verify recoveryEnabled false again. Recovery is now closed.
7. Client vault test: register a clearly labelled test client on the site
   with a generated password saved to the vault, verify the client dashboard
   opens, sign out and back in with the vault fill. Never report passwords.

## 5. Seed + test
Sign in as admin, then POST /api/admin/seed (creates Meat & Co. trial
300 credits + Pilot Test Clinic if missing).
Test: admin dashboard, Meat & Co. workspace (300/300 credits), Channels page
shows Connect with Meta + webhook https://climeamai.meatnco.com/webhooks/meta,
register a test client, AI test reply (decision cloudflare), website chat reply,
billing page, reports page, client dashboard/home speed.

## 6. Switch Meta URLs (only after step 3-5 pass)
Meta app 1541403741138669:
- Facebook Login / Settings -> Valid OAuth Redirect URIs: add
  https://climeamai.meatnco.com/api/channels/meta/callback
- Messenger -> Webhooks: Callback URL https://climeamai.meatnco.com/webhooks/meta
  Verify token = same value as Cloudflare META_WEBHOOK_VERIFY_TOKEN. Verify and save.
- Instagram -> Webhooks: same callback + token. Verify and save.
- WhatsApp webhook still blocked by "access to business Climeam" (unchanged).
- Privacy https://climeamai.meatnco.com/privacy.html and data deletion
  https://climeamai.meatnco.com/data-deletion.html stay the same.
Keep the old Supabase redirect/webhook entries until Meta test passes, then remove.

## 7. After live test
- ADMIN_SETUP_TOKEN is not used; delete it if still present.
- Supabase project can stay paused/off later; do not delete without user approval.
- GitHub release v0.8.2 must match the deployed ZIP.

## 8. v0.8.2 cache/session verification (parent browser)
1. Upload the 0.8.2 ZIP to Pages Production. No DNS/binding/secret change for
   this fix itself. If OWNER_RECOVERY_SECRET is still set from the reset,
   delete it and redeploy the same ZIP so recovery closes.
2. Verify https://climeamai.meatnco.com/api/health version
   0.8.2-cloudflare-session-cache-fix, and /admin HTML references
   bundle.js?v=0.8.2-<hash> (never ?v=0.8.0).
3. Open https://climeamai.meatnco.com/admin fresh and with the old stale
   session: staff sign-in shows at once. Sign in with the vault password:
   dashboard must render (not white splash), reload must persist, sign out/in
   must work.
4. Open https://climeam-ai-agent.pages.dev/admin: it must redirect to
   https://climeamai.meatnco.com/admin (canonical session host). Unique
   preview deployment URLs stay on pages.dev for testing.
