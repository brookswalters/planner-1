-- Pets: barking log + training plans, and the stuff you get them (toys, treats, chews) with how it went.
-- Owner-only, like the rest of Pets. Never sent to Claude. Safe to run more than once.

create table if not exists pet_barks (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  at timestamptz not null default now(),
  trigger text not null check (length(btrim(trigger)) between 1 and 40),
  level smallint check (level between 1 and 3),          -- 1 a few barks, 2 a while, 3 couldn't settle
  calm boolean not null default false,                    -- a win: stayed calm when he'd usually bark
  note text check (note is null or length(note) <= 500),
  created_at timestamptz default now()
);
create index if not exists pet_barks_pet_at on pet_barks (pet_id, at desc);

create table if not exists pet_bark_plans (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  started_on date not null default current_date,
  ended_on date,
  note text check (note is null or length(note) <= 500),
  created_at timestamptz default now()
);
create index if not exists pet_bark_plans_pet on pet_bark_plans (pet_id, started_on desc);

create table if not exists pet_stuff (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  kind text not null default 'toy' check (kind in ('toy','treat','chew','food','gear','other')),
  got_on date not null default current_date,
  cost numeric(8,2) check (cost is null or (cost >= 0 and cost < 100000)),
  store text check (store is null or length(store) <= 60),
  verdict text check (verdict in ('loved','ok','meh','destroyed')),
  gone_on date,                                           -- used up, worn out or destroyed
  buy_again boolean not null default false,
  note text check (note is null or length(note) <= 500),
  created_at timestamptz default now()
);
create index if not exists pet_stuff_pet_got on pet_stuff (pet_id, got_on desc);

-- A monthly amount for toys, treats and chews (optional).
alter table pets add column if not exists stuff_budget numeric(8,2) check (stuff_budget is null or (stuff_budget >= 0 and stuff_budget < 100000));

do $$
declare t text;
begin
  foreach t in array array['pet_barks','pet_bark_plans','pet_stuff'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

notify pgrst, 'reload schema';
