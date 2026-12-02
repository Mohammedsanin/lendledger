import type { ReminderKind } from "./types";

export const DEFAULT_TEMPLATES: Record<ReminderKind, string> = {
  friendly: [
    "Hi {name}, your slice EMI of ₹{due}{overdue_note} is due by the {pay_by} (month {month_index} of {months}).",
    "Remaining after this: ₹{remaining_after}.",
    "Want to close it now? Pay ₹{foreclosure} in one go and you're done.",
    "Pay here: {pay_link}",
  ].join("\n"),
  firm: [
    "Hi {name}, ₹{due}{overdue_note} for the money from {start_month} is still pending (month {month_index} of {months}).",
    "Please pay by tomorrow, the {pay_by} — slice debits me on the {due_day} and charges ₹{late_fee} if it's late.",
    "Remaining after this: ₹{remaining_after}. Or close it fully for ₹{foreclosure}.",
    "Pay here: {pay_link}",
  ].join("\n"),
  summary: [
    "LendLedger · slice EMI due tomorrow ({due_date})",
    "You pay slice: ₹{slice_total}. Friends still owe: ₹{unpaid_total} ({unpaid_count} unpaid).",
    "{unpaid_list}",
  ].join("\n"),
  closed_friend:
    "Hi {name}, that was the last one — the money from {start_month} is fully paid. Loan closed 🎉 Thank you!",
  closed_me: "Loan closed 🎉 {name} has fully repaid the ₹{principal} from {start_month} (total paid ₹{total_paid}).",
};

export const PLACEHOLDERS: Record<ReminderKind, string[]> = {
  friendly: [
    "name", "due", "overdue", "overdue_note", "month_index", "months", "remaining_after", "foreclosure",
    "total_outstanding", "start_month", "pay_by", "due_day", "due_date", "late_fee", "upi_link", "pay_link", "my_name",
  ],
  firm: [], // same as friendly (filled below)
  summary: ["due_date", "slice_total", "unpaid_total", "unpaid_count", "unpaid_list", "my_name"],
  closed_friend: ["name", "start_month", "principal", "total_paid", "my_name"],
  closed_me: ["name", "start_month", "principal", "total_paid", "my_name"],
};
PLACEHOLDERS.firm = PLACEHOLDERS.friendly;

export type Vars = Record<string, string | number>;

/** Replace {key} tokens. Unknown tokens are left untouched so typos are visible. */
export function renderTemplate(tpl: string, vars: Vars): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** upi://pay?pa=MYUPI&pn=Sanin&am=2150.00&tn=LendLedger */
export function upiLink(opts: { upi: string; name: string; amount?: number; note?: string }): string {
  const q = new URLSearchParams({ pa: opts.upi, pn: opts.name });
  if (opts.amount && opts.amount > 0) q.set("am", opts.amount.toFixed(2));
  q.set("cu", "INR");
  q.set("tn", opts.note ?? "LendLedger");
  return `upi://pay?${q.toString().replace(/\+/g, "%20")}`;
}

export function phoneDigits(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 ? `91${d}` : d;
}

/** Click-to-send WhatsApp link (works with no API key). */
export function waMeLink(phone: string, text: string): string {
  return `https://wa.me/${phoneDigits(phone)}?text=${encodeURIComponent(text)}`;
}

export function friendPageUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/$/, "")}/f/${token}`;
}
