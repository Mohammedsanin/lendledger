# LendLedger

A personal app for tracking money you lend friends from your **slice borrow** credit line. It reminds them automatically before slice's EMI date (the 5th).

- **Dashboard** shows what you pay slice on the 5th, what friends owe you this month, and the gap (in red) you'd have to top up yourself. Each friend gets a Paid / Due / Overdue chip.
- **Friends, loans and payments.** Partial payments are allowed. A shortfall carries forward into next month's due.
- **EMI maths.** Loans use reducing-balance EMI (or a manual EMI you type in). You can see months paid and remaining, outstanding, and the **foreclosure** amount (remaining principal plus this month's interest).
- **Reminder engine** runs in Asia/Kolkata time:
  | When (for a 5th due date) | Who | What |
  |---|---|---|
  | 1st, 9:00 | each friend with a due | friendly reminder, with both options: pay this month, or close it fully |
  | 3rd, 9:00 | friends still unpaid | firm reminder |
  | 4th, 19:00 | you | summary of who hasn't paid, so you can top up |
  | day after the last EMI, 9:00 | friend + you | "Loan closed 🎉" (also sent the morning after you mark a loan foreclosed) |

  The days move with each loan's `slice_due_day`: due−4, due−2 and due−1.
- **Channels** are tried in this order: WhatsApp Cloud API (approved template), then email via Resend, then a **wa.me click-to-send link**. If neither API is configured, the link shows up on the dashboard for you to tap.
- **Friend view.** Each friend gets a private `/f/<token>` link showing their schedule, their payments, and UPI pay buttons for this month's due and for closing the loan.
- **CSV export** covers payments (all, or one friend), loans and the full schedule. Each friend also has a full payment history.

Stack: Next.js 14 (App Router), TypeScript, Tailwind, shadcn/ui-style components, Supabase (Postgres + Auth), and Vercel Cron.

---

## 1. Local setup

```bash
npm install
cp .env.example .env.local      # then fill it in (see below)
npm test                        # EMI / outstanding / foreclosure / reminder tests
npm run cron:demo               # see the 1st / 3rd / 4th messages on sample data — no DB needed
npm run dev                     # http://localhost:3000
```

### Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Apply the schema. Pick one:
   - **CLI:** `npx supabase link --project-ref <ref>`, then `npx supabase db push`. To load the sample data, run `npx supabase db reset --linked`. This wipes the database and runs `supabase/seed.sql`.
   - **Dashboard:** open the SQL editor and paste [supabase/migrations/20261202000000_init.sql](supabase/migrations/20261202000000_init.sql). Then paste [supabase/seed.sql](supabase/seed.sql) if you want 3 sample friends: Rahul (Due), Priya (Overdue), Arjun (Paid).
3. Create the admin user:
   - Go to **Authentication → Users → Add user** and enter your email and a password.
   - Under **Authentication → Providers → Email**, turn **off** "Allow new users to sign up".
4. Copy the keys from **Project Settings → API** into `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (this one is server-only)
5. Set `ADMIN_EMAIL` to the same email as the admin user. It is the only account the app lets in.

**Security model.** RLS is enabled on every table and there are **no policies**, so the anon key can read nothing. All data access happens on the server with the service-role key, and only after the admin check runs (or a share-token lookup, for friend pages). The friend page exposes only that friend's loans and payments. It never shows your notes, and it never shows anyone else's data. On a friend's page, use **New link** to revoke an old link.

### Environment variables

| Var | Required | Notes |
|---|---|---|
| `APP_URL` | yes | Public URL, used for friend links inside messages |
| `ADMIN_EMAIL` | yes | The single allowed login |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | yes | |
| `CRON_SECRET` | yes (prod) | Vercel sends it as `Authorization: Bearer …` |
| `REMINDERS_DRY_RUN` | no | `true` makes cron print messages instead of sending them. **Start with this on.** |
| `MY_UPI_ID`, `MY_NAME` | no | Defaults for the Settings page |
| `ADMIN_PHONE` | no | Your WhatsApp number for summaries (email is used otherwise) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | no | Meta WhatsApp Cloud API |
| `WHATSAPP_TEMPLATE_REMINDER` / `_FIRM` / `_SUMMARY` / `_CLOSED`, `WHATSAPP_TEMPLATE_LANG` | no | Approved template names. Leave one blank to skip WhatsApp for that message type. |
| `RESEND_API_KEY`, `RESEND_FROM` | no | Email fallback. The `from` domain must be verified in Resend. |

## 2. Reminders and the dry run

The engine is a pure function, [`planReminders`](src/lib/reminders.ts): data plus a date goes in, and messages come out. [`runReminders`](src/lib/runReminders.ts) loads data from Supabase, skips anything already logged for the period (the `reminder_log.dedupe_key` is unique), and then either prints or delivers.

```bash
npm run cron:demo                                    # sample data, no DB
npm run cron:dry -- --date 2026-12-01                # your real data, printed only
npm run cron:dry -- --date 2026-12-04 --slot evening # the 4th-evening summary
npm run cron:send                                    # actually send today's (deduped)
npm run cron:send -- --force                         # resend even if already sent
```

You can also do this in the browser. Go to **Settings → Test the reminder engine**, pick any date, and click **Preview (dry run)**.

The HTTP endpoint is `GET /api/cron/reminders`. It needs `Authorization: Bearer $CRON_SECRET` or a signed-in admin. Optional query parameters:

| Param | Effect |
|---|---|
| `dry=1` | Print instead of sending |
| `date=YYYY-MM-DD` | Pretend today is this date |
| `slot=morning\|evening` | Run a specific slot |
| `force=1` | Resend even if already sent |
| `format=text` | Return plain text instead of JSON |

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3000/api/cron/reminders?dry=1&date=2026-12-01&format=text"
```

### Scheduling

**Vercel Cron** is already configured in [vercel.json](vercel.json). It runs at 03:30 UTC (09:00 IST) and 13:30 UTC (19:00 IST). The route chooses morning or evening from the IST hour. Both jobs run once a day, so the Hobby plan is enough.

**Supabase Cron** is an alternative if you'd rather not use Vercel Cron. Enable the `pg_cron` and `pg_net` extensions, then run:

```sql
select cron.schedule('lendledger-morning', '30 3 * * *', $$
  select net.http_get(
    url := 'https://YOUR-APP.vercel.app/api/cron/reminders',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'));
$$);
select cron.schedule('lendledger-evening', '30 13 * * *', $$
  select net.http_get(
    url := 'https://YOUR-APP.vercel.app/api/cron/reminders',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'));
$$);
```

### Message templates

You can edit the templates under **Settings**. The default friendly reminder is:

```
Hi {name}, your slice EMI of ₹{due}{overdue_note} is due by the {pay_by} (month {month_index} of {months}).
Remaining after this: ₹{remaining_after}.
Want to close it now? Pay ₹{foreclosure} in one go and you're done.
Pay here: {pay_link}
```

It renders like this:

> Hi Rahul, your slice EMI of ₹2,142.31 is due by the 4th (month 3 of 6).
> Remaining after this: ₹6,426.93.
> Want to close it now? Pay ₹8,320.48 in one go and you're done.
> Pay here: https://your-app.vercel.app/f/3f9c…

`{pay_link}` opens the friend's page, which has one-tap UPI buttons for both amounts. Raw `upi://` links usually aren't clickable inside WhatsApp or email. If you still want the raw link in a message, use `{upi_link}`, which looks like `upi://pay?pa=MYUPI&pn=Sanin&am=…&tn=LendLedger`.

### WhatsApp Cloud API templates

Messages you start (outside the 24-hour reply window) must use a template that Meta has approved. Create these in WhatsApp Manager (category **Utility**). The engine sends body parameters in this order:

| Env var | Suggested body |
|---|---|
| `WHATSAPP_TEMPLATE_REMINDER` | `Hi {{1}}, your slice EMI of ₹{{2}} is due by the 4th (month {{3}}). Remaining after this: ₹{{4}}. Want to close it now? Pay ₹{{5}} in one go and you're done. Pay here: {{6}}` |
| `WHATSAPP_TEMPLATE_FIRM` | `Hi {{1}}, ₹{{2}} is still pending (month {{3}}). Please pay by tomorrow, the 4th. Remaining after this: ₹{{4}}. Or close it fully for ₹{{5}}. Pay here: {{6}}` |
| `WHATSAPP_TEMPLATE_SUMMARY` | `LendLedger: {{1}} friend(s) unpaid, ₹{{2}} total. {{3}}` |
| `WHATSAPP_TEMPLATE_CLOSED` | `Hi {{1}}, the loan from {{2}} is fully paid. Loan closed 🎉 Thank you!` |

Your editable templates are still used for email and wa.me messages.

## 3. How the maths works

All the maths lives in [src/lib/emi.ts](src/lib/emi.ts) and [src/lib/ledger.ts](src/lib/ledger.ts). The tests are in [tests/](tests/).

- **EMI** = P·r·(1+r)ⁿ / ((1+r)ⁿ − 1), where r is the monthly rate. At 0% it is simply P/n. Amounts are rounded to the paisa, and the last installment absorbs any rounding difference.
- **Payments** are applied to the oldest installment first, covering interest before principal.
- **amount_due_this_month** = everything scheduled up to and including this month − total paid. This means a shortfall carries forward automatically.
- **total_outstanding** = sum of all installments − total paid.
- **foreclosure_amount** = remaining principal + unpaid interest up to the current month (or up to the next unpaid month, if the friend paid ahead).
- **Status:**
  - **Paid**: nothing due this month.
  - **Overdue**: something unpaid from a previous month, or it's past the pay-by day (the 4th).
  - **Due**: anything else that's owed.
- **Gap** (on the dashboard) = the unpaid part of this month's EMIs. This is what you'd pay slice from your own pocket on the 5th.

## 4. Deploy to Vercel

1. Push the code to GitHub and import the repo in Vercel.
2. Add every variable from `.env.example` in **Project → Settings → Environment Variables**. Set `APP_URL` to your Vercel domain.
3. Deploy. Crons are picked up from `vercel.json` automatically.
4. Leave `REMINDERS_DRY_RUN=true` for the first cycle. Watch the function logs and **History → Reminder log**, then switch it to `false`.

## Project layout

```
src/lib/emi.ts           EMI + amortisation schedule
src/lib/ledger.ts        derived per-loan state (due, overdue, outstanding, foreclosure, status)
src/lib/reminders.ts     pure reminder planner (who gets what, when)
src/lib/runReminders.ts  loads data, dedupes, prints (dry run) or sends, logs
src/lib/channels.ts      WhatsApp → Resend → wa.me
src/app/(admin)/…        dashboard, friends, loans, history, settings
src/app/f/[token]        friend's private page
src/app/api/cron/…       cron endpoint
src/app/api/export       CSV
supabase/migrations      schema
supabase/seed.sql        3 sample friends
scripts/run-reminders.ts CLI (demo / dry / send)
```
