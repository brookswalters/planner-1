-- Phase 3: People (your person first). Private by default, like Goals: only the owner can read it,
-- and none of it is sent to Claude. Safe to run more than once.

create table if not exists people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  nickname text,
  relationship text,
  pinned boolean not null default false,
  photo_path text,
  notes text,
  created_at timestamptz default now()
);

create table if not exists person_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  person_id uuid not null references people on delete cascade,
  kind text not null,      -- likes | dislikes | favorite | size | gift_idea | date_idea | important_date | note
  category text,           -- favorites: food, restaurant, drink, … ; sizes: shoe, ring, …
  title text not null,
  details text,
  link text,
  price numeric(10,2),
  status text,             -- gift_idea: idea | bought | given ; date_idea: idea | done
  occasion text,           -- birthday | anniversary | christmas | valentines | just_because
  happens_on date,         -- important_date (repeats yearly); gift given / date done on
  remind_14_for date,      -- the occurrence a 2-weeks-out task was made for
  remind_3_for date,       -- the occurrence a 3-days-out task was made for
  created_at timestamptz default now()
);
alter table person_notes drop constraint if exists person_notes_kind_check;
alter table person_notes add constraint person_notes_kind_check
  check (kind in ('likes','dislikes','favorite','size','gift_idea','date_idea','important_date','note'));
create index if not exists person_notes_person_idx on person_notes (person_id, kind);

do $$
declare t text;
begin
  foreach t in array array['people','person_notes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- Next time a yearly date comes around, on or after p_today.
create or replace function next_occurrence(p_date date, p_today date) returns date
language sql immutable as $$
  select case
    when (p_date + make_interval(years => greatest(0, extract(year from p_today)::int - extract(year from p_date)::int)))::date >= p_today
      then (p_date + make_interval(years => greatest(0, extract(year from p_today)::int - extract(year from p_date)::int)))::date
    else (p_date + make_interval(years => greatest(0, extract(year from p_today)::int - extract(year from p_date)::int) + 1))::date
  end
$$;

-- Important dates: a planning task 2 weeks before and a heads-up 3 days before, once per year.
-- Runs as the caller: the app does its own person, the daily cron (service role) does everyone.
create or replace function people_date_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare r record; occ date; n int := 0; label text;
begin
  for r in
    select pn.*, p.name as person_name
    from person_notes pn join people p on p.id = pn.person_id
    where pn.kind = 'important_date' and pn.happens_on is not null
  loop
    occ := next_occurrence(r.happens_on, p_today);
    label := r.title || ' (' || to_char(occ, 'Mon FMDD') || ')';
    if occ - p_today <= 3 and r.remind_3_for is distinct from occ then
      insert into tasks (user_id, title, area, plan_date, priority, duration_min, source)
      values (r.user_id, left(label || ' is in ' || (occ - p_today) || ' day' || case when occ - p_today = 1 then '' else 's' end, 200), 'personal', p_today, 1, 15, 'people');
      update person_notes set remind_3_for = occ, remind_14_for = coalesce(remind_14_for, occ) where id = r.id;
      n := n + 1;
    elsif occ - p_today <= 14 and occ - p_today > 3 and r.remind_14_for is distinct from occ then
      insert into tasks (user_id, title, area, plan_date, priority, duration_min, source)
      values (r.user_id, left('Plan for ' || label, 200), 'personal', p_today, 2, 30, 'people');
      update person_notes set remind_14_for = occ where id = r.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
