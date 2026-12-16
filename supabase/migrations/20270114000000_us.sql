-- Us: a space two people opt into (one makes an invite code, the other enters it). Only what's
-- put in Us is shared: date ideas, plans (which land on both calendars), who's handling what, and
-- dates to count down to. Nothing else of either person's is visible to the other.
-- Unpairing deletes the shared space for both. Safe to run more than once.

create table if not exists couples (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references auth.users on delete cascade default auth.uid(),   -- who invited
  b uuid references auth.users on delete cascade,                               -- who joined (null until then)
  invite_code text unique,                                                       -- cleared once joined
  created_at timestamptz default now(),
  check (b is null or b <> a)
);
create unique index if not exists couples_a_idx on couples (a);
create unique index if not exists couples_b_idx on couples (b) where b is not null;

-- The couple the signed-in person belongs to (joined or still inviting), else null.
create or replace function my_couple() returns uuid
language sql stable security definer set search_path = public as $$
  select id from couples where a = auth.uid() or b = auth.uid() limit 1
$$;
-- Only for a couple that's complete: the shared tables need both people.
create or replace function my_pair() returns uuid
language sql stable security definer set search_path = public as $$
  select id from couples where (a = auth.uid() or b = auth.uid()) and b is not null limit 1
$$;

alter table couples enable row level security;
drop policy if exists "couples see own" on couples;
drop policy if exists "couples invite" on couples;
drop policy if exists "couples leave" on couples;
create policy "couples see own" on couples for select to authenticated using (a = (select auth.uid()) or b = (select auth.uid()));
create policy "couples invite" on couples for insert to authenticated with check (a = (select auth.uid()) and b is null);
create policy "couples leave" on couples for delete to authenticated using (a = (select auth.uid()) or b = (select auth.uid()));

-- Join with a code. Fails quietly (returns null) for a wrong code, your own code, or if either
-- person is already paired.
create or replace function us_join(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c couples; me uuid := auth.uid();
begin
  if me is null then return null; end if;
  if exists (select 1 from couples where b = me or (a = me and b is not null)) then return null; end if;
  select * into c from couples where invite_code = upper(btrim(p_code)) and b is null and a <> me for update;
  if not found then return null; end if;
  delete from couples where a = me and b is null;            -- drop my own unused invite
  update couples set b = me, invite_code = null where id = c.id;
  return c.id;
end $$;

-- The other person's first name, for the page ("You & Ken"). Nothing else of theirs.
create or replace function us_partner_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(split_part(btrim(p.display_name), ' ', 1), ''), 'Your person')
  from couples c left join profiles p on p.user_id = case when c.a = auth.uid() then c.b else c.a end
  where (c.a = auth.uid() or c.b = auth.uid()) and c.b is not null
  limit 1
$$;

create table if not exists us_items (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references couples on delete cascade default my_pair(),
  kind text not null check (kind in ('idea','plan','handle')),
  title text not null check (length(btrim(title)) between 1 and 200),
  notes text check (notes is null or length(notes) <= 2000),
  day date,                                 -- plans
  start_time time,
  end_time time,
  who uuid references auth.users on delete set null,   -- handle: who's on it (null = either)
  done boolean not null default false,
  created_by uuid not null references auth.users on delete cascade default auth.uid(),
  created_at timestamptz default now(),
  check (end_time is null or start_time is null or end_time > start_time)
);
create index if not exists us_items_couple_idx on us_items (couple_id, kind);

create table if not exists us_dates (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references couples on delete cascade default my_pair(),
  title text not null check (length(btrim(title)) between 1 and 80),
  on_date date not null,
  yearly boolean not null default true,     -- anniversaries and birthdays come back every year
  created_at timestamptz default now()
);

alter table us_items enable row level security;
alter table us_dates enable row level security;
drop policy if exists "us_items pair" on us_items;
drop policy if exists "us_dates pair" on us_dates;
create policy "us_items pair" on us_items for all to authenticated
  using (couple_id = (select my_pair())) with check (couple_id = (select my_pair()));
create policy "us_dates pair" on us_dates for all to authenticated
  using (couple_id = (select my_pair())) with check (couple_id = (select my_pair()));
-- "who" must be one of the two.
create or replace function us_items_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.who is not null and not exists (select 1 from couples c where c.id = new.couple_id and new.who in (c.a, c.b)) then
    raise exception 'who must be one of the two of you';
  end if;
  return new;
end $$;
drop trigger if exists us_items_check on us_items;
create trigger us_items_check before insert or update of who, couple_id on us_items for each row execute function us_items_check();

-- A plan with a day goes on both people's calendars ("💞 <title>"), kept in step here.
alter table events_cache add column if not exists us_item_id uuid references us_items on delete cascade;
create index if not exists events_cache_us_idx on events_cache (us_item_id);

create or replace function us_plan_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare c couples; tz text := 'America/Chicago';
begin
  delete from events_cache where us_item_id = new.id;
  if new.kind <> 'plan' or new.day is null then return new; end if;
  select * into c from couples where id = new.couple_id;
  if not found or c.b is null then return new; end if;
  insert into events_cache (id, user_id, calendar, title, start_at, end_at, all_day, fetched_at, us_item_id)
  select 'us|' || new.id || '|' || u, u, 'personal', '💞 ' || new.title,
         case when new.start_time is null then new.day::timestamp else new.day + new.start_time end at time zone tz,
         case when new.start_time is null then (new.day + 1)::timestamp
              else coalesce(new.day + new.end_time, new.day + new.start_time + interval '2 hours') end at time zone tz,
         new.start_time is null, now(), new.id
  from unnest(array[c.a, c.b]) u;
  return new;
end $$;
drop trigger if exists us_items_events on us_items;
create trigger us_items_events after insert or update of kind, title, day, start_time, end_time on us_items
  for each row execute function us_plan_events();

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'us_items') then
    alter publication supabase_realtime add table us_items;
  end if;
end $$;
