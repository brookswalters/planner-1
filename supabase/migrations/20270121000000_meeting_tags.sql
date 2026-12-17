-- Meetings tagged with an area (Work, ...) and optionally a Work project. Calendar events are re-read from
-- their feeds, so a tag goes by the meeting's name: every "RTC sync" is tagged once. Owner-only.
-- Safe to run more than once.

create table if not exists meeting_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  title_key text not null check (length(title_key) between 1 and 300),
  area text not null check (area in ('work','personal','dog_care','money','cards','home','meals','health')),
  project_id uuid references ba_projects on delete set null,
  updated_at timestamptz not null default now(),
  unique (user_id, title_key)
);
alter table meeting_tags enable row level security;
drop policy if exists "own meeting_tags" on meeting_tags;
create policy "own meeting_tags" on meeting_tags for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A tag's project is the same person's.
create or replace function meeting_tags_own_project() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.project_id is not null and not exists (select 1 from ba_projects p where p.id = new.project_id and p.user_id = new.user_id) then
    raise exception 'project not found';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists meeting_tags_own_project on meeting_tags;
create trigger meeting_tags_own_project before insert or update on meeting_tags
  for each row execute function meeting_tags_own_project();

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'meeting_tags') then
    alter publication supabase_realtime add table meeting_tags;
  end if;
end $$;
