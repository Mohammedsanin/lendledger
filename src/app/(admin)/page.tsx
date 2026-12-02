import Link from "next/link";
import { ArrowUpRight, MessageCircle, Plus } from "lucide-react";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { dueDateIn, formatDate, formatDayMonth, formatMonth, istNow, monthKey } from "@/lib/dates";
import { loadAll, loadReminderLog } from "@/lib/data";
import { EPS, rupees } from "@/lib/money";
import { loanMessageVars } from "@/lib/reminders";
import { createServiceClient } from "@/lib/supabase/service";
import { renderTemplate, waMeLink } from "@/lib/templates";
import { cn } from "@/lib/utils";
import { buildViews } from "@/lib/views";

export default async function Dashboard() {
  const db = createServiceClient();
  const today = istNow();
  const [data, log] = await Promise.all([loadAll(db), loadReminderLog(db, 30)]);
  const { friends, loans, totals } = buildViews(data, today);
  const dueDate = formatDayMonth(dueDateIn(today, 5));
  const covered = totals.sliceThisMonth - totals.gap;
  const pct = totals.sliceThisMonth > 0 ? Math.round((covered / totals.sliceThisMonth) * 100) : 100;
  const manual = log.filter((l) => l.status === "manual" && l.link && l.period.startsWith(monthKey(today)));
  const recent = data.payments.slice(0, 6);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{formatMonth(monthKey(today))}</p>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
        </div>
        <Button asChild size="sm">
          <Link href="/friends#new"><Plus /> Add friend</Link>
        </Button>
      </div>

      {/* The key comparison */}
      <Card className="overflow-hidden">
        <div className="grid gap-px bg-border sm:grid-cols-3">
          <Stat label={`You pay slice on ${dueDate}`} value={rupees(totals.sliceThisMonth)} />
          <Stat label="Friends owe you this month" value={rupees(totals.owedThisMonth)} hint="incl. anything overdue" />
          <Stat
            label="Gap — you top up"
            value={rupees(totals.gap)}
            className={totals.gap > EPS ? "text-destructive" : "text-success"}
            hint={totals.gap > EPS ? "unpaid part of this month's EMIs" : "fully covered 🎉"}
          />
        </div>
        <div className="bg-card px-5 pb-4 pt-3">
          <div className="mb-1.5 flex justify-between text-[11px] text-muted-foreground">
            <span>Covered by friends</span>
            <span className="num">{pct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-destructive/25">
            <div className="h-full rounded-full bg-success transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardDescription>Total lent</CardDescription></CardHeader>
          <CardContent className="num text-xl font-semibold">{rupees(totals.lent)}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardDescription>Total outstanding</CardDescription></CardHeader>
          <CardContent className="num text-xl font-semibold">{rupees(totals.outstanding)}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Friends</CardTitle>
          <CardDescription>Status for {formatMonth(monthKey(today))} · friends pay by the 4th</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          {friends.length === 0 ? (
            <p className="px-5 pb-4 text-sm text-muted-foreground">No friends yet. Add one to get started.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH className="pl-5">Friend</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Due this month</TH>
                  <TH className="hidden text-right sm:table-cell">Outstanding</TH>
                  <TH className="pr-5 text-right">Remind</TH>
                </TR>
              </THead>
              <TBody>
                {friends.map((f) => {
                  const lv = f.loans.find((l) => l.st.amountDueThisMonth > EPS);
                  const msg = lv && renderTemplate(data.settings.tpl_friendly, loanMessageVars(f.friend, lv.loan, lv.st, data.settings, process.env.APP_URL || "", today));
                  return (
                    <TR key={f.friend.id}>
                      <TD className="pl-5">
                        <Link href={`/friends/${f.friend.id}`} className="font-medium hover:underline">{f.friend.name}</Link>
                        <div className="text-[11px] text-muted-foreground">{f.loans.filter((l) => l.loan.status === "active").length} active loan(s)</div>
                      </TD>
                      <TD><StatusChip status={f.status} /></TD>
                      <TD className={cn("num text-right", f.status === "overdue" && "text-destructive")}>{rupees(f.dueThisMonth)}</TD>
                      <TD className="num hidden text-right text-muted-foreground sm:table-cell">{rupees(f.outstanding)}</TD>
                      <TD className="pr-5 text-right">
                        {msg ? (
                          <Button asChild variant="ghost" size="icon" title="Send on WhatsApp">
                            <a href={waMeLink(f.friend.phone, msg)} target="_blank" rel="noreferrer"><MessageCircle /></a>
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {manual.length > 0 && (
        <Card className="border-warning/30">
          <CardHeader>
            <CardTitle>Waiting for you to send</CardTitle>
            <CardDescription>No WhatsApp/email API configured — tap to send these yourself.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {manual.map((m) => (
              <a key={m.id} href={m.link!} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-md border px-3 py-2 text-sm hover:bg-accent">
                <span><span className="text-muted-foreground">{m.kind.replace("_", " ")} →</span> {m.recipient}</span>
                <ArrowUpRight className="size-4 text-muted-foreground" />
              </a>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Recent payments</CardTitle>
          <Link href="/history" className="text-xs text-muted-foreground hover:text-foreground">View all →</Link>
        </CardHeader>
        <CardContent className="space-y-1">
          {recent.length === 0 && <p className="text-sm text-muted-foreground">No payments yet.</p>}
          {recent.map((p) => {
            const lv = loans.find((l) => l.loan.id === p.loan_id);
            return (
              <div key={p.id} className="flex items-center justify-between py-1.5 text-sm">
                <span>
                  {lv?.friend.name} <span className="text-muted-foreground">· {formatDate(p.date)} · {p.mode}</span>
                </span>
                <span className="num text-success">+{rupees(p.amount)}</span>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </>
  );
}

function Stat({ label, value, hint, className }: { label: string; value: string; hint?: string; className?: string }) {
  return (
    <div className="bg-card p-5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("num mt-1.5 text-2xl font-semibold", className)}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
