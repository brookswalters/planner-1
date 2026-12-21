-- Money: unusual-charge alerts, the import reminder, and yearly bills. Safe to run more than once.

-- Charges worth a look ("higher" than usual, a possible "double" charge, a big "new" merchant),
-- and whether you've said it looks right.
alter table transactions add column if not exists alert text;
alter table transactions add column if not exists alert_ok boolean not null default false;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'transactions_alert_check' and conrelid = 'transactions'::regclass) then
    alter table transactions add constraint transactions_alert_check check (alert in ('higher', 'double', 'new'));
  end if;
end $$;
create index if not exists transactions_alert_idx on transactions (user_id, posted_on) where alert is not null and not alert_ok;

-- The weekly "time to import from Rocket Money" reminder.
alter table money_settings add column if not exists import_remind boolean not null default true;
alter table money_settings add column if not exists import_nudged_on date;
-- The last import, remembered: when, how many rows it added, and the newest transaction in it.
alter table money_settings add column if not exists last_import_at timestamptz;
alter table money_settings add column if not exists last_import_rows int;
alter table money_settings add column if not exists last_import_through date;

-- Yearly bills (anchor = a date it's due; it repeats every year on that month and day).
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'money_recurring'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%freq%'
      and pg_get_constraintdef(oid) not like '%yearly%'
  loop
    execute format('alter table money_recurring drop constraint %I', c);
  end loop;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'money_recurring'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%yearly%'
  ) then
    alter table money_recurring add constraint money_recurring_freq_check check (freq in ('monthly', 'biweekly', 'yearly'));
  end if;
end $$;

notify pgrst, 'reload schema';
