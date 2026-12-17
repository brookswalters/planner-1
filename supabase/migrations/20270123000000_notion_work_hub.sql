-- Notion work pages: which Notion databases hold your meeting notes, 1 on 1s and documents; the meeting-notes
-- page made for each meeting; and "talk about at my 1 on 1" topics. Owner-only. Safe to run more than once.

alter table notion_settings add column if not exists meetings_ds text;
alter table notion_settings add column if not exists meetings_ds_name text;
alter table notion_settings add column if not exists oneonone_ds text;
alter table notion_settings add column if not exists oneonone_ds_name text;
alter table notion_settings add column if not exists docs_ds text;
alter table notion_settings add column if not exists docs_ds_name text;

-- The Notion notes page for one meeting on one day (written by the server, read by you).
create table if not exists meeting_notes (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  title_key text not null check (length(title_key) between 1 and 300),
  day date not null,
  notion_page_id text not null,
  url text not null check (url ~ '^https://'),
  created_at timestamptz not null default now(),
  primary key (user_id, title_key, day)
);
alter table meeting_notes enable row level security;
drop policy if exists "read own meeting_notes" on meeting_notes;
create policy "read own meeting_notes" on meeting_notes for select to authenticated using (user_id = (select auth.uid()));

-- Things to bring up at the next 1 on 1. sent_at is set when they go onto a 1 on 1 page in Notion.
create table if not exists one_on_one_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  text text not null check (length(btrim(text)) between 1 and 300),
  project_id uuid references ba_projects on delete set null,
  sent_at timestamptz,
  sent_url text check (sent_url is null or sent_url ~ '^https://'),
  created_at timestamptz not null default now()
);
create index if not exists one_on_one_topics_open_idx on one_on_one_topics (user_id) where sent_at is null;
alter table one_on_one_topics enable row level security;
drop policy if exists "own one_on_one_topics" on one_on_one_topics;
create policy "own one_on_one_topics" on one_on_one_topics for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function one_on_one_own_project() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.project_id is not null and not exists (select 1 from ba_projects p where p.id = new.project_id and p.user_id = new.user_id) then
    raise exception 'project not found';
  end if;
  return new;
end $$;
drop trigger if exists one_on_one_own_project on one_on_one_topics;
create trigger one_on_one_own_project before insert or update of project_id, user_id on one_on_one_topics
  for each row execute function one_on_one_own_project();
