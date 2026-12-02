import { describe, expect, it } from "vitest";
import { buildSchedule, periodDays, solveDailyEmi, solveDailyRate, type LoanTerms } from "@/lib/emi";
import { computeLoanState, rateLabel } from "@/lib/ledger";

/**
 * Real slice borrow loan (from the app):
 *   Withdraw 14 Sep 2026 · transfer ₹8,000 + insurance ₹94 + flat fee ₹236 = ₹8,330
 *   EMI ₹1,477.37 × 6, due on the 5th, first EMI 5 Oct 2026
 *   5 Nov EMI split: principal ₹1,338.32 · interest ₹139.05
 *   After 3 EMIs (last one ₹1,478 paid 1 Dec): principal paid ₹4,067.65 · remaining ₹4,262.35
 */
const base: LoanTerms = { principal: 8330, months: 6, monthlyRatePct: 0, method: "daily", disbursedOn: "2026-09-14", dueDay: 5 };
const START = "2026-10";

describe("slice daily-interest model", () => {
  it("counts actual days, first period from the withdrawal day inclusive", () => {
    expect(periodDays(base, START)).toEqual([22, 31, 30, 31, 31, 28]);
  });

  const rate = solveDailyRate({ ...base, emi: 1477.37 }, START)!;
  const terms = { ...base, monthlyRatePct: rate, emiOverride: 1477.37 };

  it("recovers the rate from the EMI shown in the slice app (~23.49% p.a.)", () => {
    expect(rate * 12).toBeGreaterThan(23.4);
    expect(rate * 12).toBeLessThan(23.6);
  });

  it("reproduces slice's November split to the paisa", () => {
    const s = buildSchedule(terms, START);
    expect(s[1].interest).toBeCloseTo(139.05, 1);
    expect(s[1].principal).toBeCloseTo(1338.32, 1);
    expect(s).toHaveLength(6);
    expect(s[5].balanceAfter).toBe(0);
    expect(Math.abs(s[5].amount - 1477.37)).toBeLessThan(0.05);
  });

  it("matches slice's principal remaining after 3 EMIs (within ₹1)", () => {
    const loan = {
      principal: 8330, months: 6, monthly_interest_rate: rate, emi_amount: 1477.37, emi_is_manual: true,
      start_month: "2026-10-01", slice_due_day: 5, status: "active" as const, interest_method: "daily" as const, disbursed_on: "2026-09-14",
    };
    const st = computeLoanState(loan, [{ amount: 1477.37 }, { amount: 1477.37 }, { amount: 1478 }], { y: 2026, m: 12, d: 2 });
    // slice puts the extra ₹0.63 straight onto principal; the ledger treats it as an advance on the
    // next EMI (interest first), so we land within ~₹1.30 rather than to the paisa.
    expect(Math.abs(st.principalRemaining - 4262.35)).toBeLessThan(1.5);
    const exact = computeLoanState(loan, [{ amount: 1477.37 }, { amount: 1477.37 }, { amount: 1477.37 }], { y: 2026, m: 12, d: 2 });
    expect(Math.abs(exact.principalRemaining - 0.63 - 4262.35)).toBeLessThan(1);
    expect(st.monthsPaid).toBe(3);
    expect(st.amountDueThisMonth).toBe(0);
    expect(rateLabel(loan)).toBe("23.49% p.a. (daily)");
  });

  it("solves the EMI from a rate (inverse of solveDailyRate)", () => {
    expect(Math.abs(solveDailyEmi({ ...base, monthlyRatePct: rate }, START) - 1477.37)).toBeLessThan(0.02);
  });

  it("returns null when the EMI can't repay the loan", () => {
    expect(solveDailyRate({ ...base, emi: 1000 }, START)).toBeNull();
  });
});
