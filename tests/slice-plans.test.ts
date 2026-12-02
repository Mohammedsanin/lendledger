import { describe, expect, it } from "vitest";
import { deriveLoanTerms, firstEmiMonth } from "@/lib/loanInput";

/**
 * slice borrow screen (2 Dec 2026): transfer ₹2,850 + flat fee ₹84 + loan protection ₹33 = ₹2,967,
 * "Pay total by 5th Jan". EMI plans: 6 × ₹526 (₹210 interest), 9 × ₹362 (₹300), 12 × ₹280 (₹393).
 */
const base = { method: "daily" as const, principal: 2850 + 84 + 33, startMonth: "2027-01", dueDay: 5, disbursedOn: "2026-12-02" };
const plans = [
  { months: 6, emi: 526, interest: 210 },
  { months: 9, emi: 362, interest: 300 },
  { months: 12, emi: 280, interest: 393 },
];

describe("first EMI month (statement on the 27th, due the 5th after)", () => {
  it.each([
    ["2026-12-02", "2027-01"],
    ["2026-09-14", "2026-10"],
    ["2026-12-27", "2027-01"],
    ["2026-12-28", "2027-02"],
  ])("withdraw %s → first EMI %s", (d, m) => expect(firstEmiMonth(d)).toBe(m));
});

describe("slice EMI-plan screen", () => {
  it.each(plans)("$months months: total interest ₹$interest → EMI ≈ ₹$emi", ({ months, emi, interest }) => {
    const d = deriveLoanTerms({ ...base, months, totalInterest: interest });
    expect(d.monthly_interest_rate * 12).toBeGreaterThan(22.8); // all three plans ≈ 23.1% p.a.
    expect(d.monthly_interest_rate * 12).toBeLessThan(23.4);
    expect(Math.abs(d.emi_amount - emi)).toBeLessThan(5); // slice rounds the EMI it displays
  });

  it("an exact EMI takes precedence and is kept as-is", () => {
    const d = deriveLoanTerms({ ...base, months: 12, emi: 280.5, totalInterest: 393 });
    expect(d).toMatchObject({ emi_amount: 280.5, emi_is_manual: true });
  });

  it("asks for something to go on", () => {
    expect(() => deriveLoanTerms({ ...base, months: 12 })).toThrow(/EMI/);
    expect(() => deriveLoanTerms({ ...base, months: 12, disbursedOn: null, emi: 280 })).toThrow(/withdraw/i);
  });
});
