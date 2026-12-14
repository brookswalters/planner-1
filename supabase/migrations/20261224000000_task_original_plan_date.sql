-- Weekly review: remember the day a task was first planned for, so a task that rolled into
-- the next week still counts as planned (and not done) in the week it was first meant for.
-- Rollover only touches plan_date, never this column. Safe to run more than once.

alter table tasks add column if not exists original_plan_date date;

-- Set on insert from plan_date, and the first time a Someday task gets a day. Never changed after.
-- A trigger covers every way a task is made (app, brain dump, lists, Hank, People).
create or replace function set_original_plan_date() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.original_plan_date = coalesce(old.original_plan_date, new.original_plan_date, new.plan_date);
  else
    new.original_plan_date = coalesce(new.original_plan_date, new.plan_date);
  end if;
  return new;
end $$;

drop trigger if exists tasks_original_plan_date on tasks;
create trigger tasks_original_plan_date before insert or update on tasks
  for each row execute function set_original_plan_date();

-- Backfill tasks made before this column existed. Rollover and "push to tomorrow" each moved the
-- task a day and bumped rollover_count, so plan_date - rollover_count is the best guess for the
-- first day; never earlier than the day it was created.
update tasks
   set original_plan_date = case
         when created_at is null then plan_date - rollover_count
         else least(plan_date, greatest(plan_date - rollover_count, (created_at at time zone 'America/Chicago')::date))
       end
 where original_plan_date is null
   and plan_date is not null;

create index if not exists tasks_user_original_plan_date_idx on tasks (user_id, original_plan_date);
