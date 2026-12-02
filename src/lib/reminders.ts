import { addDays, compareYMD, dueDateIn, formatDayMonth, formatMonth, monthKey, ordinal, type YMD } from "./dates";
import { computeLoanState, type LoanState } from "./ledger";
import { EPS, formatINR, sum } from "./money";
import { friendPageUrl, renderTemplate, upiLink, waMeLink, type Vars } from "./templates";
import type { Friend, Loan, Payment, ReminderKind, Settings } from "./types";

export type Slot = "morning" | "evening";

export interface PlanInput {
  today: YMD;
  slot: Slot;
  friends: Friend[];
  loans: Loan[];
  payments: Payment[];
  settings: Settings;
  baseUrl: string;
  admin: { name: string; email: string | null; phone: string | null };
}

export interface PlannedMessage {
  kind: ReminderKind;
  dedupeKey: string;
  period: string; // YYYY-MM (or YYYY-MM-DD for closures)
  loanId: string | null;
  friendId: string | null;
  recipient: { name: string; phone: string | null; email: string | null };
  subject: string;
  text: string;
  /** Ordered body params for the approved WhatsApp template. */
  waParams: string[];
  /** wa.me click-to-send link (manual fallback). */
  waLink: string | null;
  /** When set, the loan should be marked closed + notified after sending. */
  closeLoanId?: string;
}

/** Reminder days relative to slice's due day (default 5 → 1st, 3rd, 4th). */
export function reminderDays(dueDay: number) {
  return {
    friendly: Math.max(1, dueDay - 4),
    firm: Math.max(1, dueDay - 2),
    summary: Math.max(1, dueDay - 1),
  };
}

export function loanMessageVars(
  friend: Friend,
  loan: Loan,
  st: LoanState,
  settings: Settings,
  baseUrl: string,
  today: YMD,
): Vars {
  const dueDay = Number(loan.slice_due_day) || 5;
  return {
    name: friend.name.split(" ")[0],
    due: formatINR(st.amountDueThisMonth),
    overdue: formatINR(st.overdue),
    overdue_note: st.overdue > EPS ? ` (incl. ₹${formatINR(st.overdue)} overdue)` : "",
    month_index: Math.max(1, st.currentIndex),
    months: st.months,
    remaining_after: formatINR(st.remainingAfterThisMonth),
    foreclosure: formatINR(st.foreclosureAmount),
    total_outstanding: formatINR(st.totalOutstanding),
    start_month: formatMonth(loan.start_month),
    pay_by: ordinal(st.payByDay),
    due_day: ordinal(dueDay),
    due_date: formatDayMonth(dueDateIn(today, dueDay)),
    // slice KFS penal charge: ₹500 or 30% of the EMI, whichever is lower
    late_fee: formatINR(Math.min(500, Math.round(st.emi * 0.3))),
    upi_link: upiLink({ upi: settings.my_upi, name: settings.my_name, amount: st.amountDueThisMonth }),
    pay_link: friendPageUrl(baseUrl, friend.share_token),
    my_name: settings.my_name,
    principal: formatINR(Number(loan.principal)),
    total_paid: formatINR(st.totalPaid),
  };
}

export function planReminders(input: PlanInput): PlannedMessage[] {
  const { today, slot, settings, baseUrl, admin } = input;
  const period = monthKey(today);
  const friendsById = new Map(input.friends.map((f) => [f.id, f]));
  const out: PlannedMessage[] = [];

  const rows = input.loans
    .map((loan) => {
      const friend = friendsById.get(loan.friend_id);
      if (!friend) return null;
      const st = computeLoanState(loan, input.payments.filter((p) => p.loan_id === loan.id), today);
      return { loan, friend, st, vars: loanMessageVars(friend, loan, st, settings, baseUrl, today) };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  const friendMsg = (
    kind: ReminderKind,
    r: (typeof rows)[number],
    tpl: string,
    subject: string,
    waParams: string[],
    p = period,
  ): PlannedMessage => {
    const text = renderTemplate(tpl, r.vars);
    return {
      kind,
      dedupeKey: `${kind}:${r.loan.id}:${p}`,
      period: p,
      loanId: r.loan.id,
      friendId: r.friend.id,
      recipient: { name: r.friend.name, phone: r.friend.phone, email: r.friend.email },
      subject,
      text,
      waParams,
      waLink: r.friend.phone ? waMeLink(r.friend.phone, text) : null,
    };
  };

  const meMsg = (kind: ReminderKind, key: string, p: string, subject: string, text: string, waParams: string[]) => ({
    kind,
    dedupeKey: `${kind}:${key}:${p}`,
    period: p,
    loanId: null,
    friendId: null,
    recipient: { name: admin.name, phone: admin.phone, email: admin.email },
    subject,
    text,
    waParams,
    waLink: admin.phone ? waMeLink(admin.phone, text) : null,
  });

  if (slot === "morning") {
    for (const r of rows) {
      if (r.loan.status !== "active" || r.st.settled || r.st.currentIndex === 0) continue;
      if (r.st.amountDueThisMonth <= EPS) continue;
      const days = reminderDays(Number(r.loan.slice_due_day) || 5);
      const v = r.vars;
      const params = [
        String(v.name), String(v.due), `${v.month_index} of ${v.months}`,
        String(v.remaining_after), String(v.foreclosure), String(v.pay_link),
      ];
      if (today.d === days.friendly) {
        out.push(friendMsg("friendly", r, settings.tpl_friendly, `Reminder: ₹${v.due} due by the ${v.pay_by}`, params));
      } else if (today.d === days.firm) {
        out.push(friendMsg("firm", r, settings.tpl_firm, `Still pending: ₹${v.due} — please pay by the ${v.pay_by}`, params));
      }
    }

    // Closures: fully paid & the day after the last EMI, or closed early (foreclosed) and not yet announced.
    for (const r of rows) {
      const dayAfterLast = addDays(r.st.lastDueDate, 1);
      const naturalEnd = r.loan.status === "active" && r.st.settled && compareYMD(today, dayAfterLast) >= 0;
      const earlyClose = r.loan.status === "closed" && !r.loan.closure_notified;
      if (!naturalEnd && !earlyClose) continue;
      const p = "closure";
      const fm = friendMsg("closed_friend", r, settings.tpl_closed_friend, "Loan closed 🎉", [String(r.vars.name), String(r.vars.start_month)], p);
      fm.closeLoanId = r.loan.id;
      out.push(fm);
      const meText = renderTemplate(settings.tpl_closed_me, r.vars);
      out.push({
        ...meMsg("closed_me", r.loan.id, p, `Loan closed 🎉 ${r.friend.name}`, meText, [r.friend.name, String(r.vars.start_month)]),
        loanId: r.loan.id,
        friendId: r.friend.id,
        closeLoanId: r.loan.id,
      });
    }
  }

  if (slot === "evening") {
    const active = rows.filter(
      (r) => r.loan.status === "active" && !r.st.settled && r.st.currentIndex > 0 &&
        reminderDays(Number(r.loan.slice_due_day) || 5).summary === today.d,
    );
    if (active.length) {
      const unpaid = active.filter((r) => r.st.amountDueThisMonth > EPS);
      const dueDay = Number(active[0].loan.slice_due_day) || 5;
      const list = unpaid.length
        ? unpaid.map((r) => `• ${r.friend.name} — ₹${formatINR(r.st.amountDueThisMonth)}${r.st.overdue > EPS ? " (has overdue)" : ""}`).join("\n")
        : "Everyone has paid 🎉 Nothing to top up.";
      const vars: Vars = {
        due_date: formatDayMonth(dueDateIn(today, dueDay)),
        slice_total: formatINR(sum(active.map((r) => r.st.currentInstallment))),
        unpaid_total: formatINR(sum(unpaid.map((r) => r.st.amountDueThisMonth))),
        unpaid_count: unpaid.length,
        unpaid_list: list,
        my_name: settings.my_name,
      };
      const text = renderTemplate(settings.tpl_summary, vars);
      out.push(
        meMsg("summary", "me", period, `slice EMI tomorrow — ${unpaid.length} unpaid`, text, [
          String(vars.unpaid_count), String(vars.unpaid_total), list.replace(/\n/g, " · "),
        ]),
      );
    }
  }

  return out;
}
