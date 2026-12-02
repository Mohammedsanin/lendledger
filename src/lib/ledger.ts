import { EPS, round2, sum } from "./money";
import { addDays, compareYMD, dueDateIn, monthDiff, parseMonth, parseYMD, type YMD } from "./dates";

const daysBetween = (a: YMD, b: YMD) => Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
import { buildSchedule, effectiveEmi, type Installment, type LoanTerms } from "./emi";
import type { Loan, Payment } from "./types";

export type FriendStatus = "paid" | "due" | "overdue" | "upcoming" | "closed";

export interface InstallmentView extends Installment {
  paid: number; // how much of this installment is covered by payments
  state: "paid" | "partial" | "unpaid";
}

export interface LoanState {
  emi: number;
  schedule: InstallmentView[];
  months: number; // effective number of installments
  totalScheduled: number;
  totalPaid: number;
  /** 1-based index of the installment for the current calendar month (0 = not started; clamped to n). */
  currentIndex: number;
  monthsPaid: number;
  monthsRemaining: number;
  /** This month's installment plus anything overdue carried forward, minus what's been paid. */
  amountDueThisMonth: number;
  overdue: number;
  /** This month's installment amount (what you pay slice), 0 outside the loan term. */
  currentInstallment: number;
  totalOutstanding: number;
  /** Principal still owed (compare with "Principal remaining" in the slice app). */
  principalRemaining: number;
  /** Remaining principal + this month's interest (+ any unpaid earlier interest). */
  foreclosureAmount: number;
  remainingAfterThisMonth: number;
  status: FriendStatus;
  settled: boolean;
  /** Friends should pay by the day before slice's due date. */
  payByDay: number;
  lastDueDate: YMD;
  credit: number; // overpayment beyond the full schedule
}

export type LoanLike = Pick<
  Loan,
  "principal" | "months" | "monthly_interest_rate" | "emi_amount" | "emi_is_manual" | "start_month" | "slice_due_day" | "status"
> &
  Partial<Pick<Loan, "interest_method" | "disbursed_on">>;

export function loanTerms(loan: LoanLike): LoanTerms {
  return {
    principal: Number(loan.principal),
    months: Number(loan.months),
    monthlyRatePct: Number(loan.monthly_interest_rate),
    emiOverride: loan.emi_is_manual ? Number(loan.emi_amount) : null,
    method: loan.interest_method === "daily" ? "daily" : "monthly",
    disbursedOn: loan.disbursed_on ?? null,
    dueDay: Number(loan.slice_due_day) || 5,
  };
}

/** "23.49% p.a." for slice-style loans, "2%/mo" for simple ones. */
export function rateLabel(loan: Pick<Loan, "monthly_interest_rate"> & Partial<Pick<Loan, "interest_method">>): string {
  const m = Number(loan.monthly_interest_rate);
  if (loan.interest_method === "daily") return `${(m * 12).toFixed(2).replace(/\.?0+$/, "")}% p.a. (daily)`;
  return `${Number(m.toFixed(3))}%/mo`;
}

export function computeLoanState(loan: LoanLike, payments: Pick<Payment, "amount">[], today: YMD): LoanState {
  const terms = loanTerms(loan);
  const raw = buildSchedule(terms, loan.start_month);
  const n = raw.length;
  const totalScheduled = sum(raw.map((i) => i.amount));
  const totalPaid = sum(payments.map((p) => Number(p.amount)));
  const dueDay = Number(loan.slice_due_day) || 5;

  // Allocate payments oldest installment first, interest before principal.
  let rem = totalPaid;
  let principalPaid = 0;
  let interestPaid = 0;
  let monthsPaid = 0;
  let contiguous = true;
  const schedule: InstallmentView[] = raw.map((inst) => {
    const pi = Math.min(rem, inst.interest);
    rem = round2(rem - pi);
    const pp = Math.min(rem, inst.principal);
    rem = round2(rem - pp);
    interestPaid = round2(interestPaid + pi);
    principalPaid = round2(principalPaid + pp);
    const paid = round2(pi + pp);
    const full = paid >= inst.amount - EPS;
    if (full && contiguous) monthsPaid++;
    else contiguous = false;
    return { ...inst, paid, state: full ? "paid" : paid > EPS ? "partial" : "unpaid" };
  });
  const credit = round2(Math.max(0, rem));

  const start = parseMonth(loan.start_month);
  const offset = monthDiff(start, today); // 0 = first EMI month
  const currentIndex = Math.max(0, Math.min(n, offset + 1));
  const dueThrough = sum(raw.slice(0, currentIndex).map((i) => i.amount));
  const dueBefore = sum(raw.slice(0, Math.max(0, currentIndex - 1)).map((i) => i.amount));
  const inTerm = offset >= 0 && offset < n;

  const closed = loan.status === "closed";
  const settled = closed || totalPaid >= totalScheduled - EPS;
  const lastMonth = n ? parseMonth(raw[n - 1].month) : start;
  const lastDueDate = dueDateIn(lastMonth, dueDay);

  let amountDueThisMonth = round2(Math.max(0, dueThrough - totalPaid));
  let overdue = round2(Math.max(0, dueBefore - totalPaid));
  let totalOutstanding = round2(Math.max(0, totalScheduled - totalPaid));
  let foreclosureAmount = 0;

  if (settled) {
    amountDueThisMonth = 0;
    overdue = 0;
    totalOutstanding = 0;
  } else if (terms.method === "daily") {
    // slice KFS: foreclosure charges ₹0, but interest accrues daily to the payment date
    // plus 1 extra day for settlement. Billed interest for every due date already reached,
    // plus accrual on the principal actually left since the last due date.
    const principalLeft = round2(terms.principal - principalPaid);
    const dues = raw.map((i) => dueDateIn(parseMonth(i.month), dueDay));
    const reached = dues.filter((d) => compareYMD(d, today) <= 0).length;
    const billedInterest = sum(raw.slice(0, reached).map((i) => i.interest));
    let accrued = 0;
    if (reached < n) {
      const from = reached > 0 ? dues[reached - 1] : addDays(parseYMD(terms.disbursedOn ?? `${raw[0].month}-01`), -1);
      const days = daysBetween(from, today) + 1; // +1 settlement day
      accrued = round2(((principalLeft * terms.monthlyRatePct * 12) / 100 / 365) * Math.max(1, days));
    }
    foreclosureAmount = round2(Math.min(totalOutstanding, principalLeft + Math.max(0, billedInterest + accrued - interestPaid)));
  } else {
    // Close today = remaining principal + interest up to the current (or next unpaid) month.
    const kStar = Math.min(n, Math.max(currentIndex, monthsPaid + 1));
    const interestThrough = sum(raw.slice(0, kStar).map((i) => i.interest));
    foreclosureAmount = round2(
      Math.min(totalOutstanding, terms.principal - principalPaid + Math.max(0, interestThrough - interestPaid)),
    );
  }

  // After the pay-by day (or after the loan's last due date) with money still owed => overdue.
  const payByDay = Math.max(1, dueDay - 1);
  const pastPayBy = today.d > payByDay || compareYMD(today, lastDueDate) > 0;
  let status: FriendStatus;
  if (closed) status = "closed";
  else if (settled || (currentIndex > 0 && amountDueThisMonth <= EPS)) status = "paid";
  else if (currentIndex === 0) status = "upcoming";
  else if (overdue > EPS || (pastPayBy && amountDueThisMonth > EPS)) status = "overdue";
  else status = "due";

  return {
    emi: effectiveEmi(terms, loan.start_month),
    principalRemaining: settled ? 0 : round2(terms.principal - principalPaid),
    schedule,
    months: n,
    totalScheduled,
    totalPaid,
    currentIndex,
    monthsPaid,
    monthsRemaining: n - monthsPaid,
    amountDueThisMonth,
    overdue,
    currentInstallment: closed || !inTerm ? 0 : raw[currentIndex - 1].amount,
    totalOutstanding,
    foreclosureAmount,
    remainingAfterThisMonth: round2(Math.max(0, totalOutstanding - amountDueThisMonth)),
    status,
    settled,
    payByDay,
    lastDueDate,
    credit,
  };
}

/** Worst status wins when a friend has several loans. */
export function combineStatus(statuses: FriendStatus[]): FriendStatus {
  const order: FriendStatus[] = ["overdue", "due", "paid", "upcoming", "closed"];
  for (const s of order) if (statuses.includes(s)) return s;
  return "closed";
}
