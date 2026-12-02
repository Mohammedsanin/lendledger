import type { YMD } from "./dates";
import { combineStatus, computeLoanState, type FriendStatus, type LoanState } from "./ledger";
import { sum } from "./money";
import type { Friend, Loan, Payment } from "./types";

export interface LoanView {
  loan: Loan;
  friend: Friend;
  payments: Payment[];
  st: LoanState;
}

export interface FriendView {
  friend: Friend;
  loans: LoanView[];
  status: FriendStatus;
  dueThisMonth: number;
  outstanding: number;
  lent: number;
}

export function buildViews(data: { friends: Friend[]; loans: Loan[]; payments: Payment[] }, today: YMD) {
  const fById = new Map(data.friends.map((f) => [f.id, f]));
  const loans: LoanView[] = data.loans
    .filter((l) => fById.has(l.friend_id))
    .map((loan) => {
      const payments = data.payments.filter((p) => p.loan_id === loan.id);
      return { loan, friend: fById.get(loan.friend_id)!, payments, st: computeLoanState(loan, payments, today) };
    });

  const friends: FriendView[] = data.friends.map((friend) => {
    const ls = loans.filter((l) => l.friend.id === friend.id);
    return {
      friend,
      loans: ls,
      status: ls.length ? combineStatus(ls.map((l) => l.st.status)) : "closed",
      dueThisMonth: sum(ls.map((l) => l.st.amountDueThisMonth)),
      outstanding: sum(ls.map((l) => l.st.totalOutstanding)),
      lent: sum(ls.map((l) => l.loan.principal)),
    };
  });

  const active = loans.filter((l) => l.loan.status === "active");
  const totals = {
    lent: sum(loans.map((l) => l.loan.principal)),
    outstanding: sum(loans.map((l) => l.st.totalOutstanding)),
    /** What you pay slice this month across active loans. */
    sliceThisMonth: sum(active.map((l) => l.st.currentInstallment)),
    /** What friends owe you this month (incl. carried-forward overdue). */
    owedThisMonth: sum(active.map((l) => l.st.amountDueThisMonth)),
    /** Unpaid part of this month's slice EMIs = what you'd top up yourself. */
    gap: sum(active.map((l) => Math.min(l.st.amountDueThisMonth, l.st.currentInstallment))),
  };

  return { loans, friends, totals };
}
