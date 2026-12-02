"use client";

import { useMemo, useState } from "react";
import { saveLoan } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, Input } from "@/components/ui/primitives";
import { formatMonth } from "@/lib/dates";
import { buildSchedule } from "@/lib/emi";
import { deriveLoanTerms, firstEmiMonth } from "@/lib/loanInput";
import { rupees, sum } from "@/lib/money";
import type { Loan } from "@/lib/types";
import { cn } from "@/lib/utils";

type Method = "daily" | "monthly";
const n = (s: string) => (s.trim() === "" ? null : Number(s.replace(/,/g, "")));

export function LoanForm({ friendId, loan, defaultMonth, today }: { friendId: string; loan?: Loan; defaultMonth: string; today: string }) {
  const [method, setMethod] = useState<Method>(loan?.interest_method ?? "daily");

  // slice borrow screen fields
  const [transfer, setTransfer] = useState(loan ? String(loan.principal) : "");
  const [fee, setFee] = useState("");
  const [protection, setProtection] = useState("");
  const [withdrawn, setWithdrawn] = useState(loan?.disbursed_on ?? today);
  const [startTouched, setStartTouched] = useState(!!loan);
  const [start, setStart] = useState(loan ? loan.start_month.slice(0, 7) : firstEmiMonth(today));
  const [months, setMonths] = useState(String(loan?.months ?? 12));
  const [planInterest, setPlanInterest] = useState("");
  const [emi, setEmi] = useState(loan?.emi_is_manual ? String(loan.emi_amount) : "");
  const [annual, setAnnual] = useState(loan?.interest_method === "daily" && !loan.emi_is_manual ? String(+(loan.monthly_interest_rate * 12).toFixed(4)) : "");
  const [dueDay, setDueDay] = useState(String(loan?.slice_due_day ?? 5));

  // simple monthly mode
  const [monthlyRate, setMonthlyRate] = useState(loan?.interest_method === "monthly" ? String(loan.monthly_interest_rate) : "0");
  const [manual, setManual] = useState(loan?.interest_method === "monthly" && loan.emi_is_manual);

  const principal = method === "daily" ? sum([n(transfer) ?? 0, n(fee) ?? 0, n(protection) ?? 0]) : n(transfer) ?? 0;

  const preview = useMemo(() => {
    try {
      const startMonth = method === "daily" ? start : start || defaultMonth;
      const d = deriveLoanTerms({
        method,
        principal,
        months: Number(months),
        startMonth,
        dueDay: Number(dueDay) || 5,
        disbursedOn: withdrawn,
        rate: method === "daily" ? n(annual) : n(monthlyRate),
        emi: method === "daily" || manual ? n(emi) : null,
        totalInterest: method === "daily" ? n(planInterest) : null,
      });
      const sched = buildSchedule(
        {
          principal, months: Number(months), monthlyRatePct: d.monthly_interest_rate, emiOverride: d.emi_is_manual ? d.emi_amount : null,
          method, disbursedOn: withdrawn, dueDay: Number(dueDay) || 5,
        },
        startMonth,
      );
      const total = sum(sched.map((i) => i.amount));
      return { ok: true as const, d, sched, total, interest: total - principal };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }, [method, principal, months, start, defaultMonth, dueDay, withdrawn, annual, monthlyRate, emi, manual, planInterest]);

  return (
    <form action={saveLoan} className="space-y-5">
      {loan && <input type="hidden" name="id" value={loan.id} />}
      <input type="hidden" name="friend_id" value={friendId} />
      <input type="hidden" name="interest_method" value={method} />
      <input type="hidden" name="principal" value={principal || ""} />

      <div className="inline-flex rounded-lg border p-0.5 text-xs">
        {(["daily", "monthly"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMethod(m)}
            className={cn("rounded-md px-3 py-1.5 transition-colors", method === m ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
          >
            {m === "daily" ? "slice borrow" : "Simple monthly %"}
          </button>
        ))}
      </div>

      {method === "daily" ? (
        <>
          <p className="text-xs text-muted-foreground">Copy these from slice&apos;s borrow screen. Interest is charged daily on the full amount financed, like slice does.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Transfer amount (₹)">
              <Input inputMode="decimal" value={transfer} onChange={(e) => setTransfer(e.target.value)} required placeholder="2850" />
            </Field>
            <Field label="Flat fee inc. GST (₹)">
              <Input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="84" />
            </Field>
            <Field label="Loan protection inc. GST (₹)" hint="0 if you removed it">
              <Input inputMode="decimal" value={protection} onChange={(e) => setProtection(e.target.value)} placeholder="33" />
            </Field>
            <Field label="Withdraw date">
              <Input
                name="disbursed_on"
                type="date"
                value={withdrawn}
                onChange={(e) => {
                  setWithdrawn(e.target.value);
                  if (!startTouched && e.target.value) setStart(firstEmiMonth(e.target.value));
                }}
                required
              />
            </Field>
            <Field label="First EMI month" hint="slice: statement on the 27th → due the 5th after">
              <Input name="start_month" type="month" value={start} onChange={(e) => { setStart(e.target.value); setStartTouched(true); }} required />
            </Field>
            <Field label="EMI plan (months)">
              <Input name="months" type="number" min={1} max={120} value={months} onChange={(e) => setMonths(e.target.value)} required />
            </Field>
          </div>

          <div className="rounded-lg border p-4">
            <p className="mb-3 text-xs font-medium">What slice showed you — fill any one</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Plan's total interest (₹)" hint="EMI plans screen, e.g. “₹393 interest”">
                <Input name="total_interest" inputMode="decimal" value={planInterest} onChange={(e) => setPlanInterest(e.target.value)} placeholder="393" />
              </Field>
              <Field label="Exact EMI (₹)" hint="Loan's repayment screen, e.g. 1,477.37 — most precise">
                <Input name="emi_amount" inputMode="decimal" value={emi} onChange={(e) => setEmi(e.target.value)} placeholder="280.50" />
              </Field>
              <Field label="Interest rate (% p.a.)" hint="From the KFS, if you have it">
                <Input name="annual_rate" inputMode="decimal" value={annual} onChange={(e) => setAnnual(e.target.value)} placeholder="23.1" />
              </Field>
            </div>
          </div>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Principal (₹)">
            <Input inputMode="decimal" value={transfer} onChange={(e) => setTransfer(e.target.value)} required placeholder="12000" />
          </Field>
          <Field label="Months">
            <Input name="months" type="number" min={1} max={120} value={months} onChange={(e) => setMonths(e.target.value)} required />
          </Field>
          <Field label="Interest % / month" hint="0 is fine">
            <Input name="monthly_interest_rate" inputMode="decimal" value={monthlyRate} onChange={(e) => setMonthlyRate(e.target.value)} required />
          </Field>
          <Field label="First EMI month">
            <Input name="start_month" type="month" value={start || defaultMonth} onChange={(e) => setStart(e.target.value)} required />
          </Field>
          <div className="flex items-end gap-3 sm:col-span-2">
            <label className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" name="emi_is_manual" checked={manual} onChange={(e) => setManual(e.target.checked)} className="accent-[hsl(var(--primary))]" />
              Override EMI
            </label>
            {manual && <Input name="emi_amount" inputMode="decimal" value={emi} onChange={(e) => setEmi(e.target.value)} placeholder="2150" className="w-28" />}
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="slice due day">
          <Input name="slice_due_day" type="number" min={1} max={28} value={dueDay} onChange={(e) => setDueDay(e.target.value)} required />
        </Field>
        <Field label="Note (optional)" className="sm:col-span-2">
          <Input name="note" defaultValue={loan?.note ?? ""} placeholder="Laptop repair" />
        </Field>
      </div>

      <div className="rounded-lg border border-dashed p-4 text-sm">
        {preview.ok ? (
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <p>
                {method === "daily" && <span className="text-muted-foreground">Financed <span className="num text-foreground">{rupees(principal)}</span> · </span>}
                EMI <span className="num font-semibold text-primary">{rupees(preview.d.emi_amount)}</span>
                <span className="text-muted-foreground"> × {preview.sched.length} from {formatMonth(preview.sched[0].month)}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {method === "daily"
                  ? <>Rate <span className="num text-foreground">{(preview.d.monthly_interest_rate * 12).toFixed(2)}% p.a.</span> · </>
                  : null}
                Total interest <span className="num">{rupees(preview.interest)}</span> · total <span className="num">{rupees(preview.total)}</span>
                {method === "daily" && preview.sched[0].days ? <> · first EMI covers {preview.sched[0].days} days</> : null}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground">{principal > 0 ? preview.error : "Fill in the amounts to see the EMI and rate."}</p>
        )}
      </div>

      <SubmitButton disabled={!preview.ok}>{loan ? "Save loan" : "Add loan"}</SubmitButton>
    </form>
  );
}
