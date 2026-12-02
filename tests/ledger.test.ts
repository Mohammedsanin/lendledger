import { describe, expect, it } from "vitest";
import { combineStatus, computeLoanState, type LoanLike } from "@/lib/ledger";

// ₹12,000 @ 2%/month × 6, first EMI Oct 2026 → EMI ₹2,142.31
const rahul: LoanLike = {
  principal: 12000,
  months: 6,
  monthly_interest_rate: 2,
  emi_amount: 2142.31,
  emi_is_manual: false,
  start_month: "2026-10-01",
  slice_due_day: 5,
  status: "active",
};
const EMI = 2142.31;
const pays = (...amounts: number[]) => amounts.map((amount) => ({ amount }));
const dec2 = { y: 2026, m: 12, d: 2 };

describe("computeLoanState — on track", () => {
  const st = computeLoanState(rahul, pays(EMI, EMI), dec2);

  it("counts months", () => {
    expect(st.currentIndex).toBe(3);
    expect(st.monthsPaid).toBe(2);
    expect(st.monthsRemaining).toBe(4);
  });

  it("computes this month's due and outstanding", () => {
    expect(st.amountDueThisMonth).toBe(EMI);
    expect(st.overdue).toBe(0);
    expect(st.currentInstallment).toBe(EMI);
    expect(st.totalOutstanding).toBe(8569.24); // 4 × 2142.31
    expect(st.remainingAfterThisMonth).toBe(6426.93);
    expect(st.status).toBe("due");
  });

  it("foreclosure = remaining principal + this month's interest", () => {
    // principal left after 2 EMIs: 8157.33; month-3 interest: 163.15
    expect(st.foreclosureAmount).toBe(8320.48);
    expect(st.foreclosureAmount).toBeLessThan(st.totalOutstanding);
  });

  it("flips to overdue after the 4th", () => {
    expect(computeLoanState(rahul, pays(EMI, EMI), { y: 2026, m: 12, d: 4 }).status).toBe("due");
    expect(computeLoanState(rahul, pays(EMI, EMI), { y: 2026, m: 12, d: 5 }).status).toBe("overdue");
  });
});

describe("computeLoanState — behind", () => {
  const st = computeLoanState(rahul, pays(EMI), dec2);

  it("carries the missed month forward", () => {
    expect(st.overdue).toBe(EMI);
    expect(st.amountDueThisMonth).toBe(4284.62);
    expect(st.status).toBe("overdue");
    expect(st.monthsPaid).toBe(1);
  });

  it("foreclosure includes unpaid interest from the missed month", () => {
    // 12000 − 1902.31 principal paid + (201.95 + 163.15) unpaid interest
    expect(st.foreclosureAmount).toBe(10462.79);
  });
});

describe("computeLoanState — partial payments", () => {
  const st = computeLoanState(rahul, pays(EMI, EMI, 1000), dec2);

  it("reduces the due amount and marks the installment partial", () => {
    expect(st.amountDueThisMonth).toBe(1142.31);
    expect(st.monthsPaid).toBe(2);
    expect(st.schedule[2].state).toBe("partial");
    expect(st.schedule[2].paid).toBe(1000);
    expect(st.status).toBe("due");
  });

  it("allocates interest before principal", () => {
    // 1000 into month 3 covers 163.15 interest + 836.85 principal
    expect(st.foreclosureAmount).toBe(round(8157.33 - 836.85));
  });
});

describe("computeLoanState — edge cases", () => {
  it("before the first EMI month", () => {
    const st = computeLoanState(rahul, [], { y: 2026, m: 9, d: 20 });
    expect(st.currentIndex).toBe(0);
    expect(st.amountDueThisMonth).toBe(0);
    expect(st.status).toBe("upcoming");
    expect(st.foreclosureAmount).toBe(12240); // principal + first month's interest
  });

  it("paid ahead → nothing due, foreclosure uses next unpaid month's interest", () => {
    const st = computeLoanState(rahul, pays(EMI, EMI, EMI, EMI), dec2);
    expect(st.amountDueThisMonth).toBe(0);
    expect(st.status).toBe("paid");
    expect(st.monthsPaid).toBe(4);
    expect(st.foreclosureAmount).toBe(4242.61); // 4159.42 + 83.19
  });

  it("fully paid → settled, zero outstanding", () => {
    const st = computeLoanState(rahul, pays(EMI, EMI, EMI, EMI, EMI, EMI), { y: 2027, m: 3, d: 6 });
    expect(st.settled).toBe(true);
    expect(st.totalOutstanding).toBe(0);
    expect(st.foreclosureAmount).toBe(0);
    expect(st.status).toBe("paid");
    expect(st.lastDueDate).toEqual({ y: 2027, m: 3, d: 5 });
  });

  it("after the term with money owed → everything due and overdue", () => {
    const st = computeLoanState(rahul, pays(EMI, EMI, EMI, EMI), { y: 2027, m: 5, d: 1 });
    expect(st.currentIndex).toBe(6);
    expect(st.currentInstallment).toBe(0);
    expect(st.amountDueThisMonth).toBe(4284.62);
    expect(st.status).toBe("overdue");
  });

  it("closed loans owe nothing", () => {
    const st = computeLoanState({ ...rahul, status: "closed" }, pays(EMI), dec2);
    expect(st.status).toBe("closed");
    expect(st.totalOutstanding).toBe(0);
    expect(st.amountDueThisMonth).toBe(0);
  });

  it("0% loans: foreclosure equals the outstanding principal", () => {
    const zero = { ...rahul, principal: 20000, months: 10, monthly_interest_rate: 0, emi_amount: 2000 };
    const st = computeLoanState(zero, pays(2000, 2000), dec2);
    expect(st.totalOutstanding).toBe(16000);
    expect(st.foreclosureAmount).toBe(16000);
    expect(st.amountDueThisMonth).toBe(2000);
  });

  it("records overpayment as credit", () => {
    const st = computeLoanState(rahul, pays(13000), dec2);
    expect(st.settled).toBe(true);
    expect(st.credit).toBe(round(13000 - 6 * EMI));
  });

  it("respects a manual EMI override", () => {
    const st = computeLoanState({ ...rahul, emi_is_manual: true, emi_amount: 2150 }, [], { y: 2026, m: 10, d: 1 });
    expect(st.emi).toBe(2150);
    expect(st.amountDueThisMonth).toBe(2150);
  });
});

describe("combineStatus", () => {
  it("worst status wins", () => {
    expect(combineStatus(["paid", "overdue", "due"])).toBe("overdue");
    expect(combineStatus(["paid", "due"])).toBe("due");
    expect(combineStatus(["closed", "paid"])).toBe("paid");
    expect(combineStatus([])).toBe("closed");
  });
});

function round(x: number) {
  return Math.round(x * 100) / 100;
}
