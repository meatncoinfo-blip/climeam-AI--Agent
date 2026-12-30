# Security and privacy checklist

No website is impossible to break into. This list says what is built and tested, and what is still open.

## Built, with an automatic test

- [x] Passwords: Argon2id, 12 characters or more, common passwords refused. Never stored or logged as text.
- [x] Sessions: random, stored only as a hash, cookie hidden from scripts, end after 12 quiet hours or 7 days.
- [x] Two-step sign-in with recovery codes. Required for Climeam staff. Secrets are encrypted in the database.
- [x] Limits on password and code guesses, also when many guesses arrive at the same moment.
- [x] "Try Demo": the temporary password opens nothing except the page for an own password. It ends after 7 days or first use. It is encrypted until the email is sent, then deleted. Limits per email and per visitor address.
- [x] One-time links for invites and password resets. They end after first use.
- [x] Each business sees only its own data. Postgres enforces this.
- [x] Roles checked on the server for every request.
- [x] Requests from other websites are refused (CSRF).
- [x] Saved text cannot run as code (XSS). The page also blocks scripts that are not ours (CSP).
- [x] Database questions use parameters only (SQL injection).
- [x] Bad addresses and large or broken requests do not stop the server.
- [x] Activity log that the app cannot change or delete.
- [x] API keys: encrypted on the server, never shown again, can be removed at any time.
- [x] Website chat: works only on allowed websites. One visitor cannot read another visitor's chat. Speed limits.
- [x] Payment keys: encrypted, staff only, never shown again. Card numbers never reach Climeam.
- [x] Meta, Stripe and PayPal calls: refused without a correct signature. The same call twice counts once. The paid amount is checked.
- [x] ERP links cannot reach private or internal addresses.
- [x] Prices and free times are checked by the server, not by the AI.
- [x] Health questions to the clinic agent go to a person. No medical advice.
- [x] Locked services are refused by the server, not only hidden on the screen.
- [x] Backup script, with one restore test.
- Customize: only staff with two-step sign-in. The server checks every value again. Texts are shown as text, never as code. Links must start with https or be a page of this site.
- Staff visit: a reason, one hour, each change in the log of the client. Staff cannot reply to customers, send campaigns, take payments, change the team or the plan, or download data during a visit.

## Do before real customers

- [ ] HTTPS on the live domain, `NODE_ENV=production`, `TRUST_PROXY_HOPS` set correctly.
- [ ] Daily backup on the live database, and one real restore test.
- [ ] A safe copy of `APP_ENCRYPTION_KEY`, away from the backup.
- [ ] Email service. "Try Demo" accounts prove their email with the temporary password. "Create account" does not check the email yet, and staff send reset links by hand.
- [ ] Uptime and error alerts (`operations.md`).
- [ ] A lawyer reads the policy pages. They are drafts.
- [ ] A check by an outside security person.
- [ ] One test with a real account for each service: Claude, Meta, Stripe, PayPal, email, each ERP.
