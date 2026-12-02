import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_TEMPLATES } from "./templates";
import type { Friend, Loan, Payment, ReminderLog, Settings } from "./types";

const num = (v: unknown) => (v == null ? 0 : Number(v));

export function normLoan(l: Record<string, unknown>): Loan {
  return {
    ...(l as unknown as Loan),
    principal: num(l.principal),
    months: num(l.months),
    monthly_interest_rate: num(l.monthly_interest_rate),
    emi_amount: num(l.emi_amount),
    slice_due_day: num(l.slice_due_day) || 5,
    interest_method: l.interest_method === "daily" ? "daily" : "monthly",
    disbursed_on: (l.disbursed_on as string | null) ?? null,
  };
}

export function normPayment(p: Record<string, unknown>): Payment {
  return { ...(p as unknown as Payment), amount: num(p.amount) };
}

export function settingsWithDefaults(row: Partial<Settings> | null): Settings {
  return {
    id: 1,
    my_name: row?.my_name || process.env.MY_NAME || "Sanin",
    my_upi: row?.my_upi || process.env.MY_UPI_ID || "",
    my_phone: row?.my_phone || process.env.ADMIN_PHONE || null,
    my_email: row?.my_email || process.env.ADMIN_EMAIL || null,
    tpl_friendly: row?.tpl_friendly || DEFAULT_TEMPLATES.friendly,
    tpl_firm: row?.tpl_firm || DEFAULT_TEMPLATES.firm,
    tpl_summary: row?.tpl_summary || DEFAULT_TEMPLATES.summary,
    tpl_closed_friend: row?.tpl_closed_friend || DEFAULT_TEMPLATES.closed_friend,
    tpl_closed_me: row?.tpl_closed_me || DEFAULT_TEMPLATES.closed_me,
  };
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export async function loadAll(db: SupabaseClient) {
  const [friends, loans, payments, settings] = await Promise.all([
    db.from("friends").select("*").order("name"),
    db.from("loans").select("*").order("start_month"),
    db.from("payments").select("*").order("date", { ascending: false }),
    db.from("settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  return {
    friends: check(friends) as Friend[],
    loans: (check(loans) as Record<string, unknown>[]).map(normLoan),
    payments: (check(payments) as Record<string, unknown>[]).map(normPayment),
    settings: settingsWithDefaults(check(settings) as Settings | null),
  };
}

export async function loadSettings(db: SupabaseClient): Promise<Settings> {
  return settingsWithDefaults(check(await db.from("settings").select("*").eq("id", 1).maybeSingle()));
}

export async function loadReminderLog(db: SupabaseClient, limit = 50): Promise<ReminderLog[]> {
  return check(await db.from("reminder_log").select("*").order("created_at", { ascending: false }).limit(limit));
}
