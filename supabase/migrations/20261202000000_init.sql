-- LendLedger schema
-- All app access goes through the server with the service-role key (after an admin
-- check), so RLS is enabled with no policies: the anon key can read nothing.

create extension if not exists pgcrypto;

-- ── Friends ──────────────────────────────────────────────────────────────────
create table public.friends (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(trim(name)) > 0),
  phone        text not null check (phone ~ '^\+91[6-9][0-9]{9}$'),
  email        text,
  upi_note     text,
  share_token  text not null unique default encode(gen_random_bytes(18), 'hex'),
  created_at   timestamptz not null default now()
);

-- ── Loans ────────────────────────────────────────────────────────────────────
create table public.loans (
  id                     uuid primary key default gen_random_uuid(),
  friend_id              uuid not null references public.friends(id) on delete cascade,
  principal              numeric(12,2) not null check (principal > 0),
  months                 int not null check (months between 1 and 120),
  monthly_interest_rate  numeric(6,3) not null default 0 check (monthly_interest_rate >= 0),
  emi_amount             numeric(12,2) not null check (emi_amount > 0),
  emi_is_manual          boolean not null default false,
  start_month            date not null check (extract(day from start_month) = 1), -- month of first EMI
  slice_due_day          int not null default 5 check (slice_due_day between 1 and 28),
  status                 text not null default 'active' check (status in ('active', 'closed')),
  closed_at              timestamptz,
  closure_notified       boolean not null default false,
  note                   text,
  created_at             timestamptz not null default now()
);
create index loans_friend_idx on public.loans(friend_id);
create index loans_status_idx on public.loans(status);

-- ── Payments ─────────────────────────────────────────────────────────────────
create table public.payments (
  id          uuid primary key default gen_random_uuid(),
  loan_id     uuid not null references public.loans(id) on delete cascade,
  amount      numeric(12,2) not null check (amount > 0),
  date        date not null default (now() at time zone 'Asia/Kolkata')::date,
  mode        text not null default 'UPI' check (mode in ('UPI', 'cash')),
  note        text,
  created_at  timestamptz not null default now()
);
create index payments_loan_idx on public.payments(loan_id, date);

-- ── Settings (single row) ────────────────────────────────────────────────────
-- Empty template columns fall back to the defaults in src/lib/templates.ts.
create table public.settings (
  id                 int primary key default 1 check (id = 1),
  my_name            text not null default 'Sanin',
  my_upi             text not null default '',
  my_phone           text,
  my_email           text,
  tpl_friendly       text not null default '',
  tpl_firm           text not null default '',
  tpl_summary        text not null default '',
  tpl_closed_friend  text not null default '',
  tpl_closed_me      text not null default '',
  updated_at         timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict do nothing;

-- ── Reminder log (also the dedupe guard for cron) ────────────────────────────
create table public.reminder_log (
  id          uuid primary key default gen_random_uuid(),
  dedupe_key  text not null unique,           -- kind:loan_id|me:period
  kind        text not null check (kind in ('friendly','firm','summary','closed_friend','closed_me')),
  loan_id     uuid references public.loans(id) on delete cascade,
  friend_id   uuid references public.friends(id) on delete cascade,
  period      text not null,
  channel     text not null check (channel in ('whatsapp','email','manual','dry_run')),
  status      text not null check (status in ('sent','failed','manual','dry_run')),
  recipient   text,
  message     text not null,
  link        text,
  error       text,
  created_at  timestamptz not null default now()
);
create index reminder_log_created_idx on public.reminder_log(created_at desc);

-- ── Lock it down ─────────────────────────────────────────────────────────────
alter table public.friends      enable row level security;
alter table public.loans        enable row level security;
alter table public.payments     enable row level security;
alter table public.settings     enable row level security;
alter table public.reminder_log enable row level security;
