import { notFound } from "next/navigation";
import { StatusChip } from "@/components/status-chip";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { formatDate, formatMonth, istNow, monthKey, ordinal } from "@/lib/dates";
import { normLoan, normPayment, settingsWithDefaults } from "@/lib/data";
import { computeLoanState } from "@/lib/ledger";
import { EPS, rupees } from "@/lib/money";
import { createServiceClient } from "@/lib/supabase/service";
import { upiLink } from "@/lib/templates";
import type { Friend } from "@/lib/types";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your schedule", robots: { index: false, follow: false } };

export default async function FriendView({ params }: { params: { token: string } }) {
  if (!/^[a-f0-9]{16,64}$/i.test(params.token)) notFound();
  const db = createServiceClient();
  // One round trip: friend + loans + payments embedded, settings in parallel.
  type Row = Pick<Friend, "id" | "name"> & { loans: (Record<string, unknown> & { payments: Record<string, unknown>[] })[] };
  const [{ data: friend }, { data: settingsRow }] = await Promise.all([
    db.from("friends").select("id,name,loans(*,payments(*))").eq("share_token", params.token).maybeSingle<Row>(),
    db.from("settings").select("my_name,my_upi").eq("id", 1).maybeSingle(),
  ]);
  if (!friend) notFound();

  const loans = friend.loans.map(normLoan).sort((a, b) => a.start_month.localeCompare(b.start_month));
  const payments = friend.loans
    .flatMap((l) => l.payments.map(normPayment))
    .sort((a, b) => b.date.localeCompare(a.date));
  const me = settingsWithDefaults(settingsRow);
  const today = istNow();
  const thisMonth = monthKey(today);

  const views = loans.map((loan) => {
    const ps = payments.filter((p) => p.loan_id === loan.id);
    return { loan, payments: ps, st: computeLoanState(loan, ps, today) };
  });
  const totalDue = views.reduce((a, v) => a + v.st.amountDueThisMonth, 0);
  const first = friend.name.split(" ")[0];

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-8">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">LendLedger · from {me.my_name}</p>
        <h1 className="text-2xl font-semibold">Hi {first} 👋</h1>
        <p className="text-sm text-muted-foreground">
          {totalDue > EPS ? <>You have <span className="num text-foreground">{rupees(totalDue)}</span> due this month.</> : "You're all caught up. Thank you!"}
        </p>
      </header>

      {views.length === 0 && <p className="text-sm text-muted-foreground">Nothing here yet.</p>}

      {views.map(({ loan, st, payments: ps }) => {
        const dueLink = upiLink({ upi: me.my_upi, name: me.my_name, amount: st.amountDueThisMonth });
        const closeLink = upiLink({ upi: me.my_upi, name: me.my_name, amount: st.foreclosureAmount, note: "LendLedger close" });
        return (
          <Card key={loan.id}>
            <CardHeader className="flex-row items-start justify-between gap-2">
              <div className="space-y-1">
                <CardTitle className="num">{rupees(loan.principal)} from {formatMonth(loan.start_month)}</CardTitle>
                <CardDescription>
                  {st.months} months · EMI {rupees(st.emi)} · pay by the {ordinal(st.payByDay)} of each month
                </CardDescription>
              </div>
              <StatusChip status={st.status} />
            </CardHeader>
            <CardContent className="space-y-5">
              {loan.status === "active" && !st.settled && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border bg-background p-4">
                    <p className="text-xs text-muted-foreground">Due this month {st.currentIndex > 0 && `(month ${st.currentIndex} of ${st.months})`}</p>
                    <p className={cn("num mt-1 text-2xl font-semibold", st.status === "overdue" && "text-destructive")}>{rupees(st.amountDueThisMonth)}</p>
                    {st.overdue > EPS && <p className="text-[11px] text-destructive">incl. {rupees(st.overdue)} overdue</p>}
                    <p className="mt-1 text-[11px] text-muted-foreground">Remaining after this: {rupees(st.remainingAfterThisMonth)}</p>
                    {st.amountDueThisMonth > EPS && (
                      <a href={dueLink} className="mt-3 flex h-12 items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground hover:bg-primary/90">
                        Pay {rupees(st.amountDueThisMonth)} via UPI
                      </a>
                    )}
                  </div>
                  <div className="rounded-lg border border-dashed p-4">
                    <p className="text-xs text-muted-foreground">Close it fully today</p>
                    <p className="num mt-1 text-2xl font-semibold text-primary">{rupees(st.foreclosureAmount)}</p>
                    {st.totalOutstanding - st.foreclosureAmount > 1 && (
                      <p className="text-[11px] text-muted-foreground">saves {rupees(st.totalOutstanding - st.foreclosureAmount)} in interest</p>
                    )}
                    <a href={closeLink} className="mt-3 flex h-12 items-center justify-center rounded-full border border-primary/40 text-sm font-medium text-primary hover:bg-primary/10">
                      Pay {rupees(st.foreclosureAmount)} & close
                    </a>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Schedule</p>
                <div className="divide-y rounded-lg border">
                  {st.schedule.map((i) => (
                    <div key={i.index} className={cn("flex items-center justify-between px-3 py-2 text-sm", i.month === thisMonth && "bg-primary/5")}>
                      <span><span className="mr-2 text-muted-foreground">{i.index}.</span>{formatMonth(i.month)}</span>
                      <span className="flex items-center gap-3">
                        <span className="num">{rupees(i.amount)}</span>
                        {i.state === "paid" ? <Badge tone="success">Paid</Badge> : i.state === "partial" ? <Badge tone="warning">{rupees(i.paid)} paid</Badge> : <Badge>—</Badge>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {ps.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Your payments</p>
                  {ps.map((p) => (
                    <div key={p.id} className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{formatDate(p.date)} · {p.mode}</span>
                      <span className="num text-success">{rupees(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {me.my_upi && (
        <p className="text-center text-xs text-muted-foreground">
          On a computer? Pay to UPI ID <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">{me.my_upi}</code> and add &quot;LendLedger&quot; as the note.
        </p>
      )}
    </main>
  );
}
