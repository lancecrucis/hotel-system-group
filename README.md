# Hotel and Restaurant Reservation with Tracking System

A single-property hotel and restaurant reservation and operations system. It supports online hotel booking and Xendit checkout, dining reservations with staff-entered checks, front desk and housekeeping operations, external refund tracking, and administrative reporting.

- **Frontend:** React + TypeScript + Vite
- **Backend:** Node.js + Express + TypeScript
- **Database:** real PostgreSQL (data is really saved, not faked)
- **Users:** guests book, reception staff manage arrivals and payments, admins manage accounts

---

## 1. Install these first

| Tool | Why you need it | What to remember |
| --- | --- | --- |
| [Git](https://git-scm.com/downloads) | to download the code | — |
| [Node.js 22.12+](https://nodejs.org/en/download) | runs the app | the installer already includes npm |
| [PostgreSQL](https://www.postgresql.org/download/) | the database itself | must include `initdb` and `pg_ctl` |

See [platform-specific setup](#more-setup-details) below if you need help installing these tools. Linux Mint instructions are included there.

Not sure if you have everything? After cloning, `npm run doctor` tells you which required tools are missing.

---

## 2. Download the project and choose your branch

Open PowerShell (Windows) or Terminal (Linux/macOS), then run:

```powershell
git clone https://github.com/lancecrucis/hotel-system-group.git
cd hotel-system-group
```

Switch to the branch already assigned to you:

```powershell
git switch kath
```

Use your own branch name in the command: `kath`, `jesus`, `redgie`, or `lance`. Do not create a new branch for this project.

---

## 3. Install and run

```powershell
npm ci
npm run dev
```

Open **https://localhost:5173** in your browser and accept the locally generated development certificate warning. Keep the terminal open while using the app; press `Ctrl+C` to stop it. The database starts automatically and can remain running between sessions.

On the first run, the project also creates its local settings, database tables, and demo data. `npm run doctor` is an optional troubleshooting check if startup reports a missing tool.

---

## 4. Set up the database file

**You do not need to do anything here.** `npm run dev` creates `backend/.env` for you on the first run, with a random database password.

Just remember:

- `backend/.env` is private. It is ignored by Git, so never commit it.
- **Do not edit `PGPASSWORD` by hand.** The local database remembers the password it was first created with. Changing it in the file breaks the connection.

---

## 5. First-run details

The first `npm run dev` automatically:

1. Checks your machine (`doctor`)
2. Creates `backend/.env` with a random password
3. Starts a database just for this project
4. Creates all the tables
5. Adds demo rooms, tables, and accounts
6. Starts the frontend and the backend

The terminal keeps printing logs while the app is running. Leave it open.

To stop the apps, press `Ctrl+C`. The local database remains running between sessions.

### Hotel reservation assistant

The customer-facing assistant is available from the landing and room pages. It can search live room availability, prepare a room booking, prepare a room cancellation, and check the signed-in customer's reservation status. Booking and cancellation require the customer to review a confirmation card and click the backend confirmation button.

To enable the AI provider, add these values to `backend/.env`:

```text
MIXROUTE_API_KEY=your-server-side-key
MIXROUTE_BASE_URL=https://api.mixroute.ai/v1
MIXROUTE_MODEL=deepseek-v4-flash
```

The API key stays on the backend. If it is not configured, the rest of the reservation system still runs and assistant requests return a controlled configuration error. The assistant uses migration `015_assistant_confirmation_intents.sql` for short-lived, one-time confirmation requests.

### Gmail verification emails

Registration creates an unverified account and emails a single-use link that expires after 30 minutes. Resend is available after a one-minute cooldown, with an hourly limit. For Gmail delivery, enable two-step verification on the sending Google account and create a [Google App Password](https://nodemailer.com/guides/using-gmail/#app-password-requires-2-step-verification). Put these values in `backend/.env` and restart the backend:

```text
EMAIL_PROVIDER=smtp
EMAIL_FROM=youraddress@gmail.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=youraddress@gmail.com
SMTP_PASSWORD=your-16-character-app-password
```

Use the Gmail address for both `EMAIL_FROM` and `SMTP_USER`; `SMTP_PASSWORD` is the App Password, not your normal Google password. The console provider remains available for local testing when Gmail credentials are not configured.

### Live booking notifications

The notification bell receives booking, schedule, cancellation, and payment notices over Socket.IO. Notices are stored in PostgreSQL, so signing in or reconnecting reloads missed items. The socket uses the same login session as the API; no separate key is needed. The database migration for live notices runs with the normal setup process. Booking and payment emails continue through the existing email outbox and configured SMTP provider.

### PDF reports and booking documents

Admin Reports downloads a revenue and reservation PDF for the selected date range. Staff can download a transaction-history PDF for their desk and current search. Confirmed reservations and recorded payments have downloadable confirmation and payment PDFs on the reservation details page. These files are generated from the database on the backend and are internal records; the property must issue its authorized tax invoice separately.

### Alternative verification before hotel payment

Cloudflare Turnstile is the human check on registration, Forgot Password, and the step before online payment. The backend validates each token with Cloudflare before creating an account or sending a reset link. Create a widget in the [Cloudflare Turnstile dashboard](https://developers.cloudflare.com/turnstile/get-started/) for the site's hostname. Set its **site key** in `frontend/.env` as `VITE_TURNSTILE_SITE_KEY=...` and its **secret key** in `backend/.env` as `TURNSTILE_SECRET_KEY=...`, then restart `npm run dev`. Keep the secret key on the backend only; production refuses to start without it.

For local testing, Cloudflare provides a visible test site key `1x00000000000000000000AA` and matching test secret `1x0000000000000000000000000000000AA`. These always pass and must be replaced with real widget keys for actual human verification. Without any keys, local development skips the check.

### If `npm` does not work in PowerShell

Windows blocks `npm.ps1` on some machines. Use `npm.cmd` instead:

```powershell
npm.cmd ci
npm.cmd run doctor
npm.cmd run dev
```

---

## 6. Log in with a demo account

These are also shown on the sign-in page.

| Who | Email | Password |
| --- | --- | --- |
| Guest (Lance Crucis) | `lance.crucis@laillustrada.test` | `Prototype123!` |
| Reception staff | `hotel@laillustrada.test` | `Prototype123!` |
| Restaurant staff | `restaurant@laillustrada.test` | `Prototype123!` |
| Administrator | `admin@laillustrada.test` | `Prototype123!` |

Use these only on your own machine with the demo data.

---

## 7. Try the whole flow (about 5 minutes)

1. **Log in as the customer.**
2. Click **Book a room**, pick your dates, choose a room, continue.
3. Review the price, then pay the deposit in the hosted checkout. The room is confirmed after payment is verified.
4. Check it under **My reservations**.
5. **Log out** and log in as staff.
6. Open your booking under **All reservations**.
7. Click **Check in**, then **Record payment**, then **Check out**.
   - Checkout refuses until the balance is fully paid. That is on purpose.
8. **For the restaurant:** book a table (confirmed immediately), then as staff click
   **Mark arrived → Seat guests → Complete visit**.

**To see a refund:** complete a hotel or dining payment, open the finished reservation as the responsible staff role, create a refund ticket, process the refund with the external payment provider, then record its reference in the app.

---

## 8. Rules of the prototype

**Bookings**

- Online room bookings hold a physical room during checkout and confirm after a verified deposit payment; staff do not approve paid bookings.
- Available online dining bookings are also confirmed immediately (no guest hold step).
- Public hotel bookings require a reviewed quote and Xendit deposit; authorized payment callbacks are idempotently recorded. A delayed payment after the room is released creates a full-return ticket.
- Hotel stays are **1 to 30 nights**.
- Check-in is from **3 PM**, check-out by **11 AM**.
- A room that still has a guest checked in cannot be booked again.
- Cancelled and completed bookings cannot be brought back.

**Restaurant**

- Tables seat **different group sizes**; you pick from the free tables that fit your party.
- Every reservation has a **start and end time** based on the configured reservation length (default **2 hours**).
- A table is never double-booked; a **cancelled** reservation releases its table immediately.
- Booking start times are every 30 minutes within opening hours.
- There is **no visual floor plan**.

**Payments**

- Hotel booking deposits can be paid using the enabled Xendit payment channels. Staff can record cash, bank-transfer, or external-card collections against an outstanding balance.
- At checkout, staff can also collect the outstanding balance (including any overdue fee) with a Xendit dynamic QR Ph code shown in the checkout modal. The payment is recorded only after the backend re-checks the payment request with Xendit; Xendit's Payments API webhooks (`payment.capture`, `payment.failure`, `payment_request.expiry`) go to the same `/api/payments/webhook` URL and callback token. Expired QR codes are cancelled at Xendit before a new one is issued. With a test key (`xnd_development_…`) the modal offers "Simulate payment".
- Refunds are processed outside this app. A refund ticket reserves the amount against prior payments; staff must record the external return reference before it becomes a completed refund.
- Printable booking statements, payment records, and refund records are internal supplementary records, not BIR tax invoices. The property must issue its authorized invoice separately.
- Dining checks are non-itemized internal statements. Staff enter the subtotal; ordinary tax and service fees come from restaurant settings. This is not a menu, kitchen, or point-of-sale system.
- For a senior/PWD dining check or staff-assisted hotel booking, staff can mirror a verified benefit breakdown from an external authorized POS. Public hotel checkout also offers a provisional discount for one uploaded senior card, proportional to that guest's room share; reception must review the image. PWD card uploads do not change the public checkout price. The app does not verify identity or issue an authorized tax invoice.

**Everything else**

- Signed-in guests can create complaint or feedback tickets, optionally link a reservation, and track status and staff responses. Administrators review, prioritize, and answer tickets from **Guest tickets**. Ticket lists are bounded to the 100 most recent per guest and 200 recent tickets for admins.
- In-app notices are recorded for customers; verification, password-reset, and booking-update email use a durable outbox. Local development logs links; production requires SMTP.
- Customer booking requires a verified email. With local console email, registration shows a clearly labeled demo inbox preview with a working verification link; no external email is sent. Registration asks for privacy consent in a popup and records when it was accepted.
- Guests can submit access, correction, erasure-review, and objection requests from their profile. Admins review and respond in the privacy queue; erasure never runs automatically against booking or financial records.
- Room photos are **URLs, not uploads**.
- Reservation screens are server-filtered and paginated. Activity and transaction history are currently capped at 200 entries; notifications at 200; staff accounts at 500.
- Housekeeping follows dirty → cleaning → clean → inspected. A room cannot be sold or checked in until inspection releases it.
- Reports provide booking, collection, refund, and released-booking totals over a bounded date range with CSV export.
- This launch target is one property. There is no channel-manager integration, multi-property tenancy, itemized POS, kitchen workflow, restaurant floor plan, or waitlist.
- Prices display in **PHP (₱)**. To change currency, edit `frontend/src/utils/format.ts`.
- Dates and times use the **Asia/Manila** timezone.

---

## 9. Where the code lives

```text
hotel-system-group/
├── backend/src/modules/       ← backend, split by feature
├── frontend/src/features/     ← frontend, split by the same features
├── database/migrations/       ← SQL changes, applied in order
├── scripts/                   ← doctor + setup helpers
├── backend/tests/             ← API and PostgreSQL integration tests
├── docs/                      ← setup, ERD, API, workflows, team notes
└── package.json               ← all the commands
```

For hosted setup, secret handling, backups, and launch checks, see [Production deployment](docs/production-deployment.md).

The four features repeat the same pattern. Learn it once, and every feature makes sense:

| Folder | Job | Analogy |
| --- | --- | --- |
| `routes/` | decides which URL calls which function | the door |
| `repositories/` | talks to the database | the kitchen |
| `services/` | the business rules in between | the waiter |

`backend/src/shared/` and `frontend/src/components/` are used by everyone, so coordinate before editing them.

---

## 10. Who owns what

| Member | Feature folder | Handles |
| --- | --- | --- |
| 1 | `account-management` | Login, sessions, profiles, roles |
| 2 | `hotel-reservations` | Rooms, availability, hotel bookings, housekeeping status |
| 3 | `restaurant-reservations` | Dining availability, tables, capacity |
| 4 | `reservation-tracking` | Statuses, history, payments, refunds, notifications, dashboard, reports |

**Ask the group before changing:**

- `frontend/src/components/` and `frontend/src/services/` (shared UI and API calls)
- `backend/src/shared/` (helpers used by every module)
- `database/migrations/` (everyone's data lives there)
- the root `package.json`

---

## 11. Commands cheat sheet

| Command | What it does |
| --- | --- |
| `npm run dev` | Set up everything and run the app |
| `npm run doctor` | Check if your machine is ready |
| `npm run dev:frontend` | Run only the frontend |
| `npm run dev:backend` | Run only the backend |
| `npm run db:start` / `npm run db:stop` | Start / stop the project database |
| `npm run db:migrate` | Apply new database changes |
| `npm run db:seed` | Add missing demo data |
| `npm run db:check` | Test the database connection |
| `npm run typecheck` | Find TypeScript errors |
| `npm run lint` | Check code style |
| `npm test` | Quick backend health tests |
| `npm run test:system` | Test real booking flows, including two people booking at once |
| `npm run test:e2e` | Test the real UI in a browser |
| `npm run build` | Build both apps for deployment |
| `npm run format` | Auto-format the code |

**For the browser test on a new machine, run this once first:**

```powershell
npx playwright install chromium
```

---

## 12. When something goes wrong

| What you see | What it means | Fix |
| --- | --- | --- |
| `npm.ps1 cannot be loaded` | PowerShell blocked the npm script | use `npm.cmd run dev` instead |
| `initdb` or `pg_ctl` was not found | PostgreSQL is missing or not on PATH | install PostgreSQL, or add its `bin` folder to PATH and reopen the terminal |
| `EADDRINUSE` | something else is using port 5173, 3000, or 5433 | close the other app or terminal, then retry |
| Password authentication failed | `PGPASSWORD` in `backend/.env` was edited | put the original password back, or delete `.local/` and `backend/.env`, then run `npm run dev` again |
| `Cannot find module` after pulling | new packages were added | run `npm ci` again |
| Page loads but every request fails | the backend is not running | check the terminal for an error — both servers must run from the same `npm run dev` |
| Node version error | Node is older than 22.12 | install the current LTS from nodejs.org |

---

## 13. Database safety rules

- The project database is `hotel_restaurant_dev` at `127.0.0.1:5433`.
- Its files live in `.local/postgres/`. **Never edit or delete that folder by hand.**
- It is separate from any PostgreSQL Windows service you may have installed. Leave that service alone.
- Every member gets their own separate local database. Nothing in `.local/` or `.env` reaches GitHub.
- `Ctrl+C` stops the app but not the database. To stop the database too:

  ```powershell
  npm run db:stop
  ```

- **Never change a migration that already ran.** Add a new `.sql` file to `database/migrations/` instead.
- Demo seeding never overwrites existing accounts, rooms, or settings, so it is safe to run again.

---

## More setup details

### Linux Mint installation

Install Git, curl, and PostgreSQL:

```bash
sudo apt update
sudo apt install -y git curl postgresql postgresql-client
```

Install Node.js 22 using `nvm`:

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.41.0/install.sh | bash
source ~/.bashrc
nvm install 22
nvm use 22
node --version
npm --version
```

Node must be version `22.12` or newer, and npm must be version `10` or newer. If `nvm` is not found, restart Terminal and run `nvm install 22` and `nvm use 22`.

Mint installs PostgreSQL's `initdb` and `pg_ctl` in a versioned folder. Find it and add it to PATH for this Terminal, replacing `<version>` with the number shown (for example, `16`):

```bash
ls /usr/lib/postgresql
export PATH="/usr/lib/postgresql/<version>/bin:$PATH"
```

To keep this PATH setting in future Bash terminals, add it to `~/.bashrc`:

```bash
echo 'export PATH="/usr/lib/postgresql/<version>/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

The project runs its own local database on port `5433`; it does not use or modify Mint's system PostgreSQL service on port `5432`.

### Windows PowerShell note

If PowerShell blocks `npm.ps1`, use `npm.cmd` instead, for example `npm.cmd ci` and `npm.cmd run dev`.

### Branch workflow and updates

The team already has personal branches: `kath`, `jesus`, `redgie`, and `lance`. Work on your assigned branch and open a pull request into `main` when your work is ready. Do not commit feature work directly to `main`.

To update your branch with the latest shared `main`:

```bash
git fetch origin
git switch main
git pull origin main
git switch kath
git merge main
```

Replace `kath` with your assigned branch. If Git reports conflicts, resolve them before continuing; do not discard another member's changes to force a merge.

### PostgreSQL and local data

- PostgreSQL must include `initdb` and `pg_ctl`. On Windows, the project finds a standard installation under `C:\Program Files\PostgreSQL\<version>\`. On Linux and macOS, add the PostgreSQL `bin` folder to PATH.
- Each group member has a separate local database. `.local/` and `backend/.env` stay on that computer and are not committed.
- Do not edit `PGPASSWORD` after the local database is created; the saved database password must match it.
- `npm run db:stop` stops the project database. `npm run db:start` starts it again.
- Never edit a migration that has already run. Add a new SQL migration instead.

## 14. Deployment (later, not needed for the demo)

- `npm run build` puts the output in `frontend/dist/` and `backend/dist/`.
- Start the API with `npm start --workspace backend`.
- Serve the frontend with SPA fallback and proxy `/api` to Express on the same origin.
- Set `NODE_ENV=production`, real PostgreSQL credentials, and `CLIENT_ORIGIN`.
- Use HTTPS so session cookies stay secure.
- Demo accounts and the local database helper are for local demos only. A real deployment needs restricted database roles, backups, monitoring, and real business policies.

---

## 15. Developers

- Lance Crucis
- Katharine Batioco
- Redgie Blanco
- John Cruz
