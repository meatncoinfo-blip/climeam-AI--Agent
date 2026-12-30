# Database guide

`npm run db:migrate` makes or updates the database. It runs each file in `database/migrations` once, in order. If one fails, it is undone and nothing changes. It needs the owner login in `ADMIN_DATABASE_URL` and a password for the limited login in `APP_DB_PASSWORD`.

- `001` first tables. A database that was made by hand from `schema.sql` is recognised and kept.
- `002` accounts, sessions, preferences, languages, and the rules that keep businesses apart. It adds. It does not remove tables or records.
- `003` what the limited login may do.
- `004` website chat, counting, invoices, keys, ERP links, billing and emails. It adds. It removes nothing.
- `005` one new column, `conversations.team_read_at`, for unread chats. Old chats count as read. It removes nothing.
- `006` table `customizations` (each publish is a new row, so an earlier version can come back) and two columns in `sessions` for staff visits. It removes nothing.
- `007` table `payment_attempts` for PayPal orders and Payoneer reports, and a rule that one provider payment counts once. It removes nothing.
- `008` two columns for the "Try Demo" accounts: `users.temporary_password_until` and `emails.secret_enc` (the encrypted temporary password, deleted after sending). It removes nothing.

There is no sample data. Back up before every update: see `operations.md`.
