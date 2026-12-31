# Climeam speed: Supabase improve now, Cloudflare staged later

Date: 2026-12-31

## Evidence
Before fix, warm public routes were about 0.19-0.50s, but health cold/DB checks hit about 2.86-3.02s in 3 of 5 calls. After 0.6.7 deploy, health/plans/site/auth/channels/billing/admin unauth checks were about 0.20-0.47s warm. First calls after deploy can still cold-start around 2.8-2.9s.

## Implemented now, Supabase 0.6.7
- Backend Edge version 36, API 0.6.7-pilot-edge-speed.
- Health DB cache 60s to 300s.
- Transaction scope + role combined into one query instead of two.
- Retry only transient connection/timeout errors, not every error 3 times.
- DB pool max 5 to 3, idle timeout 60s to 300s, connect timeout 10s to 5s.
- Preserved Meta App ID, Gemini, Admin/Billing auth responses.

## Cloudflare D1/Workers feasibility
Feasible, and no live clients makes timing good, but it is a rewrite, not a database copy:
- Backend is 1,605 lines Deno/Postgres with RLS role scope, jsonb, Postgres types/functions, transactions.
- D1 is SQLite: no Postgres RLS, no jsonb operators, different dates/uuid/numeric handling.
- Meta/Gemini/Admin/Billing logic can move, but every route needs D1 query rewrite and auth/workspace isolation tests.
- Cloudflare Workers would remove Supabase Edge cold DB connection and put API near Pages. D1 reads are fast; writes are single-primary and need careful batching.
- Safer staged path: first move API to Cloudflare Workers while keeping Supabase Postgres through Hyperdrive/pooler, measure. Then migrate tables to D1 module by module only if Workers+Postgres is still slow or cost is wrong.
- Do not switch live Meta webhook/OAuth redirect until Worker API passes Admin, Billing, Gemini website chat, Meta webhook verify, OAuth callback, CRM, bookings/orders/invoices tests.

## Recommendation
Keep improved Supabase for immediate Meta test. Build Cloudflare Workers API prototype next, same routes, Supabase Postgres first. If prototype is consistently under 300ms warm and cold start under 1s, switch frontend API base and Meta URLs. D1 full migration only after that proof.
