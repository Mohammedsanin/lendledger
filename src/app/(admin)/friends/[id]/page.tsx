import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ExternalLink, MessageCircle, RefreshCw } from "lucide-react";
import { deleteFriend, rotateShareToken } from "@/app/actions";
import { CopyButton } from "@/components/copy-button";
import { FriendForm } from "@/components/friend-form";
import { LoanForm } from "@/components/loan-form";
import { PaymentTable } from "@/components/payment-table";
import { StatusChip } from "@/components/status-chip";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { addMonths, formatMonth, istNow, monthKey, ymdKey } from "@/lib/dates";
import { rateLabel } from "@/lib/ledger";
import { loadAll } from "@/lib/data";
import { EPS, rupees } from "@/lib/money";
import { loanMessageVars } from "@/lib/reminders";
import { createServiceClient } from "@/lib/supabase/service";
import { friendPageUrl, renderTemplate, waMeLink } from "@/lib/templates";
import { buildViews } from "@/lib/views";

export default async function FriendPage({ params }: { params: { id: string } }) {
  const data = await loadAll(createServiceClient());
  const today = istNow();
  const { friends } = buildViews(data, today);
  const fv = friends.find((f) => f.friend.id === params.id);
  if (!fv) notFound();
  const { friend } = fv;
  const baseUrl = process.env.APP_URL || "http://localhost:3000";
  const link = friendPageUrl(baseUrl, friend.share_token);
  const dueLoan = fv.loans.find((l) => l.st.amountDueThisMonth > EPS);
  const reminder = dueLoan
    ? renderTemplate(data.settings.tpl_friendly, loanMessageVars(friend, dueLoan.loan, dueLoan.st, data.settings, baseUrl, today))
    : null;
  const payments = fv.loans.flatMap((l) => l.payments).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/friends" className="text-xs text-muted-foreground hover:text-foreground">← Friends</Link>
          <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold">
            {friend.name} <StatusChip status={fv.status} />
          </h1>
          <p className="text-sm text-muted-foreground">
            {friend.phone}
            {friend.email && ` · ${friend.email}`}
            {friend.upi_note && ` · ${friend.upi_note}`}
          </p>
        </div>
        {reminder && (
          <Button asChild>
            <a href={waMeLink(friend.phone, reminder)} target="_blank" rel="noreferrer"><MessageCircle /> Send reminder</a>
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Mini label="Lent" value={rupees(fv.lent)} />
        <Mini label="Due this month" value={rupees(fv.dueThisMonth)} tone={fv.status === "overdue" ? "text-destructive" : undefined} />
        <Mini label="Outstanding" value={rupees(fv.outstanding)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Private link</CardTitle>
          <CardDescription>Share with {friend.name.split(" ")[0]} — shows their schedule, payments and a UPI pay button. Anyone with the link can view it.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-3 py-2 text-xs">{link}</code>
          <CopyButton value={link} />
          <Button asChild variant="outline" size="sm"><a href={link} target="_blank" rel="noreferrer"><ExternalLink /> Open</a></Button>
          <form action={rotateShareToken}>
            <input type="hidden" name="id" value={friend.id} />
            <SubmitButton variant="ghost" size="sm" pendingText="…" confirm="Generate a new link? The old one will stop working.">
              <RefreshCw /> New link
            </SubmitButton>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Loans</h2>
        {fv.loans.length === 0 && <p className="text-sm text-muted-foreground">No loans yet.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {fv.loans.map(({ loan, st }) => (
            <Link key={loan.id} href={`/loans/${loan.id}`}>
              <Card className="transition-colors hover:border-primary/40">
                <CardContent className="space-y-3 pt-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="num font-medium">{rupees(loan.principal)} <span className="text-muted-foreground">· {rateLabel(loan)}</span></p>
                      <p className="text-xs text-muted-foreground">from {formatMonth(loan.start_month)}{loan.note && ` · ${loan.note}`}</p>
                    </div>
                    <StatusChip status={st.status} />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary" style={{ width: `${(st.monthsPaid / Math.max(1, st.months)) * 100}%` }} />
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{st.monthsPaid}/{st.months} paid · EMI <span className="num">{rupees(st.emi)}</span></span>
                    <span>Due <span className="num text-foreground">{rupees(st.amountDueThisMonth)}</span></span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>New loan</CardTitle>
          <CardDescription>Use the same terms as the slice EMI you took for this.</CardDescription>
        </CardHeader>
        <CardContent>
          <LoanForm friendId={friend.id} defaultMonth={monthKey(addMonths(today, 1))} today={ymdKey(today)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Payment history</CardTitle>
          <Button asChild variant="outline" size="sm">
            <a href={`/api/export?type=payments&friend=${friend.id}`}><Download /> CSV</a>
          </Button>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <PaymentTable payments={payments} loans={fv.loans} />
        </CardContent>
      </Card>

      <details className="group rounded-xl border bg-card">
        <summary className="cursor-pointer list-none p-5 text-sm font-medium">Edit friend</summary>
        <div className="space-y-6 px-5 pb-5">
          <FriendForm friend={friend} />
          <form action={deleteFriend} className="border-t pt-4">
            <input type="hidden" name="id" value={friend.id} />
            <SubmitButton variant="destructive" size="sm" confirm={`Delete ${friend.name} and ALL their loans and payments?`}>
              Delete friend
            </SubmitButton>
          </form>
        </div>
      </details>
    </>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`num mt-1 text-xl font-semibold ${tone ?? ""}`}>{value}</p>
      </CardContent>
    </Card>
  );
}
