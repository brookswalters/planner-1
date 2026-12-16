-- Car: maintenance on a mileage and/or time schedule, registration, inspection and insurance
-- renewals, and a log of repairs and costs. Owner-only. Safe to run more than once.

create table if not exists cars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  year smallint check (year is null or year between 1950 and 2100),
  make text check (make is null or length(make) <= 40),
  model text check (model is null or length(model) <= 40),
  miles int check (miles is null or miles between 0 and 2000000),   -- odometer at miles_on
  miles_on date,
  miles_per_month int not null default 1000 check (miles_per_month between 0 and 20000),
  registration_due date,
  inspection_due date,
  insurance_renews date,
  insurance_months smallint not null default 6 check (insurance_months in (1, 3, 6, 12)),
  notes text check (notes is null or length(notes) <= 2000),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz default now()
);
create index if not exists cars_user_idx on cars (user_id);

-- A maintenance job: every N miles and/or every N months, whichever comes first.
create table if not exists car_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  car_id uuid not null references cars on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  every_miles int check (every_miles is null or every_miles between 100 and 200000),
  every_months smallint check (every_months is null or every_months between 1 and 120),
  last_done date,
  last_miles int check (last_miles is null or last_miles between 0 and 2000000),
  sort int not null default 0,
  created_at timestamptz default now(),
  check (every_miles is not null or every_months is not null)
);
create index if not exists car_items_car_idx on car_items (car_id);

create table if not exists car_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  car_id uuid not null references cars on delete cascade,
  item_id uuid references car_items on delete set null,
  day date not null,
  kind text not null default 'service' check (kind in ('service','repair','gas','wash','parts','fee','other')),
  title text not null check (length(btrim(title)) between 1 and 120),
  cost numeric(10,2) check (cost is null or cost between 0 and 1000000),
  miles int check (miles is null or miles between 0 and 2000000),
  notes text check (notes is null or length(notes) <= 2000),
  created_at timestamptz default now()
);
create index if not exists car_logs_car_idx on car_logs (car_id, day desc);

alter table tasks add column if not exists car_id uuid references cars on delete cascade;
alter table tasks add column if not exists car_item_id uuid references car_items on delete cascade;
alter table tasks add column if not exists car_task text check (car_task is null or car_task in ('item','registration','inspection','insurance'));

do $$
declare t text;
begin
  foreach t in array array['cars','car_items','car_logs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- Today's odometer guess: the last reading plus the monthly estimate since then.
create or replace function car_miles_now(c cars, p_today date) returns int
language sql immutable set search_path = public as $$
  select case when c.miles is null then null
    else c.miles + round(c.miles_per_month * greatest(0, p_today - coalesce(c.miles_on, p_today)) / 30.44)::int end
$$;

-- Maintenance coming due (within 2 weeks, or 500 miles) and renewals within 2 weeks become
-- Personal tasks, one open task each. Runs as the caller (the cron does everyone).
create or replace function car_due_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare n int := 0; k int;
begin
  insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, car_id, car_item_id, car_task)
  select i.user_id, 'Car: ' || i.name || ' (' || c.name || ')', 'personal', p_today, 2, 30, 'car', c.id, i.id, 'item'
  from car_items i join cars c on c.id = i.car_id
  where c.active
    and (
      (i.every_months is not null and (i.last_done is null or (i.last_done + make_interval(months => i.every_months))::date <= p_today + 14))
      or (i.every_miles is not null and i.last_miles is not null and car_miles_now(c, p_today) >= i.last_miles + i.every_miles - 500)
    )
    -- never done and only a mileage schedule: nothing to count from yet
    and not (i.every_months is null and i.last_miles is null)
    and not exists (select 1 from tasks t where t.car_item_id = i.id and t.status in ('todo','doing'));
  get diagnostics k = row_count; n := n + k;

  insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, car_id, car_task, notes)
  select c.user_id,
         'Car: ' || case r.kind when 'registration' then 'Renew registration' when 'inspection' then 'Get inspected' else 'Renew insurance' end || ' (' || c.name || ')',
         'personal', p_today, 1, 20, 'car', c.id, r.kind, 'Due ' || to_char(r.due, 'Mon FMDD')
  from cars c
  cross join lateral (values ('registration', c.registration_due), ('inspection', c.inspection_due), ('insurance', c.insurance_renews)) as r(kind, due)
  where c.active and r.due is not null and r.due <= p_today + 14
    and not exists (select 1 from tasks t where t.car_id = c.id and t.car_task = r.kind and t.status in ('todo','doing'));
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;

-- Finishing a car task: a maintenance job is marked done today at today's estimated miles and
-- logged; a renewal moves to next year (insurance: its term).
create or replace function car_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
declare d date; c cars; m int;
begin
  if new.car_task is null or new.status <> 'done' or old.status = 'done' then return new; end if;
  d := (coalesce(new.completed_at, now()) at time zone 'America/Chicago')::date;
  select * into c from cars where id = new.car_id;
  if not found then return new; end if;
  if new.car_task = 'item' and new.car_item_id is not null then
    m := car_miles_now(c, d);
    update car_items set last_done = d, last_miles = coalesce(m, last_miles) where id = new.car_item_id;
    insert into car_logs (user_id, car_id, item_id, day, kind, title, miles)
    select new.user_id, c.id, i.id, d, 'service', i.name, m from car_items i where i.id = new.car_item_id;
  elsif new.car_task = 'registration' then
    update cars set registration_due = (registration_due + interval '1 year')::date where id = c.id;
  elsif new.car_task = 'inspection' then
    update cars set inspection_due = (inspection_due + interval '1 year')::date where id = c.id;
  elsif new.car_task = 'insurance' then
    update cars set insurance_renews = (insurance_renews + make_interval(months => insurance_months))::date where id = c.id;
  end if;
  return new;
end $$;
drop trigger if exists tasks_car_task_done on tasks;
create trigger tasks_car_task_done after update of status on tasks
  for each row execute function car_task_done();
