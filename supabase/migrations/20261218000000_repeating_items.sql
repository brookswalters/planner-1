-- Repeating list items: checked off, they come back after N days. Safe to run more than once.
alter table list_items add column if not exists repeat_days int;
alter table list_items drop constraint if exists list_items_repeat_days_range;
alter table list_items add constraint list_items_repeat_days_range check (repeat_days is null or repeat_days between 1 and 365);

-- Bring back repeating items whose time has come (Chicago days). Runs as the caller, so the app
-- only revives its own person's items; the daily cron (service role) does everyone.
-- The planner link is cleared so the old, finished task stays finished.
create or replace function revive_repeating(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  update list_items set
    done = false,
    done_at = null,
    task_id = null,
    notified_at = null,
    remind_at = case
      when remind_at is null or remind_at > now() then remind_at
      else remind_at + make_interval(days => repeat_days * greatest(1, ceil(extract(epoch from (now() - remind_at)) / 86400.0 / repeat_days)::int))
    end
  where repeat_days is not null
    and done
    and (done_at at time zone 'America/Chicago')::date + repeat_days <= p_today;
  get diagnostics n = row_count;
  return n;
end $$;
