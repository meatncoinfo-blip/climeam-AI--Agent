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
