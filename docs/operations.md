# Daily operation

## Backup

```bash
ADMIN_DATABASE_URL=... BACKUP_DIR=/safe/place RESTORE_TEST_URL=postgres://owner:...@localhost/postgres bash scripts/backup.sh
```

Run it once a day, for example with cron. It saves one file and keeps 30 days. With `RESTORE_TEST_URL` it also restores the file into a scratch database and counts the records. Keep the files on another computer. Keep `APP_ENCRYPTION_KEY` apart from them. Without that key, saved API keys cannot be read.

## Monitoring

- Uptime: call `https://YOUR-DOMAIN/api/plans` every minute. It fails when the web server or the API is down.
- Worker: the Company Dashboard shows a warning when the worker has not run.
- Logs: the API and the worker write one JSON line per event. Send them to a log service and set an alert on `"level":"error"`.
- Money: set a spending limit at the AI provider too.

No outside monitoring service is connected yet.

## When a customer leaves

1. The client can download contacts, orders and invoices as CSV.
2. The owner cancels in Billing. The service runs until the end of the paid time.
3. The Data Policy promises deletion on request within 30 days. This is a job for staff, by hand: make a last backup, then run `delete from workspaces where id = '...'` with the owner login. Everything of that business goes with it.
4. Old backups with that data disappear after 30 days.
