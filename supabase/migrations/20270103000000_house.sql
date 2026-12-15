-- House hunting: a home-buying checklist (dated steps become Personal tasks), saved listings with
-- notes and price history, and the numbers to compare them (monthly cost is worked out in the app).
-- Owner-only, like Money. Safe to run more than once.

create table if not exists house_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  max_price numeric(12,2) check (max_price is null or max_price between 0 and 100000000),
  max_monthly numeric(10,2) check (max_monthly is null or max_monthly between 0 and 1000000),
  down_payment numeric(12,2) check (down_payment is null or down_payment between 0 and 100000000),  -- planned
  saved numeric(12,2) check (saved is null or saved between 0 and 100000000),                      -- when not linked to Money
  money_goal_id uuid references money_goals on delete set null,                                     -- Money savings goal for the down payment
  rate numeric(5,3) not null default 6.5 check (rate between 0 and 30),                             -- mortgage rate, %
  term_years int not null default 30 check (term_years between 5 and 40),
  tax_rate numeric(5,3) not null default 1.8 check (tax_rate between 0 and 10),                     -- property tax, % of price a year
  insurance_month numeric(8,2) not null default 125 check (insurance_month between 0 and 10000),
  pmi_rate numeric(5,3) not null default 0.6 check (pmi_rate between 0 and 5),                      -- % of the loan a year, under 20% down
  closing_pct numeric(5,3) not null default 3 check (closing_pct between 0 and 15),
  set_up_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists house_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  stage text not null default 'ready' check (stage in ('ready','shop','offer','close')),
  title text not null check (length(btrim(title)) between 1 and 200),
  note text check (note is null or length(note) <= 2000),
  due_on date,
  done boolean not null default false,
  done_at timestamptz,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists house_steps_user_idx on house_steps (user_id, stage, sort);

create table if not exists house_listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  address text not null check (length(btrim(address)) between 1 and 300),
  url text check (url is null or (url ~* '^https?://' and length(url) <= 2000)),
  price numeric(12,2) check (price is null or price between 0 and 100000000),
  beds numeric(3,1) check (beds is null or beds between 0 and 50),
  baths numeric(3,1) check (baths is null or baths between 0 and 50),
  sqft int check (sqft is null or sqft between 0 and 100000),
  year_built int check (year_built is null or year_built between 1700 and 2100),
  hoa_month numeric(8,2) check (hoa_month is null or hoa_month between 0 and 100000),
  tax_year numeric(10,2) check (tax_year is null or tax_year between 0 and 1000000),                -- the listing's annual tax, if shown
  status text not null default 'watching' check (status in ('watching','tour','toured','offer','passed','gone','bought')),
  rating smallint check (rating is null or rating between 1 and 5),
  pros text check (pros is null or length(pros) <= 2000),
  cons text check (cons is null or length(cons) <= 2000),
  notes text check (notes is null or length(notes) <= 4000),
  tour_at timestamptz,
  task_id uuid references tasks on delete set null,  -- the tour task
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists house_listings_user_idx on house_listings (user_id, status);

create table if not exists house_prices (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references house_listings on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  price numeric(12,2) not null check (price between 0 and 100000000),
  seen_on date not null default current_date,
  unique (listing_id, seen_on)
);

do $$
declare t text;
begin
  foreach t in array array['house_settings','house_steps','house_listings','house_prices'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- Price history rows belong to a listing of the same person.
create or replace function house_own_parent() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if not exists (select 1 from house_listings l where l.id = new.listing_id and l.user_id = new.user_id) then
    raise exception 'listing not found';
  end if;
  return new;
end $$;
drop trigger if exists house_prices_own on house_prices;
create trigger house_prices_own before insert or update of listing_id, user_id on house_prices
  for each row execute function house_own_parent();

-- A linked Money goal must be the same person's.
create or replace function house_own_goal() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.money_goal_id is not null and not exists (select 1 from money_goals g where g.id = new.money_goal_id and g.user_id = new.user_id) then
    raise exception 'goal not found';
  end if;
  return new;
end $$;
drop trigger if exists house_settings_goal on house_settings;
create trigger house_settings_goal before insert or update of money_goal_id, user_id on house_settings
  for each row execute function house_own_goal();

-- Every price a listing has had: a new or changed price is logged for the day (the last one that day counts).
create or replace function house_price_log() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.price is not null and (tg_op = 'INSERT' or new.price is distinct from old.price) then
    insert into house_prices (listing_id, user_id, price, seen_on)
    values (new.id, new.user_id, new.price, (now() at time zone 'America/Chicago')::date)
    on conflict (listing_id, seen_on) do update set price = excluded.price;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists house_listings_price on house_listings;
drop trigger if exists house_listings_price_after on house_listings;
-- After insert (the row must exist for the history's foreign key); before update (also stamps updated_at).
create or replace function house_price_log_after() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.price is not null then
    insert into house_prices (listing_id, user_id, price, seen_on)
    values (new.id, new.user_id, new.price, (now() at time zone 'America/Chicago')::date)
    on conflict (listing_id, seen_on) do update set price = excluded.price;
  end if;
  return new;
end $$;
create trigger house_listings_price_after after insert on house_listings
  for each row execute function house_price_log_after();
create trigger house_listings_price before update on house_listings
  for each row execute function house_price_log();

alter table tasks add column if not exists house_step_id uuid references house_steps on delete cascade;

-- Checklist steps with a date become Personal tasks on that day (one each, never twice).
create or replace function house_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select s.* from house_steps s
    where not s.done and s.due_on is not null and s.due_on <= p_today
      and not exists (select 1 from tasks k where k.house_step_id = s.id)
  loop
    insert into tasks (user_id, title, notes, area, plan_date, priority, source, house_step_id)
    values (r.user_id, left('House: ' || r.title, 200), r.note, 'personal', p_today, 2, 'house', r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Finishing (or un-finishing) a house task checks the step off.
create or replace function house_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.house_step_id is null or new.status is not distinct from old.status then return new; end if;
  if new.status = 'done' then
    update house_steps set done = true, done_at = now() where id = new.house_step_id and not done;
  elsif old.status = 'done' then
    update house_steps set done = false, done_at = null where id = new.house_step_id and done;
  end if;
  return new;
end $$;
drop trigger if exists tasks_house_done on tasks;
create trigger tasks_house_done after update of status on tasks
  for each row execute function house_task_done();
