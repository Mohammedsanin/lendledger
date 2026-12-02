export type LoanStatus = "active" | "closed";
export type PaymentMode = "UPI" | "cash";

export interface Friend {
  id: string;
  name: string;
  phone: string; // +91XXXXXXXXXX
  email: string | null;
  upi_note: string | null;
  share_token: string;
  created_at?: string;
}

export interface Loan {
  id: string;
  friend_id: string;
  principal: number;
  months: number;
  monthly_interest_rate: number; // percent per month (annual / 12), e.g. 1.957417
  emi_amount: number;
  emi_is_manual: boolean;
  /** "daily" = slice borrow method (actual days, from disbursed_on). */
  interest_method: "monthly" | "daily";
  disbursed_on: string | null; // YYYY-MM-DD
  start_month: string; // YYYY-MM-01 — month of the first EMI
  slice_due_day: number;
  status: LoanStatus;
  closed_at: string | null;
  closure_notified: boolean;
  note: string | null;
  created_at?: string;
}

export interface Payment {
  id: string;
  loan_id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  mode: PaymentMode;
  note: string | null;
  created_at?: string;
}

export interface Settings {
  id: number;
  my_name: string;
  my_upi: string;
  my_phone: string | null;
  my_email: string | null;
  tpl_friendly: string;
  tpl_firm: string;
  tpl_summary: string;
  tpl_closed_friend: string;
  tpl_closed_me: string;
}

export type ReminderKind = "friendly" | "firm" | "summary" | "closed_friend" | "closed_me";
export type Channel = "whatsapp" | "email" | "manual" | "dry_run";

export interface ReminderLog {
  id: string;
  dedupe_key: string;
  kind: ReminderKind;
  loan_id: string | null;
  friend_id: string | null;
  period: string;
  channel: Channel;
  status: "sent" | "failed" | "manual" | "dry_run";
  recipient: string | null;
  message: string;
  link: string | null;
  error: string | null;
  created_at: string;
}
