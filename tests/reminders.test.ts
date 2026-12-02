import { describe, expect, it } from "vitest";
import { ordinal } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { planReminders, reminderDays, type PlanInput } from "@/lib/reminders";
import { DEFAULT_TEMPLATES, renderTemplate, upiLink, waMeLink } from "@/lib/templates";
import type { Friend, Loan, Payment, Settings } from "@/lib/types";

const settings: Settings = {
  id: 1,
  my_name: "Sanin",
  my_upi: "sanin@okaxis",
  my_phone: "+919800000000",
  my_email: "me@example.com",
  tpl_friendly: DEFAULT_TEMPLATES.friendly,
  tpl_firm: DEFAULT_TEMPLATES.firm,
  tpl_summary: DEFAULT_TEMPLATES.summary,
  tpl_closed_friend: DEFAULT_TEMPLATES.closed_friend,
  tpl_closed_me: DEFAULT_TEMPLATES.closed_me,
};
const friend = (id: string, name: string): Friend => ({
  id, name, phone: "+919811111111", email: `${id}@x.com`, upi_note: null, share_token: `tok-${id}`,
});
const loan = (id: string, friend_id: string, extra: Partial<Loan> = {}): Loan => ({
  id, friend_id, principal: 12000, months: 6, monthly_interest_rate: 2, emi_amount: 2142.31, emi_is_manual: false, interest_method: "monthly", disbursed_on: null,
  start_month: "2026-10-01", slice_due_day: 5, status: "active", closed_at: null, closure_notified: false, note: null,
  ...extra,
});
const pay = (loan_id: string, amount: number): Payment => ({ id: Math.random().toString(), loan_id, amount, date: "2026-11-01", mode: "UPI", note: null });

function input(over: Partial<PlanInput>): PlanInput {
  return {
    today: { y: 2026, m: 12, d: 1 },
    slot: "morning",
    friends: [friend("r", "Rahul Menon"), friend("p", "Priya")],
    loans: [loan("L1", "r"), loan("L2", "p")],
    // Rahul is on track (paid Oct+Nov); Priya paid only Oct
    payments: [pay("L1", 2142.31), pay("L1", 2142.31), pay("L2", 2142.31)],
    settings,
    baseUrl: "https://ll.example.com",
    admin: { name: "Sanin", email: "me@example.com", phone: "+919800000000" },
    ...over,
  };
}

describe("reminderDays", () => {
  it("defaults to 1st / 3rd / 4th for a 5th due date", () => {
    expect(reminderDays(5)).toEqual({ friendly: 1, firm: 3, summary: 4 });
    expect(reminderDays(2)).toEqual({ friendly: 1, firm: 1, summary: 1 });
  });
});

describe("planReminders", () => {
  it("1st: friendly reminder with both options to everyone with a due", () => {
    const msgs = planReminders(input({}));
    expect(msgs.map((m) => m.kind)).toEqual(["friendly", "friendly"]);
    const rahul = msgs[0].text;
    expect(rahul).toContain("Hi Rahul, your slice EMI of ₹2,142.31 is due by the 4th (month 3 of 6).");
    expect(rahul).toContain("Remaining after this: ₹6,426.93.");
    expect(rahul).toContain("Pay ₹8,320.48 in one go");
    expect(rahul).toContain("https://ll.example.com/f/tok-r");
    expect(msgs[1].text).toContain("₹4,284.62 (incl. ₹2,142.31 overdue)");
    expect(msgs[0].dedupeKey).toBe("friendly:L1:2026-12");
    expect(msgs[0].waParams).toEqual(["Rahul", "2,142.31", "3 of 6", "6,426.93", "8,320.48", "https://ll.example.com/f/tok-r"]);
  });

  it("3rd: firm reminder only to those still unpaid", () => {
    const msgs = planReminders(input({
      today: { y: 2026, m: 12, d: 3 },
      payments: [...input({}).payments, pay("L1", 2142.31)],
    }));
    expect(msgs.map((m) => [m.kind, m.loanId])).toEqual([["firm", "L2"]]);
    expect(msgs[0].text).toContain("Please pay by tomorrow, the 4th");
  });

  it("2nd: nothing", () => {
    expect(planReminders(input({ today: { y: 2026, m: 12, d: 2 } }))).toEqual([]);
  });

  it("4th evening: summary to me listing who hasn't paid", () => {
    const msgs = planReminders(input({ today: { y: 2026, m: 12, d: 4 }, slot: "evening" }));
    expect(msgs).toHaveLength(1);
    expect(msgs[0].kind).toBe("summary");
    expect(msgs[0].recipient.email).toBe("me@example.com");
    expect(msgs[0].text).toContain("You pay slice: ₹4,284.62");
    expect(msgs[0].text).toContain("• Rahul Menon — ₹2,142.31");
    expect(msgs[0].text).toContain("• Priya — ₹4,284.62 (has overdue)");
  });

  it("day after the last EMI: loan closed message to friend and me", () => {
    const six = Array.from({ length: 6 }, () => pay("L1", 2142.31));
    const base = input({ loans: [loan("L1", "r")], payments: six });
    expect(planReminders({ ...base, today: { y: 2027, m: 3, d: 5 } }).filter((m) => m.kind.startsWith("closed"))).toEqual([]);
    const msgs = planReminders({ ...base, today: { y: 2027, m: 3, d: 6 } });
    expect(msgs.map((m) => m.kind)).toEqual(["closed_friend", "closed_me"]);
    expect(msgs[0].text).toContain("Loan closed 🎉");
    expect(msgs.every((m) => m.closeLoanId === "L1")).toBe(true);
  });

  it("announces early (foreclosed) closures once", () => {
    const l = loan("L1", "r", { status: "closed" });
    expect(planReminders(input({ loans: [l], today: { y: 2026, m: 12, d: 10 } })).map((m) => m.kind)).toEqual(["closed_friend", "closed_me"]);
    expect(planReminders(input({ loans: [{ ...l, closure_notified: true }], today: { y: 2026, m: 12, d: 10 } }))).toEqual([]);
  });
});

describe("templates", () => {
  it("renders known tokens and keeps unknown ones visible", () => {
    expect(renderTemplate("Hi {name} {oops}", { name: "Rahul" })).toBe("Hi Rahul {oops}");
  });

  it("builds a UPI deep link with the amount", () => {
    expect(upiLink({ upi: "sanin@okaxis", name: "Sanin", amount: 2150 })).toBe(
      "upi://pay?pa=sanin%40okaxis&pn=Sanin&am=2150.00&cu=INR&tn=LendLedger",
    );
  });

  it("builds wa.me links from +91 numbers", () => {
    expect(waMeLink("+91 98111 11111", "hi there")).toBe("https://wa.me/919811111111?text=hi%20there");
    expect(waMeLink("9811111111", "x")).toBe("https://wa.me/919811111111?text=x");
  });

  it("formats rupees and ordinals", () => {
    expect(formatINR(125000)).toBe("1,25,000");
    expect(formatINR(2142.3)).toBe("2,142.30");
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
  });
});
