-- "Remind me before meetings": a heads-up N minutes before a meeting starts (work meetings, or all).
-- Counts toward the daily push limit like every other notification. Safe to run more than once.
alter table profiles add column if not exists meeting_remind_min smallint
  check (meeting_remind_min is null or meeting_remind_min in (5, 10, 15, 30));
alter table profiles add column if not exists meeting_remind_scope text not null default 'work'
  check (meeting_remind_scope in ('work', 'all'));

-- Which meetings already got their heads-up (written by the server only).
create table if not exists meeting_reminders (
  user_id uuid not null references auth.users on delete cascade,
  event_id text not null,
  start_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, event_id, start_at)
);
alter table meeting_reminders enable row level security;
drop policy if exists "own meeting_reminders read" on meeting_reminders;
create policy "own meeting_reminders read" on meeting_reminders for select to authenticated
  using (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
