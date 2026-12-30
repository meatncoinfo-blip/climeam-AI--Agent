# Automatic billing emails

The worker looks every minute. Each email and each invoice has one unique key, so nothing is sent twice.

| When | What happens |
| --- | --- |
| 3 days before renewal | Invoice made and emailed. Renewal reminder |
| 1 day before | Payment reminder |
| Paid | Receipt. New credits start |
| Day 1, 3 and 5 after the due date | Payment failed notice with the payment link |
| After 7 days unpaid | Service paused. All data stays |
| Paid later | Service starts again, with an email |
| 80% and 100% of credits used | Credit warning |
| Trial ending, cancellation | One email each |
| "Try Demo" form | Email address and temporary password. It works for 7 days. The free days start at the first sign-in |
| "Try Demo" with an email that has an account | A short note, without a password |

Automatic card charging without a click is not built. The customer pays through the link in the email, by card, PayPal or Payoneer.

Staff controls, at `/admin`: sender, reply address, tax, currency, email previews, test email, automatic billing on or off for one customer, resend, mark as paid, coupon, refund note.

## Connect the email service

1. Choose a service with SMTP. Verify your sending domain there.
2. Add three DNS records at your domain. The service gives you the exact values. They look like this:

```
example.com                      TXT   v=spf1 include:YOUR-EMAIL-SERVICE ~all
SELECTOR._domainkey.example.com  TXT   (the DKIM value from the service)
_dmarc.example.com               TXT   v=DMARC1; p=none; rua=mailto:reports@example.com
```

3. Start with `p=none`. When the reports look right, change it to `p=quarantine`.
4. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `MAIL_FROM`. Restart the API and the worker.
5. Open `/admin`, Billing, Sender and tax, and press Send test email. Check that it reaches Gmail and Outlook, not the spam folder.
