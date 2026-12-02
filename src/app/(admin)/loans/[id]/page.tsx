import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteLoan, forecloseLoan, recordPayment, setLoanStatus } from "@/app/actions";
import { LoanForm } from "@/components/loan-form";
import { PaymentTable } from "@/components/payment-table";
import { StatusChip } from "@/components/status-chip";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Select, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { formatDate, formatMonth, istNow, monthKey, ordinal, ymdKey } from "@/lib/dates";
import { rateLabel } from "@/lib/ledger";
import { loadAll } from "@/lib/data";
import { EPS, rupees } from "@/lib/money";
import { createServiceClient } from "@/lib/supabase/service";
import { cn } from "@/lib/utils";
import { buildViews } from "@/lib/views";

export default async function LoanPage({ params }: { params: { id: string } }) {
  const data = await loadAll(createServiceClient());
  const today = istNow();
  const { loans } = buildViews(data, today);
  const lv = loans.find((l) => l.loan.id === params.id);
  if (!lv) notFound();
  const { loan, friend, st, payments } = lv;
  const active = loan.status === "active";
  const thisMonth = monthKey(today);

  return (
    <>
      <div>
        <Link href={`/friends/${friend.id}`} className="text-xs text-muted-foreground hover:text-foreground">← {friend.name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-3 text-2xl font-semibold">
          <span className="num">{rupees(loan.principal)}</span>
          <span className="text-base font-normal text-muted-foreground">from {formatMonth(loan.start_month)}</span>
          <StatusChip status={st.status} />
        </h1>
        <p className="text-sm text-muted-foreground">
          {loan.months} months · {rateLabel(loan)} · EMI {rupees(st.emi)}{loan.disbursed_on && ` · withdrawn ${formatDate(loan.disbursed_on)}`} · slice due on the {ordinal(loan.slice_due_day)}
          {loan.note && ` · ${loan.note}`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border md:grid-cols-5">
        <Kpi label="Due this month" value={rupees(st.amountDueThisMonth)} sub={st.overdue > EPS ? `incl. ${rupees(st.overdue)} overdue` : undefined} tone={st.status === "overdue" ? "text-destructive" : undefined} />
        <Kpi label="Months paid" value={`${st.monthsPaid} / ${st.months}`} sub={`${st.monthsRemaining} remaining`} />
        <Kpi label="Outstanding" value={rupees(st.totalOutstanding)} sub={`principal left ${rupees(st.principalRemaining)}`} />
        <Kpi label="Foreclose now" value={rupees(st.foreclosureAmount)} sub={st.foreclosureAmount > 0 ? `saves ${rupees(st.totalOutstanding - st.foreclosureAmount)}` : undefined} tone="text-primary" />
        <Kpi label="Total paid" value={rupees(st.totalPaid)} sub={st.credit > 0 ? `${rupees(st.credit)} extra` : undefined} />
      </div>

      {active && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle>Record a payment</CardTitle>
              <CardDescription>Partial payments are fine — they carry forward automatically.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={recordPayment} className="grid gap-3 sm:grid-cols-4">
                <input type="hidden" name="loan_id" value={loan.id} />
                <Field label="Amount (₹)">
                  <Input name="amount" inputMode="decimal" defaultValue={st.amountDueThisMonth || st.emi} required />
                </Field>
                <Field label="Date">
                  <Input name="date" type="date" defaultValue={ymdKey(today)} required />
                </Field>
                <Field label="Mode">
                  <Select name="mode" defaultValue="UPI">
                    <option value="UPI">UPI</option>
                    <option value="cash">Cash</option>
                  </Select>
                </Field>
                <Field label="Note">
                  <Input name="note" placeholder="optional" />
                </Field>
                <div className="sm:col-span-4">
                  <SubmitButton>Record payment</SubmitButton>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="border-primary/25">
            <CardHeader>
              <CardTitle>Close it fully</CardTitle>
              <CardDescription>Remaining principal + this month&apos;s interest.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={forecloseLoan} className="space-y-3">
                <input type="hidden" name="id" value={loan.id} />
                <input type="hidden" name="date" value={ymdKey(today)} />
                <p className="num text-2xl font-semibold text-primary">{rupees(st.foreclosureAmount)}</p>
                <Select name="mode" defaultValue="UPI">
                  <option value="UPI">Received via UPI</option>
                  <option value="cash">Received in cash</option>
                </Select>
                <SubmitButton variant="outline" className="w-full" confirm={`Record ${rupees(st.foreclosureAmount)} and close this loan?`}>
                  Mark foreclosed
                </SubmitButton>
                <p className="text-[11px] text-muted-foreground">A &quot;Loan closed 🎉&quot; message goes out with the next morning run.</p>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Schedule</CardTitle>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <Table>
            <THead>
              <TR>
                <TH className="pl-5">#</TH>
                <TH>Month</TH>
                <TH className="text-right">EMI</TH>
                <TH className="hidden text-right sm:table-cell">Interest</TH>
                <TH className="hidden text-right sm:table-cell">Principal</TH>
                <TH className="hidden text-right md:table-cell">Balance</TH>
                <TH className="text-right">Paid</TH>
                <TH className="pr-5">State</TH>
              </TR>
            </THead>
            <TBody>
              {st.schedule.map((i) => (
                <TR key={i.index} className={cn(i.month === thisMonth && "bg-primary/5")}>
                  <TD className="pl-5 text-muted-foreground">{i.index}</TD>
                  <TD>{formatMonth(i.month)}{i.month === thisMonth && <span className="ml-2 text-[10px] text-primary">this month</span>}</TD>
                  <TD className="num text-right">{rupees(i.amount)}</TD>
                  <TD className="num hidden text-right text-muted-foreground sm:table-cell">{rupees(i.interest)}</TD>
                  <TD className="num hidden text-right text-muted-foreground sm:table-cell">{rupees(i.principal)}</TD>
                  <TD className="num hidden text-right text-muted-foreground md:table-cell">{rupees(i.balanceAfter)}</TD>
                  <TD className="num text-right">{i.paid > 0 ? rupees(i.paid) : "—"}</TD>
                  <TD className="pr-5">
                    {i.state === "paid" ? <Badge tone="success">Paid</Badge>
                      : i.state === "partial" ? <Badge tone="warning">Partial</Badge>
                      : i.month < thisMonth || (i.month === thisMonth && today.d > st.payByDay) ? <Badge tone="danger">Unpaid</Badge>
                      : <Badge>Upcoming</Badge>}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Payments</CardTitle></CardHeader>
        <CardContent className="px-0 pb-2">
          <PaymentTable payments={payments} loans={[lv]} />
        </CardContent>
      </Card>

      <details className="rounded-xl border bg-card">
        <summary className="cursor-pointer list-none p-5 text-sm font-medium">Edit loan</summary>
        <div className="space-y-6 px-5 pb-5">
          <LoanForm friendId={friend.id} loan={loan} defaultMonth={loan.start_month.slice(0, 7)} today={ymdKey(today)} />
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <form action={setLoanStatus}>
              <input type="hidden" name="id" value={loan.id} />
              <input type="hidden" name="status" value={active ? "closed" : "active"} />
              {active && <input type="hidden" name="silent" value="on" />}
              <SubmitButton variant="outline" size="sm" confirm={active ? "Close without recording a payment? No message will be sent." : undefined}>
                {active ? "Close silently" : "Reopen loan"}
              </SubmitButton>
            </form>
            <form action={deleteLoan}>
              <input type="hidden" name="id" value={loan.id} />
              <SubmitButton variant="destructive" size="sm" confirm="Delete this loan and all its payments?">Delete loan</SubmitButton>
            </form>
          </div>
        </div>
      </details>
    </>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="bg-card p-4">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("num mt-1 text-lg font-semibold", tone)}>{value}</p>
      {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}
