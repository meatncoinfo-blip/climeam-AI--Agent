# Architecture

```
Browser, chat widget  ->  Web server (apps/web/serve.js)  ->  API (apps/api)    ->  Postgres
                          pages, styles, safe headers         sign-in, rights       data kept apart per business
Meta, Stripe, PayPal webhooks ->  the same way                                             ^
                                                              Worker (apps/worker) |  billing, emails, reminders, ERP sync
```

One shared system serves all clients. The browser talks to one address only. The web server passes `/api/` and `/webhooks/` on to the API.

## How one business is kept away from another

1. The API reads the session and knows the person, the business and the role. The browser cannot choose these.
2. The API connects with a limited login, `climeam_app`. It tells Postgres which business the request is for.
3. Postgres itself hides every row of other businesses (row level security). A mistake in the API code cannot show them.
4. Links between tables include the business number, so a record can never point to another business.

The API refuses to start with a login that could go around these rules.

## Roles

| | Owner | Admin | Agent | Viewer |
| --- | --- | --- | --- | --- |
| See customers, tasks and team | Yes | Yes | Yes | Yes |
| Change customers, notes and tasks | Yes | Yes | Yes | No |
| Invite people, see the activity log | Yes | Yes | No | No |
| Give the admin or owner role | Yes | No | No | No |

Climeam staff is a separate right on the person, not a role in a business. It works only at `/admin` and needs two-step sign-in. The address is hidden from search engines, but the protection is the sign-in, not the hidden address. Every staff change is written to the activity log.

## From message to record

1. A message arrives from the chat widget or a Meta webhook. The API checks the token or the signature.
2. `credits.js` counts the conversation. At zero credits the AI stays quiet and the team is told.
3. `chat.js` answers. With a key it asks Claude, with a few small tools: save a lead, look up, free times, book, order, call a person. Without a key it uses the built-in agent. Both use the same tools, and the server checks each price and each free time itself.
4. The contact, booking, order and invoice are saved together, or not at all.

## Keys

Every key is encrypted (AES-256-GCM) with `APP_ENCRYPTION_KEY` before it is saved. The API gives back only the last four letters.

## Front end files

- `core.js` helpers, page changes, dialogs. `theme.js` colours. `i18n.js` languages.
- `site.js` public pages. `account.js` sign-in and account. `client.js` Client Dashboard. `admin.js` Company Dashboard.
- `custom.js` puts published texts, colours, notice and contact details on the page. `customize.js` is the staff screen. `packages/shared/src/customize.js` has the lists and the checks, used by browser and server.
- `widget.js` the chat that clients put on their website.
