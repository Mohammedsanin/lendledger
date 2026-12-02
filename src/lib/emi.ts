import { round2 } from "./money";
import { addMonths, dueDateIn, monthKey, parseMonth, parseYMD, type YMD } from "./dates";

/**
 * - "monthly": the same % of the balance every month (simple model).
 * - "daily":   how slice borrow works — interest accrues daily at (annual rate / 365) on the
 *              principal still owed, for the actual days in each period. The first period
 *              runs from the withdrawal day (inclusive) to the first due date.
 */
export type InterestMethod = "monthly" | "daily";

export interface LoanTerms {
  principal: number;
  months: number;
  /** Percent per month. In daily mode the annual rate is this × 12. 0 = interest-free. */
  monthlyRatePct: number;
  /** Manual EMI override; null/undefined = auto-calculate. */
  emiOverride?: number | null;
  method?: InterestMethod;
  /** YYYY-MM-DD the money was withdrawn (daily mode). */
  disbursedOn?: string | null;
  /** Day of month EMIs are due (default 5). */
  dueDay?: number;
}

export interface Installment {
  index: number; // 1-based
  month: string; // YYYY-MM
  amount: number; // what's due that month
  interest: number;
  principal: number;
  balanceAfter: number;
  days?: number; // daily mode: days of interest in this period
}

/** Standard reducing-balance EMI: P·r·(1+r)^n / ((1+r)^n − 1). */
export function calcEmi(principal: number, months: number, monthlyRatePct: number): number {
  if (!(principal > 0)) throw new Error("Principal must be positive");
  if (!Number.isInteger(months) || months < 1) throw new Error("Months must be a positive integer");
  if (monthlyRatePct < 0) throw new Error("Interest rate can't be negative");
  const r = monthlyRatePct / 100;
  if (r === 0) return round2(principal / months);
  const f = Math.pow(1 + r, months);
  return round2((principal * r * f) / (f - 1));
}

const DAY = 86_400_000;
const utc = (d: YMD) => Date.UTC(d.y, d.m - 1, d.d);

/** Days of interest for each installment (daily mode). */
export function periodDays(t: LoanTerms, startMonth: string): number[] {
  const start = parseMonth(startMonth);
  const dueDay = t.dueDay ?? 5;
  const dues = Array.from({ length: t.months }, (_, k) => dueDateIn(addMonths(start, k), dueDay));
  const first = t.disbursedOn
    ? Math.max(1, Math.round((utc(dues[0]) - utc(parseYMD(t.disbursedOn))) / DAY) + 1)
    : Math.round((utc(dues[0]) - utc(dueDateIn(addMonths(start, -1), dueDay))) / DAY);
  return dues.map((d, k) => (k === 0 ? first : Math.round((utc(d) - utc(dues[k - 1])) / DAY)));
}

function amortise(t: LoanTerms, startMonth: string, emi: number): Installment[] {
  const start = parseMonth(startMonth);
  const daily = t.method === "daily";
  const days = daily ? periodDays(t, startMonth) : [];
  const out: Installment[] = [];
  let bal = round2(t.principal);

  for (let k = 1; k <= t.months && bal > 0; k++) {
    const interest = daily
      ? round2((bal * (t.monthlyRatePct * 12)) / 100 / 365 * days[k - 1])
      : round2((bal * t.monthlyRatePct) / 100);
    let principal = round2(emi - interest);
    if (k === t.months || principal >= bal) principal = bal;
    const amount = round2(principal + interest);
    bal = round2(bal - principal);
    out.push({
      index: k,
      month: monthKey(addMonths(start, k - 1)),
      amount,
      interest,
      principal,
      balanceAfter: bal,
      ...(daily ? { days: days[k - 1] } : {}),
    });
  }
  return out;
}

/** EMI that makes the last installment equal the others (daily mode has no closed form). */
export function solveDailyEmi(t: LoanTerms, startMonth: string): number {
  let lo = 0, hi = t.principal * 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const s = amortise({ ...t, method: "daily" }, startMonth, mid);
    const last = s.length === t.months ? s[s.length - 1].amount : 0;
    if (last > mid) lo = mid;
    else hi = mid;
  }
  return round2((lo + hi) / 2);
}

/**
 * Monthly-equivalent rate (annual / 12) that reproduces a known EMI — e.g. the EMI the slice
 * app shows — under the daily method. Returns null if no rate in 0–10%/month fits.
 */
export function solveDailyRate(t: LoanTerms & { emi: number }, startMonth: string): number | null {
  const lastFor = (rate: number) => {
    const s = amortise({ ...t, method: "daily", monthlyRatePct: rate }, startMonth, t.emi);
    return s.length === t.months ? s[s.length - 1].amount : 0;
  };
  let lo = 0, hi = 10;
  if (lastFor(lo) > t.emi + 0.01 || lastFor(hi) < t.emi) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (lastFor(mid) > t.emi) hi = mid;
    else lo = mid;
  }
  return Math.round(((lo + hi) / 2) * 1e6) / 1e6;
}

/**
 * Monthly-equivalent rate that produces a given total interest (the "₹393 interest" on slice's
 * EMI-plan screen) under the daily method. Returns null if nothing in 0–10%/month fits.
 */
export function solveDailyRateFromInterest(t: LoanTerms & { totalInterest: number }, startMonth: string): number | null {
  const interestFor = (rate: number) => {
    const tt = { ...t, method: "daily" as const, monthlyRatePct: rate, emiOverride: null };
    return amortise(tt, startMonth, effectiveEmi(tt, startMonth)).reduce((a, i) => a + i.interest, 0);
  };
  if (t.totalInterest <= 0) return 0;
  let lo = 0, hi = 10;
  if (interestFor(hi) < t.totalInterest) return null;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (interestFor(mid) > t.totalInterest) hi = mid;
    else lo = mid;
  }
  return Math.round(((lo + hi) / 2) * 1e6) / 1e6;
}

export function effectiveEmi(t: LoanTerms, startMonth?: string): number {
  if (t.emiOverride != null && t.emiOverride > 0) return round2(t.emiOverride);
  if (t.method === "daily" && t.monthlyRatePct > 0) {
    if (!startMonth) throw new Error("startMonth is required for daily-interest EMI");
    return solveDailyEmi(t, startMonth);
  }
  return calcEmi(t.principal, t.months, t.monthlyRatePct);
}

/**
 * Month-by-month amortisation. The final installment absorbs rounding so the balance
 * ends at exactly 0. With a high manual EMI the loan can finish before `months`.
 */
export function buildSchedule(t: LoanTerms, startMonth: string): Installment[] {
  return amortise(t, startMonth, effectiveEmi(t, startMonth));
}
