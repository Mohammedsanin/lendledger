"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAdminEmail, requireAdmin } from "@/lib/auth";
import { istNow } from "@/lib/dates";
import { normLoan, normPayment } from "@/lib/data";
import { normalizePhone } from "@/lib/phone";
import { deriveLoanTerms } from "@/lib/loanInput";
import { computeLoanState } from "@/lib/ledger";
import { formatReport, runReminders } from "@/lib/runReminders";
import type { Slot } from "@/lib/reminders";
import { createServiceClient, createSessionClient } from "@/lib/supabase/server";

/* ── helpers ─────────────────────────────────────────────────────────────── */

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const optStr = (f: FormData, k: string) => str(f, k) || null;
function num(f: FormData, k: string, { min = -Infinity, max = Infinity, int = false } = {}): number {
  const v = Number(str(f, k).replace(/,/g, ""));
  if (!Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) {
    throw new Error(`Invalid ${k.replace(/_/g, " ")}`);
  }
  return v;
}

function done(...paths: string[]) {
  revalidatePath("/", "layout");
  paths.forEach((p) => revalidatePath(p));
}

async function db() {
  await requireAdmin();
  return createServiceClient();
}

function must<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  if (res.data == null) throw new Error("Not found");
  return res.data as NonNullable<T>;
}

/** For writes that don't return rows. */
function ok(res: { error: { message: string } | null }) {
  if (res.error) throw new Error(res.error.message);
}

/* ── auth ────────────────────────────────────────────────────────────────── */

export async function signIn(_: string | null, form: FormData): Promise<string | null> {
  const email = str(form, "email");
  if (!isAdminEmail(email)) return "This app has a single admin account.";
  const { error } = await createSessionClient().auth.signInWithPassword({ email, password: str(form, "password") });
  if (error) return error.message;
  redirect("/");
}

export async function signOut() {
  await createSessionClient().auth.signOut();
  redirect("/login");
}

/* ── friends ─────────────────────────────────────────────────────────────── */

export async function saveFriend(form: FormData) {
  const sb = await db();
  const id = optStr(form, "id");
  const row = {
    name: str(form, "name"),
    phone: normalizePhone(str(form, "phone")),
    email: optStr(form, "email"),
    upi_note: optStr(form, "upi_note"),
  };
  if (!row.name) throw new Error("Name is required");
  if (id) {
    ok(await sb.from("friends").update(row).eq("id", id));
    done(`/friends/${id}`);
    return;
  }
  const created = must(await sb.from("friends").insert(row).select("id").single());
  done("/friends");
  redirect(`/friends/${created.id}`);
}

export async function deleteFriend(form: FormData) {
  const sb = await db();
  ok(await sb.from("friends").delete().eq("id", str(form, "id")));
  done("/friends");
  redirect("/friends");
}

export async function rotateShareToken(form: FormData) {
  const sb = await db();
  const id = str(form, "id");
  const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
  ok(await sb.from("friends").update({ share_token: token }).eq("id", id));
  done(`/friends/${id}`);
}

/* ── loans ───────────────────────────────────────────────────────────────── */

export async function saveLoan(form: FormData) {
  const sb = await db();
  const id = optStr(form, "id");
  const method = str(form, "interest_method") === "daily" ? "daily" : "monthly";
  const principal = num(form, "principal", { min: 1 });
  const months = num(form, "months", { min: 1, max: 120, int: true });
  const startMonth = str(form, "start_month"); // YYYY-MM from <input type="month">
  if (!/^\d{4}-\d{2}$/.test(startMonth)) throw new Error("Pick the month of the first EMI");
  const disbursedOn = method === "daily" ? str(form, "disbursed_on") : null;
  if (method === "daily" && !/^\d{4}-\d{2}-\d{2}$/.test(disbursedOn ?? "")) throw new Error("Enter the withdraw date");
  const dueDay = num(form, "slice_due_day", { min: 1, max: 28, int: true });
  const optNum = (k: string) => (str(form, k) ? num(form, k, { min: 0 }) : null);
  const manualMonthly = method === "monthly" && form.get("emi_is_manual") === "on";

  const derived = deriveLoanTerms({
    method,
    principal,
    months,
    startMonth,
    dueDay,
    disbursedOn,
    rate: method === "daily" ? optNum("annual_rate") : optNum("monthly_interest_rate"),
    emi: method === "daily" || manualMonthly ? optNum("emi_amount") : null,
    totalInterest: method === "daily" ? optNum("total_interest") : null,
  });

  const row = {
    friend_id: str(form, "friend_id"),
    principal,
    months,
    ...derived,
    interest_method: method,
    disbursed_on: disbursedOn,
    start_month: `${startMonth}-01`,
    slice_due_day: dueDay,
    note: optStr(form, "note"),
  };

  if (id) {
    ok(await sb.from("loans").update(row).eq("id", id));
    done(`/loans/${id}`, `/friends/${row.friend_id}`);
    return;
  }
  const created = must(await sb.from("loans").insert(row).select("id").single());
  done(`/friends/${row.friend_id}`);
  redirect(`/loans/${created.id}`);
}

export async function deleteLoan(form: FormData) {
  const sb = await db();
  const loan = must(await sb.from("loans").delete().eq("id", str(form, "id")).select("friend_id").single());
  done();
  redirect(`/friends/${loan.friend_id}`);
}

export async function setLoanStatus(form: FormData) {
  const sb = await db();
  const id = str(form, "id");
  const status = str(form, "status") === "closed" ? "closed" : "active";
  ok(
    await sb
      .from("loans")
      .update(status === "closed"
        ? { status, closed_at: new Date().toISOString(), closure_notified: form.get("silent") === "on" }
        : { status, closed_at: null, closure_notified: false })
      .eq("id", id),
  );
  done(`/loans/${id}`);
}

/** Records a payment for the full foreclosure amount and closes the loan. Cron sends "Loan closed 🎉" next morning. */
export async function forecloseLoan(form: FormData) {
  const sb = await db();
  const id = str(form, "id");
  const loan = normLoan(must(await sb.from("loans").select("*").eq("id", id).single()));
  const pays = must(await sb.from("payments").select("*").eq("loan_id", id)).map(normPayment);
  const st = computeLoanState(loan, pays, istNow());
  if (st.foreclosureAmount > 0) {
    ok(
      await sb.from("payments").insert({
        loan_id: id,
        amount: st.foreclosureAmount,
        date: str(form, "date") || undefined,
        mode: str(form, "mode") === "cash" ? "cash" : "UPI",
        note: "Foreclosure — closed in full",
      }),
    );
  }
  ok(await sb.from("loans").update({ status: "closed", closed_at: new Date().toISOString(), closure_notified: false }).eq("id", id));
  done(`/loans/${id}`);
}

/* ── payments ────────────────────────────────────────────────────────────── */

export async function recordPayment(form: FormData) {
  const sb = await db();
  const loanId = str(form, "loan_id");
  const date = str(form, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Pick a date");
  ok(
    await sb.from("payments").insert({
      loan_id: loanId,
      amount: num(form, "amount", { min: 0.01 }),
      date,
      mode: str(form, "mode") === "cash" ? "cash" : "UPI",
      note: optStr(form, "note"),
    }),
  );
  done(`/loans/${loanId}`);
}

export async function deletePayment(form: FormData) {
  const sb = await db();
  const p = must(await sb.from("payments").delete().eq("id", str(form, "id")).select("loan_id").single());
  done(`/loans/${p.loan_id}`);
}

/* ── settings & reminders ────────────────────────────────────────────────── */

export async function saveSettings(form: FormData) {
  const sb = await db();
  const row = {
    id: 1,
    my_name: str(form, "my_name") || "Sanin",
    my_upi: str(form, "my_upi"),
    my_phone: optStr(form, "my_phone") ? normalizePhone(str(form, "my_phone")) : null,
    my_email: optStr(form, "my_email"),
    tpl_friendly: str(form, "tpl_friendly"),
    tpl_firm: str(form, "tpl_firm"),
    tpl_summary: str(form, "tpl_summary"),
    tpl_closed_friend: str(form, "tpl_closed_friend"),
    tpl_closed_me: str(form, "tpl_closed_me"),
    updated_at: new Date().toISOString(),
  };
  ok(await sb.from("settings").upsert(row));
  done("/settings");
}

export async function previewReminders(_: string | null, form: FormData): Promise<string> {
  const sb = await db();
  try {
    const report = await runReminders(sb, {
      dryRun: true,
      date: str(form, "date") || undefined,
      slot: (str(form, "slot") as Slot) || undefined,
      force: true,
    });
    return formatReport(report);
  } catch (e) {
    return `Error: ${(e as Error).message}`;
  }
}

export async function sendRemindersNow(_: string | null, form: FormData): Promise<string> {
  const sb = await db();
  try {
    const report = await runReminders(sb, {
      dryRun: false,
      slot: (str(form, "slot") as Slot) || undefined,
      date: str(form, "date") || undefined,
    });
    done();
    return formatReport(report);
  } catch (e) {
    return `Error: ${(e as Error).message}`;
  }
}
