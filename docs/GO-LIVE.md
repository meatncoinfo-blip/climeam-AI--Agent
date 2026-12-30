# Go live, step by step

You need three things: a server (a VPS with Ubuntu, 2 GB memory or more), a domain name, and an email service with SMTP. Shared hosting that runs only PHP does not work: this project needs Node.js or Docker, and Postgres.

In this guide the domain is `app.example.com`. Put in your own domain each time.

## 1. Domain

At your domain company, add an `A` record for `app.example.com` with the IP address of the server.

## 2. Files and settings

1. Install Docker with the Compose plugin, nginx and certbot on the server.
2. Copy the project to the server, for example to `/opt/climeam`.
3. Copy `.env.example` to `.env` and fill it in:

| Name | Value |
| --- | --- |
| `DB_OWNER_PASSWORD`, `APP_DB_PASSWORD` | Two different values from `openssl rand -hex 24` |
| `APP_ENCRYPTION_KEY` | `openssl rand -base64 32`. Keep a copy in a safe place. Without it, saved keys are lost |
| `APP_ORIGINS` | `https://app.example.com`, exactly as in the browser, with no slash at the end. A wrong value makes every sign-in and every form fail |
| `NODE_ENV` | `production` |
| `TRUST_PROXY_HOPS` | `2` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | From your email service |

Never send these values in a chat or an email.

## 3. Email

"Try Demo" sends the visitor an email with the address and a temporary password. That needs the five email values.

1. Verify your domain at the email service. Add the SPF, DKIM and DMARC records that it shows. Without them the emails land in spam. See `billing-emails.md`.
2. Without an email service nothing breaks: the page says that no email was sent, and the request is in `/admin`, Requests.

## 4. Start

```bash
cd /opt/climeam
docker compose --env-file .env -f config/docker-compose.yml up -d --build
```

This makes the database, the tables and starts the web server, the API and the worker.

## 5. HTTPS

1. Get the certificate: `sudo certbot certonly --nginx -d app.example.com`.
2. Copy `config/nginx.example.conf` to `/etc/nginx/conf.d/climeam.conf`. Put in your domain. Remove `*.app.example.com` if you have no certificate for it.
3. Run `sudo nginx -t` and then `sudo systemctl reload nginx`.

Sign-in works only over https when `NODE_ENV` is `production`.

## 6. Your staff account

1. Open `https://app.example.com` and create a normal account.
2. Give it staff rights:

```bash
docker compose --env-file .env -f config/docker-compose.yml run --rm migrate node scripts/company-admin.js grant you@example.com
```

3. Open `https://app.example.com/admin`, sign in, and turn on two-step sign-in.

## 7. Check before you tell anyone

- [ ] Fill in "Try Demo" with your own email. The email arrives, the temporary password works, and you choose your own password.
- [ ] `/admin`, Billing, Sender and tax: fill it in and press "Send test email".
- [ ] `/admin`, Billing, Payment methods: connect with test keys, make one test payment, then save the live keys.
- [ ] `/admin`, Customize: add your contact email and phone.
- [ ] The daily backup runs (`operations.md`).
- [ ] A lawyer has read the policy pages.
- [ ] The open points in `security-privacy-checklist.md` are done.
