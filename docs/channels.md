# Connect the channels

Website chat needs no outside account. The other three need Meta.

## Climeam does this once

1. Make a Meta Business account and finish business verification.
2. Make an app at https://developers.facebook.com and add WhatsApp, Messenger and Instagram.
3. Copy the app secret into `META_APP_SECRET`. Choose a long random text for `META_VERIFY_TOKEN`. Restart the API.
4. In the Meta app, set the webhook address to `https://YOUR-DOMAIN/webhooks/meta` and enter the same verify token. Subscribe to `messages`.
5. Ask for app review. Messages from the public arrive only after Meta says yes.

## Each client does this

| Channel | ID to enter | Access token needs |
| --- | --- | --- |
| WhatsApp | Phone number ID (not the phone number) | A permanent system user token with `whatsapp_business_messaging` |
| Facebook | Page ID | Page token with `pages_messaging` |
| Instagram | Instagram professional account ID | Token with the right to manage Instagram messages |

Open Channels, choose the channel, enter both, press Connect. Climeam asks Meta if they are right. Only then it shows Connected. The token is encrypted and never shown again. Disconnect deletes it.

## Rules

- A business may reply freely for 24 hours after the customer's last message. After that WhatsApp needs an approved template. Sending templates is not built yet.
- STOP from a customer ends marketing messages to them.
- Test with your own phone first: one question, one booking, one handover to a person.
