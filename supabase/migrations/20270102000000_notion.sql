-- Notion sync: Work tasks only, two-way with the Notion Tasks database.
-- The app pushes new and changed Work tasks within a minute; Work tasks added or changed in Notion
-- (Area = Work) come in every 15 minutes. Other areas never go to Notion. Safe to run more than once.

-- When a task last matched its Notion page. A change after this (updated_at > notion_synced_at) is waiting to go out.
alter table tasks add column if not exists notion_synced_at timestamptz;
create unique index if not exists tasks_notion_page_idx on tasks (user_id, notion_page_id) where notion_page_id is not null;
create index if not exists tasks_notion_pending_idx on tasks (user_id) where area = 'work' or notion_page_id is not null;

-- Any write that touches notion_synced_at stamps it with the same now() as updated_at, so the sync's
-- own writes never look like new changes (both are set in one statement).
create or replace function tasks_notion_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.notion_synced_at is not null then new.notion_synced_at := now(); new.updated_at := now(); end if;
  elsif new.notion_synced_at is distinct from old.notion_synced_at and new.notion_synced_at is not null then
    new.notion_synced_at := now();
  end if;
  return new;
end $$;
drop trigger if exists tasks_notion_stamp on tasks;
create trigger tasks_notion_stamp before insert or update on tasks
  for each row execute function tasks_notion_stamp();

-- One person's Work tasks sync with the one Notion connection (the NOTION_TOKEN in Vercel).
-- Read-only for people; turning it on or off goes through the server, which checks the Notion side.
create table if not exists notion_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  enabled boolean not null default false,
  data_source_id text,
  data_source_name text,
  last_push_at timestamptz,
  last_pull_at timestamptz,
  last_full_pull_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  pushed int not null default 0,
  pulled int not null default 0,
  sync_started_at timestamptz,
  created_at timestamptz not null default now()
);
alter table notion_settings add column if not exists sync_started_at timestamptz;
create unique index if not exists notion_settings_one_person on notion_settings ((true)) where enabled;
alter table notion_settings enable row level security;
drop policy if exists "own notion settings" on notion_settings;
drop policy if exists "read own notion settings" on notion_settings;
create policy "read own notion settings" on notion_settings for select using (user_id = (select auth.uid()));

-- Notion pages of deleted tasks, waiting to be moved to Notion's trash.
create table if not exists notion_trash (
  page_id text primary key,
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table notion_trash enable row level security;
drop policy if exists "read own notion trash" on notion_trash;
create policy "read own notion trash" on notion_trash for select using (user_id = (select auth.uid()));

create or replace function tasks_notion_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notion_trash (page_id, user_id) values (old.notion_page_id, old.user_id) on conflict do nothing;
  return old;
end $$;
revoke all on function tasks_notion_deleted() from public, anon, authenticated;
drop trigger if exists tasks_notion_deleted on tasks;
create trigger tasks_notion_deleted after delete on tasks
  for each row when (old.notion_page_id is not null) execute function tasks_notion_deleted();

-- Tasks waiting to go out: open Work tasks not in Notion yet, and linked tasks changed since their last sync.
create or replace function notion_pending(p_user uuid, p_limit int default 40) returns setof tasks
language sql stable security invoker set search_path = public as $$
  select * from tasks
  where user_id = p_user
    and ((notion_page_id is null and area = 'work' and status in ('todo', 'doing'))
      or (notion_page_id is not null and (notion_synced_at is null or updated_at > notion_synced_at)))
  order by updated_at
  limit p_limit
$$;
