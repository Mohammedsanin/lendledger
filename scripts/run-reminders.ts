/**
 * Run the reminder engine from the terminal.
 *
 *   npm run cron:demo                         # built-in sample data, no DB, prints 1st/3rd/4th of this month
 *   npm run cron:dry -- --date 2026-12-01     # real data from Supabase, prints instead of sending
 *   npm run cron:dry -- --date 2026-12-04 --slot evening
 *   npm run cron:send                         # real send (respects dedupe; add --force to resend)
 */
import { addMonths, istNow, monthKey, type YM } from "../src/lib/dates";
import { settingsWithDefaults } from "../src/lib/data";
import { planReminders, type Slot } from "../src/lib/reminders";
import { formatReport, runReminders } from "../src/lib/runReminders";
import { createServiceClient } from "../src/lib/supabase/service";
import type { Friend, Loan, Payment } from "../src/lib/types";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  if (flag("demo")) return demo();

  const dryRun = flag("dry") || process.env.REMINDERS_DRY_RUN === "true";
  const report = await runReminders(createServiceClient(), {
    dryRun,
    date: opt("date"),
    slot: opt("slot") as Slot | undefined,
    force: flag("force"),
  });
  console.log(formatReport(report));
}

/** Same shape as supabase/seed.sql, relative to the current month. */
function demo() {
  const now = istNow();
  const m = (k: number) => `${monthKey(addMonths(now as YM, k))}-01`;
  const friends: Friend[] = [
    { id: "f1", name: "Rahul Menon", phone: "+919876543210", email: "rahul@example.com", upi_note: null, share_token: "demo-rahul" },
    { id: "f2", name: "Priya Nair", phone: "+919812345678", email: null, upi_note: "GPay", share_token: "demo-priya" },
    { id: "f3", name: "Arjun Das", phone: "+919900112233", email: "arjun@example.com", upi_note: null, share_token: "demo-arjun" },
  ];
  const base = { emi_is_manual: false, interest_method: "monthly" as const, disbursed_on: null, slice_due_day: 5, status: "active" as const, closed_at: null, closure_notified: false, note: null };
  const loans: Loan[] = [
    { ...base, id: "l1", friend_id: "f1", principal: 12000, months: 6, monthly_interest_rate: 2, emi_amount: 2142.31, start_month: m(-2) },
    { ...base, id: "l2", friend_id: "f2", principal: 20000, months: 10, monthly_interest_rate: 0, emi_amount: 2000, start_month: m(-4) },
    { ...base, id: "l3", friend_id: "f3", principal: 6000, months: 3, monthly_interest_rate: 1.5, emi_amount: 2060.3, start_month: m(0) },
  ];
  const p = (loan_id: string, amount: number, k: number): Payment => ({
    id: `${loan_id}-${k}-${amount}`, loan_id, amount, date: `${m(k).slice(0, 8)}03`, mode: "UPI", note: null,
  });
  const payments: Payment[] = [
    p("l1", 2142.31, -2), p("l1", 2142.31, -1),
    p("l2", 2000, -4), p("l2", 2000, -3), p("l2", 2000, -2), p("l2", 1000, -1),
    p("l3", 2060.3, 0),
  ];
  const settings = settingsWithDefaults({ my_upi: process.env.MY_UPI_ID || "sanin@okaxis" });
  const baseUrl = process.env.APP_URL || "http://localhost:3000";

  const runs: [number, Slot][] = [[1, "morning"], [3, "morning"], [4, "evening"]];
  for (const [d, slot] of runs) {
    const today = { y: now.y, m: now.m, d };
    const msgs = planReminders({
      today, slot, friends, loans, payments, settings, baseUrl,
      admin: { name: "Sanin", email: "me@example.com", phone: null },
    });
    console.log(formatReport({
      date: `${monthKey(today)}-${String(d).padStart(2, "0")}`,
      slot,
      dryRun: true,
      items: msgs.map((x) => ({ kind: x.kind, to: `${x.recipient.name} (${x.recipient.phone ?? x.recipient.email})`, status: "dry_run", channel: "", text: x.text })),
    }));
    console.log("\n" + "═".repeat(60) + "\n");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
