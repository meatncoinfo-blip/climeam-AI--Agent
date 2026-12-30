# Climeam AI Agent & CRM

Version 0.5.7. AI Agent + CRM for clinics, restaurants, salons, automobile, real estate and shops. Monthly subscriptions, separate client workspace/login, Company/Admin dashboard, client dashboard, CRM, bookings, orders, invoices, website chat with Gemini AI.

## Live
- Frontend: https://climeamai.meatnco.com (Cloudflare Pages)
- Backend: Supabase Edge Function `climeam-api` v26, API 0.5.7-pilot-edge-admin-client
- Database: Supabase Postgres, 67 tables
- AI: Gemini `gemini-3.1-flash-lite` via Supabase secret `GEMINI_API_KEY` (never in repo)

## Structure
- `frontend/` Cloudflare Pages site
- `backend/supabase/functions/climeam-api/` Edge API
- `database/` Postgres migration
- `docs/` plan and deployment notes

## Plans
Starter $49/300 conversations, Growth $99/1,000, Pro $199/2,000.

## Not live yet
Email sending, payments, Meta WhatsApp/Facebook/Instagram, Shopify/WooCommerce, Telegram/TikTok/X.

## Secrets
Copy `.env.example`, set real values only in Supabase/Cloudflare secrets. Never commit keys/passwords.
