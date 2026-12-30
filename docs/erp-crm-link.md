# ERP and CRM link

Each client connects its own system in its own workspace: ERP and CRM link. The service is part of Pro. Staff can open it for others.

| System | Sends | Receives | Needs |
| --- | --- | --- | --- |
| HubSpot | Contacts, orders | Contacts | Private app access token |
| Salesforce | Contacts, orders | Contacts | Web address, access token |
| Zoho CRM | Contacts, orders | Contacts | Web address, OAuth access token |
| GoHighLevel | Contacts | Contacts | Private integration token, location ID |
| Odoo | Contacts | Contacts | Web address, database, login, API key |
| ERPNext | Contacts | Contacts | Web address, API key and secret |
| SAP S/4HANA | Contacts | Contacts | Web address, communication user, password |
| Custom | Contacts, leads, orders, bookings, invoices, products, payments | Contacts, products, orders, bookings | Web address, API key |
| CSV file | | Contacts, products | A file |

Salesforce and Zoho access tokens end after a short time. For daily use they need a refresh token flow. That is not built yet, so use them for a test only. No system was tested with a real account.

The worker syncs every 15 minutes. The screen shows the last sync, the error log, a retry button and Disconnect, which deletes the keys.

## Your own system (Custom)

Climeam calls the address that the client enters. All data is JSON.

| Call | Meaning |
| --- | --- |
| `GET {address}/test` | Answer 200 when the key is right |
| `POST {address}/orders` | A new record. Answer `{"id":"your-number"}` |
| `PUT {address}/orders/{id}` | A changed record |
| `GET {address}/orders?since=2026-12-29T10:00:00.000Z` | New records for Climeam, up to 500: `[{"id":"1", ...}]` |

Each call has `Authorization: Bearer <API key>`. When a signing secret is set, calls that send data also have `x-climeam-timestamp` and `x-climeam-signature`. The signature is `sha256=` and the HMAC-SHA256 of `timestamp + "." + body`. The address must be public and use https.
