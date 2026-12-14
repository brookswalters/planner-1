-- Meals: recipes, the week's meal plan, a grocery list that builds itself from the plan, and what's in
-- the fridge. Tonight's dinner becomes a timed task on Today (ending at dinner time), plus a morning
-- "thaw" task when the recipe needs one. Owner-only. Safe to run more than once.

-- New task area for cooking and groceries. (Used only inside function bodies below, which run later,
-- so it's fine in the same transaction as this statement.)
alter type area add value if not exists 'meals';

create table if not exists meal_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  dinner_time time not null default '18:00',
  thaw_time time not null default '08:00',
  grocery_category text default 'Groceries',      -- the Money category groceries are budgeted under
  updated_at timestamptz default now()
);

create table if not exists recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 200),
  source_url text,
  ingredients jsonb not null default '[]' check (jsonb_typeof(ingredients) = 'array'),  -- [{name, qty, aisle}]
  steps text,
  tags text[] not null default '{}',
  rating smallint check (rating between 1 and 5),
  notes text,
  servings smallint check (servings between 1 and 100),
  prep_min smallint check (prep_min between 0 and 1440),
  cook_min smallint check (cook_min between 0 and 1440),
  thaw text,                                       -- e.g. 'chicken': makes a morning thaw task
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists recipes_user_idx on recipes (user_id, title);

create table if not exists meal_plan (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  slot text not null default 'dinner' check (slot in ('breakfast', 'lunch', 'dinner')),
  recipe_id uuid references recipes on delete cascade,
  custom text check (custom is null or char_length(custom) <= 200),
  created_at timestamptz default now(),
  check (recipe_id is not null or nullif(btrim(custom), '') is not null)
);
create index if not exists meal_plan_user_day on meal_plan (user_id, day);

create table if not exists grocery_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 200),
  qty text,
  aisle text not null default 'Other',
  from_recipe uuid references recipes on delete set null,
  auto boolean not null default false,             -- built from the meal plan (rebuilt when it changes)
  checked boolean not null default false,
  week_of date not null,                           -- Monday of the plan week
  created_at timestamptz default now()
);
create index if not exists grocery_items_week on grocery_items (user_id, week_of);

create table if not exists pantry_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz default now()
);
create unique index if not exists pantry_items_name on pantry_items (user_id, lower(name));

do $$
declare t text;
begin
  foreach t in array array['meal_settings', 'recipes', 'meal_plan', 'grocery_items', 'pantry_items'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- Tasks made from the meal plan.
alter table tasks add column if not exists meal_id uuid references meal_plan on delete cascade;
alter table tasks add column if not exists meal_kind text check (meal_kind in ('dinner', 'thaw'));
create unique index if not exists tasks_meal on tasks (meal_id, meal_kind) where meal_id is not null;

-- Tonight's dinner (and its thaw task) for everyone with a dinner planned on p_today. Run daily
-- (DataProvider, rollover cron) and after the plan for today changes. Adds only what's missing.
create or replace function meal_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare r record; n int := 0; mins int; what text;
begin
  for r in
    select m.id, m.user_id, coalesce(rc.title, btrim(m.custom)) as name, rc.thaw, rc.prep_min, rc.cook_min,
           coalesce(s.dinner_time, '18:00'::time) as dinner_time, coalesce(s.thaw_time, '08:00'::time) as thaw_time
    from meal_plan m
    left join recipes rc on rc.id = m.recipe_id
    left join meal_settings s on s.user_id = m.user_id
    where m.day = p_today and m.slot = 'dinner'
  loop
    -- The cooking block ends at dinner time.
    mins := least(180, greatest(15, coalesce(r.prep_min, 0) + coalesce(r.cook_min, 0)));
    if coalesce(r.prep_min, 0) + coalesce(r.cook_min, 0) = 0 then mins := 30; end if;
    if not exists (select 1 from tasks t where t.meal_id = r.id and t.meal_kind = 'dinner') then
      insert into tasks (user_id, title, area, plan_date, start_at, duration_min, priority, source, meal_id, meal_kind)
      values (r.user_id, 'Dinner: ' || r.name, 'meals', p_today,
              ((p_today + r.dinner_time) at time zone 'America/Chicago') - make_interval(mins => mins),
              mins, 3, 'meals', r.id, 'dinner');
      n := n + 1;
    end if;
    what := nullif(btrim(r.thaw), '');
    if what is not null and not exists (select 1 from tasks t where t.meal_id = r.id and t.meal_kind = 'thaw') then
      insert into tasks (user_id, title, area, plan_date, start_at, duration_min, priority, source, meal_id, meal_kind)
      values (r.user_id, 'Thaw the ' || what || ' (for ' || r.name || ')', 'meals', p_today,
              (p_today + r.thaw_time) at time zone 'America/Chicago', 5, 1, 'meals', r.id, 'thaw');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Changing a planned meal drops its unfinished tasks (meal_tasks makes fresh ones).
create or replace function meal_plan_changed() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.day is distinct from old.day or new.slot is distinct from old.slot
     or new.recipe_id is distinct from old.recipe_id or new.custom is distinct from old.custom then
    delete from tasks where meal_id = old.id and status in ('todo', 'doing');
  end if;
  return new;
end $$;
drop trigger if exists meal_plan_changed on meal_plan;
create trigger meal_plan_changed after update on meal_plan
  for each row execute function meal_plan_changed();

-- Editing a recipe's title or thaw refreshes today's unfinished tasks made from it.
create or replace function recipe_changed() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.title is distinct from old.title or new.thaw is distinct from old.thaw
     or new.prep_min is distinct from old.prep_min or new.cook_min is distinct from old.cook_min then
    delete from tasks t using meal_plan m
    where t.meal_id = m.id and m.recipe_id = new.id and t.status in ('todo', 'doing');
  end if;
  return new;
end $$;
drop trigger if exists recipe_changed on recipes;
create trigger recipe_changed after update on recipes
  for each row execute function recipe_changed();
