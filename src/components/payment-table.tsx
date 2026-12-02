import { Trash2 } from "lucide-react";
import { deletePayment } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { formatDate, formatMonth } from "@/lib/dates";
import { rupees } from "@/lib/money";
import type { Payment } from "@/lib/types";
import type { LoanView } from "@/lib/views";

export function PaymentTable({
  payments,
  loans,
  showFriend = false,
  editable = true,
}: {
  payments: Payment[];
  loans: LoanView[];
  showFriend?: boolean;
  editable?: boolean;
}) {
  if (!payments.length) return <p className="px-5 pb-4 text-sm text-muted-foreground">No payments recorded yet.</p>;
  const byId = new Map(loans.map((l) => [l.loan.id, l]));
  return (
    <Table>
      <THead>
        <TR>
          <TH className="pl-5">Date</TH>
          {showFriend && <TH>Friend</TH>}
          <TH className="hidden sm:table-cell">Loan</TH>
          <TH>Mode</TH>
          <TH className="text-right">Amount</TH>
          <TH className="hidden md:table-cell">Note</TH>
          {editable && <TH className="pr-5" />}
        </TR>
      </THead>
      <TBody>
        {payments.map((p) => {
          const lv = byId.get(p.loan_id);
          return (
            <TR key={p.id}>
              <TD className="num whitespace-nowrap pl-5">{formatDate(p.date)}</TD>
              {showFriend && <TD>{lv?.friend.name}</TD>}
              <TD className="hidden text-muted-foreground sm:table-cell">
                {lv ? `${rupees(lv.loan.principal)} · ${formatMonth(lv.loan.start_month)}` : "—"}
              </TD>
              <TD><Badge>{p.mode}</Badge></TD>
              <TD className="num text-right text-success">{rupees(p.amount)}</TD>
              <TD className="hidden max-w-[220px] truncate text-muted-foreground md:table-cell">{p.note}</TD>
              {editable && (
                <TD className="pr-5 text-right">
                  <form action={deletePayment}>
                    <input type="hidden" name="id" value={p.id} />
                    <SubmitButton variant="ghost" size="icon" pendingText="…" confirm={`Delete this ${rupees(p.amount)} payment?`} aria-label="Delete payment">
                      <Trash2 />
                    </SubmitButton>
                  </form>
                </TD>
              )}
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}
