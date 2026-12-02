import { addMonths, monthKey, parseYMD } from "./dates";
import { calcEmi, solveDailyEmi, solveDailyRate, solveDailyRateFromInterest } from "./emi";

export interface LoanInput {
  method: "monthly" | "daily";
  principal: number;
  months: number;
  startMonth: string; // YYYY-MM
  dueDay: number;
  disbursedOn?: string | null;
  /** monthly mode: %/month · daily mode: % p.a. (optional if emi is given) */
  rate?: number | null;
  /** monthly mode: manual override · daily mode: exact EMI from the slice loan screen */
  emi?: number | null;
  /** daily mode: total interest from slice's EMI-plan screen (e.g. "₹393 interest") */
  totalInterest?: number | null;
}

export interface DerivedTerms {
  monthly_interest_rate: number;
  emi_amount: number;
  emi_is_manual: boolean;
}

/** Turns what you type (or copy from the slice app) into stored loan terms. Throws a friendly error. */
export function deriveLoanTerms(i: LoanInput): DerivedTerms {
  if (!(i.principal > 0)) throw new Error("Enter the amount");
  if (!Number.isInteger(i.months) || i.months < 1) throw new Error("Enter the number of months");

  if (i.method === "daily") {
    if (!i.disbursedOn) throw new Error("Enter the withdraw date from the slice app");
    const terms = { principal: i.principal, months: i.months, monthlyRatePct: 0, method: "daily" as const, disbursedOn: i.disbursedOn, dueDay: i.dueDay };
    // Precedence: KFS (rate + EMI, used verbatim) → exact EMI → plan's total interest → annual rate.
    if (i.emi && i.emi > 0 && i.rate != null && i.rate > 0) {
      return { monthly_interest_rate: i.rate / 12, emi_amount: i.emi, emi_is_manual: true };
    }
    if (i.emi && i.emi > 0) {
      const rate = solveDailyRate({ ...terms, emi: i.emi }, i.startMonth);
      if (rate == null) throw new Error("That EMI can't repay this amount in this many months — check the numbers");
      return { monthly_interest_rate: rate, emi_amount: i.emi, emi_is_manual: true };
    }
    if (i.totalInterest != null && i.totalInterest >= 0) {
      const rate = solveDailyRateFromInterest({ ...terms, totalInterest: i.totalInterest }, i.startMonth);
      if (rate == null) throw new Error("That interest is too high for this amount and tenure — check the numbers");
      const emi = rate > 0 ? solveDailyEmi({ ...terms, monthlyRatePct: rate }, i.startMonth) : calcEmi(i.principal, i.months, 0);
      return { monthly_interest_rate: rate, emi_amount: emi, emi_is_manual: false };
    }
    if (i.rate != null && i.rate >= 0) {
      const monthly = i.rate / 12;
      const emi = monthly > 0 ? solveDailyEmi({ ...terms, monthlyRatePct: monthly }, i.startMonth) : calcEmi(i.principal, i.months, 0);
      return { monthly_interest_rate: monthly, emi_amount: emi, emi_is_manual: false };
    }
    throw new Error("Enter the EMI, the plan's total interest, or the annual rate from slice");
  }

  const rate = i.rate ?? 0;
  if (rate < 0 || rate > 10) throw new Error("Monthly rate should be between 0 and 10%");
  const manual = !!(i.emi && i.emi > 0);
  return { monthly_interest_rate: rate, emi_amount: manual ? i.emi! : calcEmi(i.principal, i.months, rate), emi_is_manual: manual };
}

/**
 * slice generates the borrow statement on the 27th and the EMI is due on the 5th after it:
 * withdraw on/before the 27th → first EMI next month, after the 27th → the month after.
 */
export function firstEmiMonth(withdrawDate: string): string {
  const d = parseYMD(withdrawDate);
  return monthKey(addMonths(d, d.d <= 27 ? 1 : 2));
}
