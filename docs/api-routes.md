# API routes

All data is JSON. A change needs the session cookie and must come from an address in `APP_ORIGINS`. Errors look like `{ "error": "code", "message": "text for people", "fields": { "email": "..." } }`. The server takes the workspace from the session, never from the browser.

## Open to all

| Route | Use |
| --- | --- |
| `GET /health`, `GET /api/plans`, `GET /api/languages[/:code]` | Status, plans, translations |
| `POST /api/auth/trial` | "Try Demo": makes a trial account and emails a temporary password. The answer is the same for a known and an unknown email |
| `POST /api/auth/first-password` | The own password at the first sign-in |
| `GET /api/auth/me`, `POST /api/auth/register`, `login`, `mfa/verify`, `logout` | Accounts |
| `POST /api/auth/link/check`, `link/use` | One-time links: invites and password resets |
| `POST /api/contact` | Contact form |
| `GET /api/chat/:key/config`, `POST /api/chat/:key/start`, `GET` and `POST /api/chat/:key/messages` | Website chat. Checks the website address and the visitor's own token |
| `GET` and `POST /webhooks/meta`, `POST /webhooks/stripe`, `POST /webhooks/paypal` | Signed calls from Meta, Stripe and PayPal |
| `GET /api/payments/paypal/return` | PayPal sends the client back here. The server asks PayPal, takes the payment and opens the invoice |

## Signed in

| Route | Use |
| --- | --- |
| `POST /api/auth/workspace` | Change business |
| `/api/account/profile`, `preferences`, `password`, `sessions`, `mfa/start`, `mfa/enable`, `mfa/disable` | Own account |

## In a workspace

| Route | Use |
| --- | --- |
| `GET /api/client/workspaces/:id/dashboard`, `GET /api/reports`, `GET /api/audit` | Plan, credits, numbers, activity log |
| `GET /api/setup`, `PUT /api/setup/agent`, `widget`, `ai-key`, `onboarding`, `/api/setup/products`, `faqs`, `POST /api/ai/test-reply` | Teach and test the agent |
| `GET /api/channels`, `PUT` and `DELETE /api/channels/:type` | Meta channels |
| `/api/crm/contacts`, `contacts/import`, `contacts/:id/notes`, `/api/crm/tasks` | CRM |
| `/api/inbox/conversations`, `/:id`, `/:id/reply` | Inbox, take over, give back, mark as read or unread (`read` in PATCH) |
| `GET /api/pending` | The "Waiting for you" list on Home: chats, replies not sent, orders, invoices, tasks, connections |
| `/api/bookings`, `/api/bookings/slots`, `/api/orders`, `/api/orders/check` | Bookings, orders, fraud check |
| `/api/invoices`, `/:id/send`, `/:id/payments`, `/:id/cancel`, `/:id/pdf`, `/api/invoice-settings` | Customer invoices |
| `/api/quick-replies`, `/api/templates`, `/api/flows`, `/api/automations`, `/api/campaigns` | Message tools |
| `/api/erp`, `PUT /api/erp/:system`, `/:id/test`, `/:id/sync`, `/:id/log`, `/:id/disconnect` | ERP and CRM link |
| `/api/billing`, `profile`, `plan`, `pack`, `checkout`, `payoneer`, `cancel`, `resume`, `invoices/:id/pdf` | The client's own bill from Climeam |
| `/api/team`, `/api/team/invites`, `/api/team/members/:id`, `PATCH /api/workspace`, `/api/support` | Team, business, help |

## Climeam staff

Needs the staff right and two-step sign-in. Every change is written to the audit log.

| Route | Use |
| --- | --- |
| `GET /api/admin/dashboard`, `GET /api/admin/workspaces/:id` | All customers, one customer |
| `/api/admin/workspaces/:id/plan`, `status`, `service-access`, `limits`, `credits`, `billing`, `invoices` | Control one customer |
| `POST /api/admin/invoices/:id/:action` | Resend, mark paid, refund note |
| `PUT /api/admin/payments/stripe`, `paypal`, `payoneer`, `DELETE` for the first two | Connect and disconnect ways to pay. Keys go in and never come out |
| `/api/admin/settings`, `settings/billing`, `test-email`, `coupons`, `ai-key` | Company settings |
| `/api/admin/support/:id`, `enquiries/:id`, `password-reset-link`, `languages/:code` | Requests, reset link, translations |
| `GET /api/site` | Public. The published settings of the website |
| `GET`, `PUT /api/admin/customize`, `POST /api/admin/customize/restore` | Look and texts of the website, of all client dashboards or of one. `PUT` needs the version it started from, so two people cannot overwrite each other |
| `PATCH /api/admin/workspaces/:id/details` | Name, business type, currency, time zone |
| `POST /api/admin/workspaces/:id/visit`, `POST /api/admin/visit/end` | Staff visit: a reason, one hour, all changes in the log of the client |
