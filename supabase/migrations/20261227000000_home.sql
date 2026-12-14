-- Phase 3 (6C4): Home. Upkeep (furnace filter, detectors, gutters...) and a cleaning schedule, both
-- recurring items that turn into tasks in a new "home" area when they come due. Cleaning is spread so
-- a day holds about 20 minutes of it (daily habits aside), weekly jobs keep their weekday, and a
-- roommate's turn shows on your own list as "<name>'s turn". Owner-only. Safe to run more than once.

-- New task area. (Added on its own: Postgres won't use a new enum value in the same transaction,
-- and nothing below uses it until a function runs later.)
alter type area add value if not exists 'home';

create table if not exists home_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  clean_minutes int not null default 20 check (clean_minutes between 5 and 240),  -- per day, besides daily habits
  roommate text,                                                                   -- e.g. Austin; null = just me
  set_up_at timestamptz,
  updated_at timestamptz default now()
);

create table if not exists upkeep_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  category text not null default 'upkeep' check (category in ('upkeep','cleaning')),
  room text,                                    -- cleaning: kitchen, bathroom, living room, bedroom, entry/laundry, Hank
  every_n int not null default 1 check (every_n between 1 and 520),
  unit text not null default 'weeks' check (unit in ('days','weeks','months')),
  weekday smallint check (weekday between 0 and 6),  -- weekly jobs: 0 = Monday ... 6 = Sunday
  season text,                                  -- shown only ("fall", "before the freeze")
  last_done date,
  next_due date,
  est_min int not null default 10 check (est_min between 1 and 480),
  assignee text not null default 'me' check (assignee in ('me','roommate','rotate')),
  turn text not null default 'me' check (turn in ('me','roommate')),  -- whose turn next, for 'rotate'
  notes text,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz default now()
);
create index if not exists upkeep_items_user_idx on upkeep_items (user_id, next_due);

do $$
declare t text;
begin
  foreach t in array array['home_settings','upkeep_items'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

alter table tasks add column if not exists upkeep_id uuid references upkeep_items on delete set null;
alter table tasks add column if not exists upkeep_prev jsonb;  -- the item as it was before this task finished it (for undo)

-- When an item is next due after being done on p_done.
-- Weekly jobs with a weekday land on that weekday (done a day late on Wednesday, the Tuesday job is
-- still next Tuesday); everything else is simply done date + interval.
create or replace function upkeep_next_due(p_every int, p_unit text, p_weekday smallint, p_done date) returns date
language sql immutable as $$
  select case
    when p_unit = 'weeks' and p_weekday is not null then
      -- first day with that weekday on or after (done + interval - 3 days)
      (p_done + p_every * 7 - 3) + ((p_weekday - (extract(isodow from (p_done + p_every * 7 - 3))::int - 1) + 7) % 7)
    when p_unit = 'weeks' then p_done + p_every * 7
    when p_unit = 'months' then (p_done + make_interval(months => p_every))::date
    else p_done + p_every
  end
$$;

-- Due items become tasks for today, one open task each. Upkeep always; daily cleaning habits always;
-- other cleaning, most overdue first, until today's cleaning minutes are used (at least one job, so a
-- big job is never starved). Open cleaning tasks already on the list count toward the minutes.
-- Runs as the caller: the app does its own person, the daily cron (service role) does everyone.
create or replace function upkeep_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare
  r record; u record; n int := 0; used int; budget int; who text;
begin
  for u in select distinct i.user_id from upkeep_items i where i.active and i.next_due <= p_today loop
    select coalesce(s.clean_minutes, 20), s.roommate into budget, who from home_settings s where s.user_id = u.user_id;
    budget := coalesce(budget, 20);
    select coalesce(sum(t.duration_min), 0) into used
    from tasks t join upkeep_items i on i.id = t.upkeep_id
    where t.user_id = u.user_id and i.category = 'cleaning' and not (i.unit = 'days' and i.every_n = 1)
      and (t.status in ('todo','doing') or (t.status = 'done' and t.plan_date = p_today)); -- done today counts too

    for r in
      select i.*, (i.category = 'cleaning' and not (i.unit = 'days' and i.every_n = 1)) as budgeted
      from upkeep_items i
      where i.user_id = u.user_id and i.active and i.next_due <= p_today
        and not exists (select 1 from tasks t where t.upkeep_id = i.id and t.status in ('todo','doing'))
      order by (i.category = 'cleaning'), i.next_due, i.est_min
    loop
      if r.budgeted then
        if used > 0 and used + r.est_min > budget then continue; end if;
        used := used + r.est_min;
      end if;
      insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, upkeep_id)
      values (
        r.user_id,
        r.name || case
          when who is not null and (r.assignee = 'roommate' or (r.assignee = 'rotate' and r.turn = 'roommate'))
          then ' · ' || who || '''s turn' else '' end,
        'home', p_today, case when r.category = 'upkeep' then 2 else 3 end, r.est_min, 'home', r.id);
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

-- Finishing a home task records it on the item (and remembers the old values so un-finishing undoes it).
create or replace function upkeep_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
declare i upkeep_items; d date;
begin
  if new.upkeep_id is null or new.status is not distinct from old.status then return new; end if;
  select * into i from upkeep_items where id = new.upkeep_id;
  if not found then return new; end if;
  if new.status = 'done' and old.status <> 'done' then
    d := (coalesce(new.completed_at, now()) at time zone 'America/Chicago')::date;
    new.upkeep_prev := jsonb_build_object('last_done', i.last_done, 'next_due', i.next_due, 'turn', i.turn);
    update upkeep_items set
      last_done = d,
      next_due = upkeep_next_due(i.every_n, i.unit, i.weekday, d),
      turn = case when i.assignee = 'rotate' then (case when i.turn = 'me' then 'roommate' else 'me' end) else i.turn end
    where id = i.id;
  elsif old.status = 'done' and new.upkeep_prev is not null then
    update upkeep_items set
      last_done = (new.upkeep_prev->>'last_done')::date,
      next_due = (new.upkeep_prev->>'next_due')::date,
      turn = coalesce(new.upkeep_prev->>'turn', i.turn)
    where id = i.id;
    new.upkeep_prev := null;
  end if;
  return new;
end $$;
drop trigger if exists tasks_upkeep_done on tasks;
create trigger tasks_upkeep_done before update of status on tasks
  for each row execute function upkeep_task_done();

-- "Done" on the Home page (or the 15-minute reset): finish the open task if there is one (the trigger
-- records it), otherwise record it on the item directly.
create or replace function upkeep_done(p_item uuid, p_day date) returns void
language plpgsql security invoker set search_path = public as $$
declare tid uuid; i upkeep_items;
begin
  select id into tid from tasks where upkeep_id = p_item and status in ('todo','doing') limit 1;
  if tid is not null then
    update tasks set status = 'done', completed_at = now() where id = tid;
    return;
  end if;
  select * into i from upkeep_items where id = p_item;
  if not found then return; end if;
  update upkeep_items set
    last_done = p_day,
    next_due = upkeep_next_due(i.every_n, i.unit, i.weekday, p_day),
    turn = case when i.assignee = 'rotate' then (case when i.turn = 'me' then 'roommate' else 'me' end) else i.turn end
  where id = p_item;
end $$;
