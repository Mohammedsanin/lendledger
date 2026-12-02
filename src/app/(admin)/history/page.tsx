import Link from "next/link";
import { Download } from "lucide-react";
import { PaymentTable } from "@/components/payment-table";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { istNow } from "@/lib/dates";
import { loadAll, loadReminderLog } from "@/lib/data";
import { rupees, sum } from "@/lib/money";
import { createServiceClient } from "@/lib/supabase/service";
import { cn } from "@/lib/utils";
import { buildViews } from "@/lib/views";

export const metadata = { title: "History" };

export default async function HistoryPage({ searchParams }: { searchParams: { friend?: string } }) {
  const db = createServiceClient();
  const [data, log] = await Promise.all([loadAll(db), loadReminderLog(db, 40)]);
  const { loans } = buildViews(data, istNow());
  const fid = searchParams.friend;
  const loanIds = new Set(loans.filter((l) => !fid || l.friend.id === fid).map((l) => l.loan.id));
  const payments = data.payments.filter((p) => loanIds.has(p.loan_id));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">History</h1>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={`/api/export?type=payments${fid ? `&friend=${fid}` : ""}`}><Download /> Payments CSV</a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/api/export?type=loans"><Download /> Loans CSV</a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/api/export?type=schedule"><Download /> Schedule CSV</a>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Chip href="/history" active={!fid}>Everyone</Chip>
        {data.friends.map((f) => (
          <Chip key={f.id} href={`/history?friend=${f.id}`} active={fid === f.id}>{f.name}</Chip>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payments</CardTitle>
          <CardDescription>{payments.length} payments · {rupees(sum(payments.map((p) => p.amount)))} received</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <PaymentTable payments={payments} loans={loans} showFriend />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reminder log</CardTitle>
          <CardDescription>Last 40 messages from the cron job</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {log.length === 0 && <p className="text-sm text-muted-foreground">Nothing sent yet.</p>}
          {log.map((l) => (
            <details key={l.id} className="rounded-md border px-3 py-2 text-sm">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
                <Badge tone={l.status === "sent" ? "success" : l.status === "failed" ? "danger" : "warning"}>{l.status}</Badge>
                <span>{l.kind.replace("_", " ")}</span>
                <span className="text-muted-foreground">→ {l.recipient} · {l.channel}</span>
                <span className="ml-auto text-xs text-muted-foreground">{new Date(l.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</span>
              </summary>
              <pre className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{l.message}</pre>
              {l.error && <p className="mt-1 text-xs text-destructive">{l.error}</p>}
              {l.link && <a href={l.link} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-primary hover:underline">Send via wa.me →</a>}
            </details>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className={cn("rounded-full border px-3 py-1 text-xs transition-colors", active ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>
      {children}
    </Link>
  );
}
