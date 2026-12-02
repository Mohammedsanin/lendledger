import { describe, expect, it } from "vitest";
import { buildSchedule } from "@/lib/emi";
import { computeLoanState } from "@/lib/ledger";
import { deriveLoanTerms } from "@/lib/loanInput";

/**
 * slice Small Finance Bank KFS, loan disbursed 14 Sep 2026:
 *   sanctioned ₹8,330 (net disbursed ₹8,000 + processing fee ₹236 + insurance ₹94)
 *   6 × ₹1,477.37 from 5 Oct 2026 · 23.49% fixed · total interest ₹534.24 · total payable ₹8,864.24
 *   Foreclosure: ₹0 charges, 1 extra day of interest for settlement.
 */
const KFS = [
  { due: "2026-10", principal: 1359.43, interest: 117.94, amount: 1477.37, remaining: 6970.57 },
  { due: "2026-11", principal: 1338.3, interest: 139.07, amount: 1477.37, remaining: 5632.27 },
  { due: "2026-12", principal: 1368.63, interest: 108.74, amount: 1477.37, remaining: 4263.64 },
  { due: "2027-01", principal: 1392.31, interest: 85.06, amount: 1477.37, remaining: 2871.33 },
  { due: "2027-02", principal: 1420.09, interest: 57.28, amount: 1477.37, remaining: 1451.24 },
  { due: "2027-03", principal: 1451.24, interest: 26.15, amount: 1477.39, remaining: 0 },
];

const derived = deriveLoanTerms({
  method: "daily", principal: 8000 + 236 + 94, months: 6, startMonth: "2026-10", dueDay: 5,
  disbursedOn: "2026-09-14", rate: 23.49, emi: 1477.37,
});
const loan = {
  principal: 8330, months: 6, ...derived, start_month: "2026-10-01", slice_due_day: 5, status: "active" as const,
  interest_method: "daily" as const, disbursed_on: "2026-09-14",
};

describe("matches slice's KFS repayment schedule to the paisa", () => {
  it("uses the KFS rate and EMI verbatim", () => {
    expect(derived).toEqual({ monthly_interest_rate: 23.49 / 12, emi_amount: 1477.37, emi_is_manual: true });
  });

  const s = buildSchedule(
    { principal: 8330, months: 6, monthlyRatePct: derived.monthly_interest_rate, emiOverride: 1477.37, method: "daily", disbursedOn: "2026-09-14", dueDay: 5 },
    "2026-10",
  );

  it.each(KFS.map((row, i) => [row.due, i, row] as const))("%s", (_due, i, row) => {
    expect(s[i]).toMatchObject({ month: row.due, principal: row.principal, interest: row.interest, amount: row.amount, balanceAfter: row.remaining });
  });

  it("totals: interest ₹534.24, payable ₹8,864.24", () => {
    expect(+s.reduce((a, r) => a + r.interest, 0).toFixed(2)).toBe(534.24);
    expect(+s.reduce((a, r) => a + r.amount, 0).toFixed(2)).toBe(8864.24);
  });
});

describe("foreclosure the slice way (₹0 charges + interest to date + 1 settlement day)", () => {
  const d = 0.2349 / 365;
  const paid2 = [{ amount: 1477.37 }, { amount: 1477.37 }];

  it("mid-period: principal left + accrued interest for elapsed days + 1", () => {
    // After Oct+Nov EMIs, principal left 5,632.27. On 2 Dec: 5 Nov→2 Dec = 27 days, +1 settlement day.
    const st = computeLoanState(loan, paid2, { y: 2026, m: 12, d: 2 });
    expect(st.principalRemaining).toBe(5632.27);
    expect(st.foreclosureAmount).toBe(+(5632.27 + 5632.27 * d * 28).toFixed(2));
  });

  it("on the due date with that EMI unpaid: Dec's billed interest + 1 settlement day", () => {
    const st = computeLoanState(loan, paid2, { y: 2026, m: 12, d: 5 });
    expect(st.foreclosureAmount).toBe(+(5632.27 + 108.74 + +(5632.27 * d * 1).toFixed(2)).toFixed(2)); // 5,744.63
  });

  it("Dec EMI paid early (2 Dec): its interest already covers the accrual", () => {
    const st = computeLoanState(loan, [...paid2, { amount: 1477.37 }], { y: 2026, m: 12, d: 2 });
    expect(st.principalRemaining).toBe(4263.64);
    expect(st.foreclosureAmount).toBe(4263.64);
  });

  it("first period counts from the withdrawal day", () => {
    // 20 Sep: 14→20 Sep inclusive = 7 days, +1 settlement = 8 days on ₹8,330
    const st = computeLoanState(loan, [], { y: 2026, m: 9, d: 20 });
    expect(st.foreclosureAmount).toBe(+(8330 + +(8330 * d * 8).toFixed(2)).toFixed(2));
  });

  it("never exceeds what's left to pay on the schedule", () => {
    const st = computeLoanState(loan, [], { y: 2027, m: 3, d: 4 });
    expect(st.foreclosureAmount).toBeLessThanOrEqual(st.totalOutstanding);
  });
});
