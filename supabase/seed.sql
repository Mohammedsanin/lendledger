-- Sample data: 3 friends, dates relative to the current month (IST) so the
-- dashboard always shows one of each status.
--   Rahul — ₹12,000 @ 2%/mo × 6, started 2 months ago, on track       → Due
--   Priya — ₹20,000 @ 0%  × 10, started 4 months ago, short ₹1,000+   → Overdue
--   Arjun — ₹6,000 @ 1.5%/mo × 3, started this month, already paid   → Paid
-- Phone numbers are fake. Replace before sending real reminders!

do $$
declare
  this_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata'))::date;
  f_rahul uuid; f_priya uuid; f_arjun uuid;
  l_rahul uuid; l_priya uuid; l_arjun uuid;
begin
  insert into friends (name, phone, email, upi_note)
    values ('Rahul Menon', '+919876543210', 'rahul@example.com', 'Usually pays via PhonePe')
    returning id into f_rahul;
  insert into friends (name, phone, email, upi_note)
    values ('Priya Nair', '+919812345678', null, 'GPay')
    returning id into f_priya;
  insert into friends (name, phone, email, upi_note)
    values ('Arjun Das', '+919900112233', 'arjun@example.com', null)
    returning id into f_arjun;

  insert into loans (friend_id, principal, months, monthly_interest_rate, emi_amount, start_month, note)
    values (f_rahul, 12000, 6, 2, 2142.31, (this_month - interval '2 months')::date, 'Laptop repair')
    returning id into l_rahul;
  insert into loans (friend_id, principal, months, monthly_interest_rate, emi_amount, start_month, note)
    values (f_priya, 20000, 10, 0, 2000, (this_month - interval '4 months')::date, 'Rent deposit')
    returning id into l_priya;
  insert into loans (friend_id, principal, months, monthly_interest_rate, emi_amount, start_month, note)
    values (f_arjun, 6000, 3, 1.5, 2060.30, this_month, 'Trip')
    returning id into l_arjun;

  insert into payments (loan_id, amount, date, mode, note) values
    (l_rahul, 2142.31, (this_month - interval '2 months' + interval '2 days')::date, 'UPI', null),
    (l_rahul, 2142.31, (this_month - interval '1 month'  + interval '3 days')::date, 'UPI', null),
    (l_priya, 2000,    (this_month - interval '4 months' + interval '1 day')::date,  'UPI', null),
    (l_priya, 2000,    (this_month - interval '3 months' + interval '2 days')::date, 'cash', 'Paid at office'),
    (l_priya, 2000,    (this_month - interval '2 months' + interval '3 days')::date, 'UPI', null),
    (l_priya, 1000,    (this_month - interval '1 month'  + interval '4 days')::date, 'UPI', 'Partial, rest next week'),
    (l_arjun, 2060.30, this_month, 'UPI', 'Paid early');

  update settings set my_name = 'Sanin' where id = 1;
end $$;
