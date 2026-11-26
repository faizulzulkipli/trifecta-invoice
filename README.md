# Trifecta Academy – Invoice System

Invoice and monthly fee-collection system for a tuition centre, modelled on Bukku.my.
Node.js + Express backend · plain HTML/JS frontend (no build step) · Supabase (PostgreSQL) database · deploys to Render.

## What it does

| Area | Features |
|---|---|
| **Monthly Billing** | One click creates the month's invoices for every active student (for subjects billed by the hour, type the hours attended; rate × hours). Siblings are combined into **one invoice per parent**. Safe to re-run: parents already billed are skipped. |
| **Invoices** | Manual invoices (registration, modules, exams…), line items, discount, edit, void, print / save as PDF (A5 or A4), WhatsApp reminder link |
| **Payments & Receipts** | Record cash / DuitNow / bank transfer / cheque / card / e-wallet. One payment can settle several invoices (oldest first or manual split). Leftover money is kept as an advance. Void a payment and invoices re-open automatically. Printable receipt. |
| **Parents & Students** | Parent = the billed person; each parent has students; each student has enrolments (subject, monthly fee, class day, start/end date) |
| **Subjects & Fees** | Product catalogue: monthly subjects, **subjects billed by the hour**, and one-off fees. 15 common Malaysian subjects pre-loaded (edit prices to yours). |
| **Reports** | Monthly fee status (who has paid), Sales & collections (daily / monthly), Payments received by method, Outstanding with ageing, Revenue by subject, Enrolment summary, Parent statement. All export to CSV and print. |
| **Dashboard** | Billed / collected / outstanding / overdue, 12-month chart, recent payments, overdue list |
| **Admin** | Company details and bank info on documents, invoice/receipt prefixes, A4/A5 paper, due-date rules, staff accounts (admin or staff role) |

## Deploy (about 10 minutes)

### 1. Supabase – create the database
Create a project at supabase.com and remember the **database password** you choose. That's all: the setup page creates the tables for you.

### 2. GitHub
Push this folder to a new (private) GitHub repository.

### 3. Render – web app
**New → Blueprint** → pick the repo (it reads `render.yaml`) → Deploy. No settings to fill in.

### 4. First-run setup page
Open your Render URL. You will see the **setup page**:

1. **Setup code** – in Render open your service → **Logs** and copy the code under **FIRST-TIME SETUP REQUIRED**.
   (This stops a stranger who finds your URL first from taking over the system. You can also set your own with a `SETUP_CODE` environment variable.)
2. **Supabase database** – in Supabase click **Connect** → **Session pooler**, copy the string, replace `[YOUR-PASSWORD]` with your password, paste it and press **Test connection**.
   Use the *Session pooler* string, not "Direct connection": Render cannot reach the direct address (IPv6 only).
3. **Admin account** – your name, email and password.

Press **Set up system**. It creates the tables and the default subjects, then you sign in.

### 5. Make the connection permanent (Render free plan)
Render's free plan forgets files whenever the app restarts or wakes from sleep, so the saved connection string would be lost.
The last screen of the setup page reminds you: Render → your service → **Environment** → add `DATABASE_URL` = the same connection string.
Your admin account and all data live in Supabase and are never lost. If you skip this step and the app forgets the connection, the setup page simply returns; paste the string again and it reconnects to your existing data without creating a second admin.

### 6. First-day setup
1. **Company Settings** – centre name, address, phone, bank details, A5/A4, invoice footer.
2. **Subjects & Fees** – set your real prices.
3. **Users** – add staff accounts.
4. Add **Parents → Students → enrolments**.

> Prefer to do it by hand? Paste `supabase/schema.sql` into Supabase's SQL Editor and set `DATABASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in Render; the setup page is then skipped.
> `supabase/sample-data.sql` is optional demo data for a throwaway project (or tick the box on the setup page).

## Monthly routine
1. **Monthly Billing** → choose the month → **Generate invoices**.
2. Send invoices (Print / Save PDF, or the **WhatsApp** button on an invoice).
3. When money arrives: **Payments → Record payment**, pick the parent, enter the amount (it is split oldest-first; adjust if needed).
4. **Reports → Monthly fee status** shows paid / partial / unpaid / not billed. **Outstanding** gives ageing for chasing.

## Notes and limits
- Parents and students can be set **inactive** but not deleted (this protects invoice history).
- Invoices with payments can't be voided: void the payment first. An invoice total can't be edited below what was already paid.
- Render's free plan sleeps after ~15 min idle (first load then takes up to a minute); Supabase's free plan pauses after a week of no use. Paid plans remove both.
- Dates use Malaysia time (UTC+8) regardless of server location.
- Keep `DATABASE_URL` secret (it contains your database password). Tables have Row Level Security on with no public policies, so Supabase's public API cannot read them; only this server can.

## Run locally
```
npm install
npm start                # http://localhost:3000 – the setup page opens; the setup code is printed in this terminal
```
The setup page saves your connection to `data/config.json` (kept out of git). `npm run db:setup` installs the tables from the command line if you prefer that.

## Security notes

- **Sessions are checked on every request.** Deactivating a user, changing their role or resetting their password cuts their access immediately (existing logins are signed out). Changing your own password signs out your other devices.
- **Activity Log** (admin menu) records every sign-in, failed sign-in and every change (create / edit / delete / void) with the user, time and IP. Passwords are never stored in it.
- **Already deployed?** Redeploy the new code. The activity table is created automatically on start. In the Supabase SQL Editor, also run the `do $$ ... $$;` block near the end of the "Row Level Security" section of `supabase/schema.sql` (it removes the public Supabase keys' access to your tables). Re-running the whole file is safe.
- Keep your Supabase **database password**, the **Render environment** and the **setup code** private; anyone with the database password can read and change all data directly. Never put the Supabase `anon` / `service_role` keys in this app or share them.
- Use long, unique passwords for admin accounts, give each person their own login, and give the **admin** role only to people who need Company Settings and Users.
- Invoices cannot have negative prices, a discount larger than the subtotal, more than 100 lines, or absurd amounts.

## Keeping it fast

- **Put Render and Supabase in the same region.** This blueprint uses Render **Singapore**; create your Supabase project in **Singapore (ap-southeast-1)** too. Every page makes database calls, so a database on another continent makes everything feel slow.
- **Render free plan sleeps after 15 minutes without visitors**, and the next visit waits roughly 30-60 seconds for it to wake up. Two fixes: upgrade the Render service to the paid **Starter** plan, or use a free uptime monitor (for example UptimeRobot) to open `https://YOUR-APP.onrender.com/healthz` every 5 minutes so it never sleeps. One always-on free service fits inside Render's free monthly hours.
- Use the Supabase **Session pooler** connection string (see the setup steps above).
- The app already caches its pages and scripts in the browser, compresses everything it sends, keeps database connections open, and creates a whole month of invoices in a few database calls instead of hundreds.

## Subjects billed by the hour

- In **Subjects & Fees**, set *Billing* to **By the hour**; the price is then the rate per hour.
- When you add the subject to a student you can change the rate for that student and save their **usual hours per month** (optional).
- On **Monthly Billing**, each hourly subject has an hours box (pre-filled with the usual hours). Type the real hours for the month; totals update as you type. Hourly subjects left at 0 hours are not invoiced, and a parent with nothing left to bill is skipped. Run billing again later for parents whose hours came in late.
- The invoice line reads e.g. *Mathematics - Ali (Dec 2026) - 6.5 hrs @ 40.00/hr*, quantity 6.5 × RM40.00.
- Existing databases are upgraded automatically when the new version starts (two columns are added); nothing needs to be run by hand.
