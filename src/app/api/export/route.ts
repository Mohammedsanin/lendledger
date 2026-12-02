import { NextResponse, type NextRequest } from "next/server";
import { getAdmin } from "@/lib/auth";
import { formatMonth, istNow, ymdKey } from "@/lib/dates";
import { loadAll } from "@/lib/data";
import { createServiceClient } from "@/lib/supabase/service";
import { buildViews } from "@/lib/views";

export const dynamic = "force-dynamic";

function csv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@]/.test(s) && typeof v === "string") s = `'${s}`; // spreadsheet formula injection guard
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

/** /api/export?type=payments|loans|schedule[&friend=<id>] */
export async function GET(req: NextRequest) {
  if (!(await getAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const type = req.nextUrl.searchParams.get("type") ?? "payments";
  const friendId = req.nextUrl.searchParams.get("friend");
  const data = await loadAll(createServiceClient());
  const { loans } = buildViews(data, istNow());
  const scoped = loans.filter((l) => !friendId || l.friend.id === friendId);
  let rows: (string | number | null)[][];

  if (type === "loans") {
    rows = [[
      "friend", "phone", "principal", "months", "rate_pct_per_month", "emi", "first_emi_month", "status",
      "months_paid", "months_remaining", "due_this_month", "overdue", "total_paid", "outstanding", "foreclosure_now", "note",
    ]];
    for (const { loan, friend, st } of scoped) {
      rows.push([
        friend.name, friend.phone, loan.principal, loan.months, loan.monthly_interest_rate, st.emi, formatMonth(loan.start_month),
        loan.status, st.monthsPaid, st.monthsRemaining, st.amountDueThisMonth, st.overdue, st.totalPaid, st.totalOutstanding,
        st.foreclosureAmount, loan.note,
      ]);
    }
  } else if (type === "schedule") {
    rows = [["friend", "loan_start", "installment", "month", "emi", "interest", "principal", "balance_after", "paid", "state"]];
    for (const { loan, friend, st } of scoped) {
      for (const i of st.schedule) {
        rows.push([friend.name, formatMonth(loan.start_month), i.index, i.month, i.amount, i.interest, i.principal, i.balanceAfter, i.paid, i.state]);
      }
    }
  } else {
    rows = [["date", "friend", "loan_start", "loan_principal", "amount", "mode", "note"]];
    const byId = new Map(scoped.map((l) => [l.loan.id, l]));
    for (const p of data.payments) {
      const l = byId.get(p.loan_id);
      if (l) rows.push([p.date, l.friend.name, formatMonth(l.loan.start_month), l.loan.principal, p.amount, p.mode, p.note]);
    }
  }

  const who = friendId ? `-${(scoped[0]?.friend.name ?? "friend").toLowerCase().replace(/\W+/g, "-")}` : "";
  return new NextResponse(csv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="lendledger-${type}${who}-${ymdKey(istNow())}.csv"`,
    },
  });
}
