import { describe, expect, it } from "vitest";
import { buildSchedule, calcEmi, effectiveEmi } from "@/lib/emi";
import { sum } from "@/lib/money";

describe("calcEmi", () => {
  it("matches the standard reducing-balance formula", () => {
    expect(calcEmi(100000, 12, 1)).toBe(8884.88); // textbook value
    expect(calcEmi(12000, 6, 2)).toBe(2142.31);
    expect(calcEmi(6000, 3, 1.5)).toBe(2060.3);
  });

  it("splits evenly at 0% interest", () => {
    expect(calcEmi(12000, 6, 0)).toBe(2000);
    expect(calcEmi(10000, 3, 0)).toBe(3333.33);
  });

  it("rejects bad input", () => {
    expect(() => calcEmi(0, 6, 1)).toThrow();
    expect(() => calcEmi(1000, 0, 1)).toThrow();
    expect(() => calcEmi(1000, 2.5, 1)).toThrow();
    expect(() => calcEmi(1000, 6, -1)).toThrow();
  });

  it("uses a manual override when given", () => {
    expect(effectiveEmi({ principal: 12000, months: 6, monthlyRatePct: 2, emiOverride: 2150 })).toBe(2150);
    expect(effectiveEmi({ principal: 12000, months: 6, monthlyRatePct: 2, emiOverride: null })).toBe(2142.31);
  });
});

describe("buildSchedule", () => {
  it("amortises to exactly zero and labels months", () => {
    const s = buildSchedule({ principal: 12000, months: 6, monthlyRatePct: 2 }, "2026-10-01");
    expect(s).toHaveLength(6);
    expect(s.map((i) => i.month)).toEqual(["2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
    expect(s[0]).toMatchObject({ interest: 240, principal: 1902.31, balanceAfter: 10097.69 });
    expect(s[5].balanceAfter).toBe(0);
    expect(sum(s.map((i) => i.principal))).toBe(12000);
  });

  it("puts the rounding remainder in the last installment", () => {
    const s = buildSchedule({ principal: 10000, months: 3, monthlyRatePct: 0 }, "2026-10");
    expect(s.map((i) => i.amount)).toEqual([3333.33, 3333.33, 3333.34]);
    expect(sum(s.map((i) => i.amount))).toBe(10000);
  });

  it("crosses year boundaries", () => {
    const s = buildSchedule({ principal: 3000, months: 3, monthlyRatePct: 0 }, "2026-11");
    expect(s.map((i) => i.month)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });

  it("finishes early when a manual EMI is larger than needed", () => {
    const s = buildSchedule({ principal: 10000, months: 6, monthlyRatePct: 0, emiOverride: 4000 }, "2026-10");
    expect(s.map((i) => i.amount)).toEqual([4000, 4000, 2000]);
  });

  it("absorbs a too-small manual EMI in the final month", () => {
    const s = buildSchedule({ principal: 10000, months: 2, monthlyRatePct: 0, emiOverride: 1000 }, "2026-10");
    expect(s.map((i) => i.amount)).toEqual([1000, 9000]);
  });
});
