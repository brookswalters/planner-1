-- Phase 2: task reminders, shutdown nudge, and calendar feeds. Safe to run more than once.

-- Reminders before timed tasks (minutes before start/due; null = off) and the workday shutdown nudge.
alter table profiles add column if not exists task_remind_min int default 10;
alter table profiles add column if not exists shutdown_time time;
alter table profiles add column if not exists last_shutdown_on date;
alter table tasks add column if not exists reminded_at timestamptz;

-- Calendar subscriptions (private ICS links from Outlook "Publish calendar" or Google
-- "Secret address in iCal format"). The link is a secret: only its owner can read it.
create table if not exists calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  calendar text not null default 'personal',   -- 'work' | 'personal'
  label text,
  url text not null,
  last_fetched_at timestamptz,
  last_error text,
  event_count int,
  created_at timestamptz default now()
);
alter table calendar_feeds enable row level security;
drop policy if exists "own calendar_feeds" on calendar_feeds;
create policy "own calendar_feeds" on calendar_feeds for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table events_cache add column if not exists feed_id uuid references calendar_feeds on delete cascade;
create index if not exists events_cache_feed_idx on events_cache (feed_id);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'events_cache') then
    alter publication supabase_realtime add table events_cache;
  end if;
end $$;

-- Moving a task to a new time re-arms its reminder.
create or replace function rearm_task_reminder() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.start_at is distinct from old.start_at or new.due_at is distinct from old.due_at then
    new.reminded_at = null;
  end if;
  return new;
end $$;
drop trigger if exists tasks_rearm_reminder on tasks;
create trigger tasks_rearm_reminder before update of start_at, due_at on tasks
  for each row execute function rearm_task_reminder();
