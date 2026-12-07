# Production deployment runbook

This runbook prepares a **single-property** hosted launch. It does not deploy the application. Production secrets, DNS, provider setup, and hosting must be supplied by the property owner.

## Supported launch scope

- One hotel and restaurant property, in PHP and Asia/Manila time.
- React frontend, Express API, and PostgreSQL database.
- Xendit for hotel booking deposits. Staff-entered cash, bank transfer, and external card terminal payments remain supported.
- SMTP for account verification, password reset, and reservation update email.
- Dining checks are staff-entered, non-itemized internal statements. Refunds are processed in the external provider and recorded in this app with a reference.
- For a senior/PWD dining check, staff copy the verified tax, service, statutory discount, eligible count, and reference from the authorized POS. The POS keeps ID evidence and issues the tax invoice. Do not use this mirror to determine eligibility.

## Hosting requirements

Use a host with persistent PostgreSQL, HTTPS, Node.js 22.12 or newer, npm 10 or newer, durable secret storage, and managed backups. Run the frontend and API behind HTTPS on the same public origin or configure the API CORS allowlist/proxy to the exact frontend origin. Do not expose PostgreSQL publicly. Terminate TLS at the host or trusted reverse proxy and forward requests to the API port.

The API process also runs the email outbox worker. Keep exactly one application worker for email unless the outbox worker is moved into a separately managed process. Multiple web processes are safe for the database workflows, but each currently runs its own email polling loop.

## Required backend environment

Set these values in the host's secret manager; never commit real credentials:

```text
NODE_ENV=production
PORT=<private API port>
CLIENT_ORIGIN=https://<public frontend hostname>
APP_BASE_URL=https://<public frontend hostname>
PROPERTY_LEGAL_NAME=<registered operator name>
PRIVACY_CONTACT_EMAIL=<monitored privacy contact>
PRIVACY_POLICY_URL=https://<reviewed full privacy policy>
PGHOST=<private database host>
PGPORT=<database port>
PGDATABASE=<production database name>
PGUSER=<least-privilege application user>
PGPASSWORD=<strong generated secret>
EMAIL_PROVIDER=smtp
EMAIL_FROM=<verified sender address>
SMTP_HOST=<provider host>
SMTP_PORT=587
SMTP_USER=<provider username, if required>
SMTP_PASSWORD=<provider password, if required>
XENDIT_SECRET_KEY=<Xendit secret key>
XENDIT_CALLBACK_TOKEN=<Xendit callback token>
XENDIT_PAYMENT_CHANNELS=<comma-separated enabled channel codes, if configured>
```

Set both `SMTP_USER` and `SMTP_PASSWORD`, or neither when the SMTP host uses IP allowlisting. Configure the Xendit webhook URL as `https://<public API hostname>/api/payments/webhook` and use the same callback token in Xendit and the application. Start with Xendit's test environment and test every enabled payment channel and callback before switching credentials to live mode.

The AI reservation assistant is optional. If enabled, store `MIXROUTE_API_KEY` as a server-side secret. `SMS_PROVIDER` currently defaults to console; do not advertise SMS notifications as available.

## Database rollout and recovery

1. Create an empty production database and a least-privilege application role. Require TLS for database connections when supported by the host.
2. Take and verify a provider-native backup before each schema rollout. Enable scheduled backups and point-in-time recovery where available. Perform a restore rehearsal before opening bookings.
3. Deploy the reviewed code and production environment values to a staging environment first.
4. Apply schema migrations using the release job: `npm run db:migrate`. Do not run the demo reset script against production.
5. Do not run `npm run db:seed` in production; it creates development demo accounts and sample inventory.
6. Start the API and frontend, then verify `/api/health`, sign-in, room availability, reservation creation, payment callback, and SMTP delivery.
7. Keep the previous application release available for rollback. Database migrations are forward-only; restore a backup only with an explicit incident decision and a recovery point agreed by the property owner.

This repository does not yet provide a production migration/seed separation command, automated deployment pipeline, or infrastructure-as-code configuration. Run migrations as an explicit release step after reviewing their SQL.

## Launch checks

- Confirm `NODE_ENV=production`; production validation rejects non-HTTPS origins, console email, or missing Xendit credentials.
- Confirm the customer account verification and password-reset emails arrive, links use the public HTTPS host, and expired/used links fail.
- Verify only active, verified customers can create bookings; confirm staff roles cannot access the other desk's records or financial actions.
- Test concurrent room/table bookings, check-in only for an inspected room, checkout-to-housekeeping turnover, and restaurant capacity limits.
- Test Xendit paid, expired, duplicate callback, and delayed callback cases. Reconcile provider transactions against local records.
- Test partial and full external refunds; ensure the system rejects amounts above the unrefunded balance and requires a provider/bank reference for completion.
- Confirm SMTP outbox retries, database backup monitoring, application logs, health alerts, and an owner for failed payments/refunds.
- Validate tax, service fee, cancellation, deposit, check-in, check-out, and no-show settings with the property before accepting bookings.
- Use a real staff account for each role. Remove or rotate every demo credential before public access.

## Known production limitations

- No multi-property tenancy, channel manager, itemized restaurant POS, kitchen display, floor plan, waitlist, or SMS service.
- Refund transfers happen outside the application; the application tracks requests and staff-entered completion references.
- Activity, transaction, notification, and staff-account lists have bounded record windows. Reservation searches are paginated.
- Email delivery is retried from PostgreSQL, but there is not yet an operator screen for inspecting or replaying permanently failed outbox jobs.
- Production hosting, DNS, monitoring, SMTP, Xendit live credentials, tax policy, and backup retention have not been configured or verified by this repository change.
- Printed booking statements and payment records are supplementary internal records, not registered Philippine tax invoices. Senior/PWD treatment and the property's full privacy notice remain launch blockers; see [real-world readiness](real-world-readiness.md). Admins must assign an owner for the privacy request queue and verify identity before disclosure or erasure.
