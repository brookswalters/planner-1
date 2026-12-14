-- Multi-person + Lists + push notifications.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- profiles: one row per person, created automatically for every new user
-- ---------------------------------------------------------------------------
create table if not exists profiles (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  display_name text,
  home text not null default 'today',          -- which screen the app opens to: today | lists
  parse_hints text,                            -- "about me" context for brain-dump parsing
  digest_time time,                            -- morning summary push (Chicago time); null = off
  last_digest_on date,
  notif_day date,                              -- daily push cap bookkeeping
  notif_count int not null default 0,
  created_at timestamptz default now()
);
alter table profiles enable row level security;
drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Every existing account gets a profile. Only the first account ever created
-- (the original owner) gets the original parsing hints; anyone else starts blank.
insert into profiles (user_id)
select id from auth.users
on conflict do nothing;

update profiles p set display_name = 'Brooks',
  parse_hints = 'Work: M2K, WMS, SSRS, KACE tickets, reports, the ERP project, meetings, on-call, coworkers Josh and Tiffany. '
    || 'Dog care: Hank (vet, food, meds, flea/tick, walks). Money: bills, budget. Cards: sports cards, eBay listings, shipping card orders.'
where p.user_id = (select id from auth.users order by created_at limit 1)
  and p.display_name is null and p.parse_hints is null;

-- ---------------------------------------------------------------------------
-- Lists: color-coded sections of simple checklist items (Apple Notes style)
-- ---------------------------------------------------------------------------
create table if not exists list_sections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  title text not null,
  color text not null default 'blue',
  sort int not null default 0,
  created_at timestamptz default now()
);
create index if not exists list_sections_user_idx on list_sections (user_id, sort);

create table if not exists list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  section_id uuid not null references list_sections on delete cascade,
  text text not null,
  done boolean not null default false,
  done_at timestamptz,
  sort int not null default 0,
  remind_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists list_items_section_idx on list_items (section_id, done, sort);
create index if not exists list_items_remind_idx on list_items (remind_at) where remind_at is not null and notified_at is null and not done;

alter table list_sections enable row level security;
alter table list_items enable row level security;
drop policy if exists "own list_sections" on list_sections;
create policy "own list_sections" on list_sections for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own list_items" on list_items;
create policy "own list_items" on list_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from list_sections s where s.id = section_id and s.user_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------
-- Web push subscriptions (one per installed device)
-- ---------------------------------------------------------------------------
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz default now()
);
alter table push_subscriptions enable row level security;
drop policy if exists "own push_subscriptions" on push_subscriptions;
create policy "own push_subscriptions" on push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'list_sections') then
    alter publication supabase_realtime add table list_sections;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'list_items') then
    alter publication supabase_realtime add table list_items;
  end if;
end $$;
