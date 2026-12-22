-- Bills that vary: a low and a high on a bill (a card payment, utilities), so the forecast can plan for it
-- before the real amount is known. Each forecast payment carries the range and is marked an estimate
-- until you enter what it came to. Money settings say which end to plan for. Owner-only. Safe to run twice.

alter table money_recurring add column if not exists amount_low numeric(10,2);
alter table money_recurring add column if not exists amount_high numeric(10,2);
alter table money_entries add column if not exists amount_low numeric(10,2);
alter table money_entries add column if not exists amount_high numeric(10,2);
alter table money_entries add column if not exists estimated boolean not null default false;
alter table money_settings add column if not exists varies_plan text not null default 'high';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'money_recurring_range_ok') then
    alter table money_recurring add constraint money_recurring_range_ok check (
      (amount_low is null and amount_high is null)
      or (amount_high is not null and amount_high between 0 and 1000000 and coalesce(amount_low, 0) between 0 and amount_high));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'money_entries_range_ok') then
    alter table money_entries add constraint money_entries_range_ok check (
      (amount_low is null and amount_high is null)
      or (amount_high is not null and amount_high between 0 and 1000000 and coalesce(amount_low, 0) between 0 and amount_high));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'money_settings_varies_plan_ok') then
    alter table money_settings add constraint money_settings_varies_plan_ok check (varies_plan in ('low', 'mid', 'high'));
  end if;
end $$;

-- "Pay ..." tasks for an estimate say the range ("about $200–$450") instead of one number.
create or replace function money_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare r record; n int := 0; k int := 0; amt text;
begin
  for r in
    select e.*, coalesce(mr.autopay, false) as autopay
    from money_entries e left join money_recurring mr on mr.id = e.recurring_id
    where e.kind in ('bill','card') and not e.done and not e.settled
      and e.on_date - p_today <= 3 and e.on_date >= p_today - 7
      and not exists (select 1 from tasks t where t.money_entry_id = e.id)
  loop
    continue when r.autopay;
    amt := case
      when r.estimated and r.amount_high is not null then
        'about $' || trim(to_char(coalesce(r.amount_low, 0), 'FM999,999,990')) || '–$' || trim(to_char(r.amount_high, 'FM999,999,990'))
      when r.amount = 0 then 'amount?'
      else '$' || trim(to_char(abs(r.amount), 'FM999,999,990.00')) end;
    insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, money_entry_id)
    values (r.user_id, left('Pay ' || r.name || ' (' || amt || ')', 200), 'money', p_today,
            case when r.on_date <= p_today then 1 else 2 end, 10, 'money', r.id);
    n := n + 1;
  end loop;

  if extract(dow from p_today) = 0 then
    insert into tasks (user_id, title, area, plan_date, priority, duration_min, source)
    select s.user_id, '5 min: review spending + update balances', 'money', p_today, 2, 5, 'money'
    from money_settings s
    where s.set_up_at is not null
      and not exists (select 1 from tasks t where t.user_id = s.user_id and t.source = 'money'
                      and t.plan_date = p_today and t.title = '5 min: review spending + update balances');
    get diagnostics k = row_count;
    n := n + k;
  end if;
  return n;
end $$;

notify pgrst, 'reload schema';
