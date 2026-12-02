-- slice borrow charges interest daily (annual rate / 365) on the outstanding principal,
-- for the actual days in each period, starting from the withdrawal day.
alter table public.loans
  add column if not exists interest_method text not null default 'monthly'
    check (interest_method in ('monthly', 'daily')),
  add column if not exists disbursed_on date;

-- More precision: rates solved from a slice EMI are like 1.957417 %/month.
alter table public.loans alter column monthly_interest_rate type numeric(9,6);

alter table public.loans add constraint loans_daily_needs_disbursal
  check (interest_method = 'monthly' or disbursed_on is not null);
