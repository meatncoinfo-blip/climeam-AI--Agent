# Climeam AI Agent 0.5.1 backend deployment plan

Supabase project: `climeam-ai-agent`, ref `omfbfzliwmkguhdbuwtc`, Singapore, Healthy, no migrations yet.
Frontend: Cloudflare Pages at `climeamai.meatnco.com` / `climeam-ai-agent.pages.dev`.
GitHub repo linked in Supabase: `meatncoinfo-blip/climeam-AI--Agent`.

## Honest status

- Frontend demo is deployed.
- Supabase project exists.
- Database tables are not created until `supabase-migration-0.5.1.sql` is run.
- Full backend is not live yet.
- Version 0.5.1 backend is plain Node.js: API server, background worker, Postgres. It is not a drop-in Cloudflare Worker.

## Fastest safe route

### Route A, fastest pilot: Cloudflare Pages frontend + Node API/worker host + Supabase Postgres

Use existing Node API and worker with least rewrite. Host API/worker on a Node/Docker host, database on Supabase. Put Cloudflare in front for domain, SSL, Pages frontend and proxy rules.

Why fastest: existing code uses `pg`, `@node-rs/argon2`, `fs`, `http`, `nodemailer`, `pdfkit`, timers and advisory locks. Those fit Node host directly.

Use this if goal is first 5 pilot clients quickly.

### Route B, Cloudflare-native: Pages frontend + Workers/Pages Functions API + Supabase Postgres

Rewrite API layer to Fetch API handlers. Keep database schema and shared business rules where possible.

Why slower: every route, session cookie, database transaction scope, password hashing, PDF, mail, webhook raw body, ERP safe fetch and job runner must be adapted and retested.

Use this if goal is long-term Cloudflare-only running and lower fixed cost.

Recommendation: Route A for pilot speed, Route B as planned migration after pilot proves sales. Do not promise full Cloudflare Worker backend until route-by-route tests pass against Supabase.

## What must be adapted for Cloudflare Workers/Pages Functions

| Area | Current 0.5.1 | Cloudflare adaptation |
|---|---|---|
| HTTP server | Node `http` server in `apps/api/src/server.js`, `http.js` | Export `fetch(request, env, ctx)`; parse URL/method/headers/body with Fetch API |
| Database | `pg` Pool, max 10, transactions, `set_config` RLS scope, advisory lock | Use Supabase pooler connection string with a Worker-compatible Postgres client or Hyperdrive; one transaction per request; set `app.workspace_id`, `app.user_id`, `app.company_admin` inside transaction; test custom `climeam_app` login through pooler |
| Password hashing | `@node-rs/argon2` native package | Replace with Worker-compatible password hashing. Prefer Argon2id WASM if tested, or PBKDF2 via WebCrypto with migration plan. Existing hashes must remain verifiable or users reset password |
| Crypto/secrets | Node `crypto`, encrypted platform/workspace secrets | WebCrypto AES-GCM/HMAC/SHA-256; keep `APP_ENCRYPTION_KEY` in Worker secrets; test decrypt compatibility before moving saved keys |
| Files/fonts | `fs`, `path`, local TTF fonts | Bundle assets, use R2/Supabase Storage, or generate documents outside Worker. No local filesystem writes |
| PDF invoices | `pdfkit` plus local fonts | Use Worker-compatible PDF library, HTML-to-PDF service, or Node host for PDF endpoint. Test Bangla/Arabic fonts |
| Email | `nodemailer` SMTP | Use HTTPS email API provider, or Cloudflare Email Routing only for receiving/forwarding. SMTP sockets are not the normal Worker path |
| Worker jobs | Always-on loop every 60 seconds | Cloudflare Cron Triggers calling job handler; idempotent jobs; database lock or queue; split long jobs |
| Queues | Database tables and worker loop | Cloudflare Queues for email, ERP sync, webhook processing, reminders; dead-letter handling |
| Webhooks | Meta/Stripe/PayPal signed webhooks | Read raw body exactly, verify signature with WebCrypto, store event first, process async, return fast |
| ERP safe fetch | Node `dns`, `net`, `http/https`, pinned IP anti-SSRF | Rewrite SSRF protection for Fetch API. Block private/metadata hosts, redirects, oversized responses, timeouts. This needs security review |
| AI provider | Anthropic SDK in Node | Use provider HTTPS API directly with fetch, spending limits, timeout, usage logging. Add OpenAI/Gemini/Qwen router only after tests |
| Sessions/cookies | Server session cookie, MFA, origin checks | Same model possible in Worker; set Secure, HttpOnly, SameSite; check Origin; rate limit with Cloudflare/WAF/KV/Durable Objects |
| Rate limits | In-process/request config | Cloudflare rate limiting, KV counters or Durable Objects. In-memory limits do not work across isolates |
| Logging/monitoring | Console logs, worker heartbeat in DB | Workers Logs/Logpush, alerts, uptime check on `/health` and `/api/plans` |

## Pilot route priority

Build and test in this order:

1. `GET /health`
2. `GET /api/plans`
3. Auth: register, login, logout, `GET /api/auth/me`, MFA for staff
4. Workspace creation/selection, team membership, service access
5. Client dashboard summary, credits and usage ledger
6. Setup: agent profile, products/services, FAQs, website widget config
7. Website chat: config, start, messages, built-in agent reply, lead capture
8. Inbox conversations, human takeover, reply, read state
9. CRM contacts, notes, tasks, pipeline basics
10. Bookings and orders
11. Customer invoices, invoice payments, PDF
12. Billing profile, plan, credit pack, manual paid marking
13. Company Admin dashboard, customers, plan/status/service access/limits/credits
14. Billing emails and reminders via cron/queue
15. Meta WhatsApp/Facebook/Instagram webhooks after app approval
16. Stripe/PayPal webhooks after test-mode payment test
17. ERP/CRM sync after SSRF/security review

## Environment and secrets

Store secrets in Cloudflare Worker secrets or Node host secret manager. Never in GitHub, frontend, ZIP or chat.

Required:
- `DATABASE_URL`: limited `climeam_app` Supabase connection string only
- `APP_ENCRYPTION_KEY`: 32 random bytes, base64
- `APP_ORIGINS`: `https://climeamai.meatnco.com,https://climeam-ai-agent.pages.dev`
- `NODE_ENV=production`
- `ALLOW_SIGNUP`: decide true/false for pilot
- `REQUIRE_ADMIN_MFA=true`
- `REQUESTS_PER_MINUTE`: set pilot limit

Email, when ready:
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` for Node route
- Or email API key for Worker route

Payments, when ready:
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- PayPal client ID/secret are saved encrypted through admin in current design; test before live

Meta, when ready:
- `META_APP_SECRET`
- `META_VERIFY_TOKEN`

AI:
- Current design saves Claude key encrypted through Company Admin. Keep provider spending limit.
- If adding OpenAI Luna/Terra router, store provider key as server secret and log token cost per workspace.

Not needed in frontend:
- Supabase service role key
- Database password
- AI provider key
- Meta app secret
- Stripe secret key

## Supabase database notes

- Run `supabase-migration-0.5.1.sql` once in SQL Editor.
- Expected verification: 67 public tables, 3 plans, 7 migrations recorded, `climeam_app_can_login=false` before password step.
- Then owner sets `climeam_app` login password securely.
- Test limited role: can read plans, cannot bypass RLS, cannot read another workspace without scope, cannot delete protected tables.
- Confirm Supabase pooler username format for custom role. If custom role cannot login through pooler, use direct connection with strict pool limits or redesign database access. Do not switch API to owner/postgres role.
- Free plan has no automatic backup shown. Export schema/data before real clients, upgrade before charging many clients.

## Cloudflare deployment notes

Frontend:
- Pages project `climeam-ai-agent`
- Custom domain `climeamai.meatnco.com`
- API calls must go to same origin `/api/...` through Pages Functions/Worker route, or frontend must be configured for API origin with CORS and cookie rules. Same-origin is safer for cookies.

Worker starter in this package:
- `cloudflare-worker-api/wrangler.toml`
- `cloudflare-worker-api/src/index.js`
- Health and plans are real static responses.
- Auth and database routes are placeholders returning `501 not_connected`.
- It is a starter only, not full backend.

## Acceptance tests before pilot clients

1. Supabase migration verification counts match.
2. Limited DB role login works, owner role not used by API.
3. Register owner, create workspace, login, logout, session expiry.
4. Staff admin MFA works.
5. Client A cannot read Client B contacts, chats, orders, invoices or credits.
6. Website chat creates contact, conversation, lead/order/booking and usage record.
7. Credits deduct by 24-hour/10-reply rule and stop at limit.
8. Admin can change plan, credits, service access and status; audit log records it.
9. Invoice create, PDF, mark paid, billing email queue.
10. Backup/export tested.
11. Error logs and uptime alert working.
12. Security review by Jesun bhai or developer before charging.
