# Test report, version 0.6.0

30 December 2026. All tests ran on one test computer with a real Postgres 16 database and a real Chromium browser. Nothing was published, sent or charged.

## Result

| Test | Result |
| --- | --- |
| Server tests: accounts, roles, data separation, chat, counting, billing, ERP, channels, Customize, staff visit, payments, "Try Demo" | 64 of 64 passed |
| Web server, colours, translation files | 10 of 10 passed |
| Browser: "Try Demo" from the form to the email, the own password and the dashboard. Then the full story from sign-up to chat, booking, order, invoice, payment, staff dashboard, card, PayPal and Payoneer payments, Customize, staff visit | 20 of 20 passed |
| Browser: every button on every client and staff screen, with real accounts and records (about 430) | Passed |
| Browser: every page at 320, 360, 390, 768, 1024, 1440 and 1920 px | No sideways scrolling |
| Accessibility checker, WCAG 2.1 AA, phone and desktop, light mode | No findings |
| Browser console | No errors |
| Known weak packages (`npm audit`) | None |
| Production start with the files of the Docker images | Passed with version 0.4.0, not repeated. The Docker images themselves were not built: no Docker service on the test computer |
| Backup and restore | Passed with an earlier version, not repeated |

## Works for real, with the database

Accounts, two-step sign-in, team and roles. Contacts, pipeline, notes, tasks, CSV import and download. AI facts, website chat with the built-in agent, bookings, orders, leads, handover to a person. Conversation counting, credits, packs, auto top-up. Customer invoices with PDF and print. Client Dashboard. Company Dashboard with services, limits, plans, coupons, bills, audit log. Billing schedule and pause.

## Built, but tested only against stand-in servers

None of these is live. Each needs a real account and one real test.

| Part | Needs |
| --- | --- |
| Claude AI replies | API key with a spending limit |
| WhatsApp, Facebook, Instagram | Verified Meta business, app review, each client's token |
| Cards | Stripe account, keys, one test payment |
| PayPal | PayPal business account, keys, one test payment |
| Payoneer | Payoneer account. Staff confirm each payment by hand |
| "Try Demo" emails, billing emails and invoice emails | SMTP service, SPF, DKIM, DMARC |
| HubSpot, Salesforce, Zoho, GoHighLevel, Odoo, ERPNext, SAP, custom system | An account at each. Salesforce and Zoho also need a token refresh that is not built |

## Texts to check

- The policy pages: written without a lawyer. A lawyer must read them before you charge anyone.
- Bangla and Arabic: main texts only. A native speaker must check them. English is the start language.

## Not built

- Ecommerce sync, lead finder, API for clients, TikTok, Telegram, voice, extra locations. The app shows them as planned.
- WhatsApp templates for messages after 24 hours, and campaigns on WhatsApp.
- Automatic card charging without a click. bKash and Nagad.
- Email check for "Create account". "Try Demo" has it.
- Automatic deletion of old customers. Staff do it by hand (`operations.md`).

## Not tested

Many users at the same time, Safari and Firefox, a real phone, a security check by an outside person. No website is impossible to break into.
