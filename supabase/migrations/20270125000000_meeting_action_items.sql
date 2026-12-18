-- Action items on your Notion meeting notes pages come back as Work tasks (only the server writes these
-- links; you can read your own). Safe to run more than once.
create table if not exists meeting_action_items (
  user_id uuid not null references auth.users on delete cascade,
  block_id text not null check (char_length(block_id) between 1 and 64),
  page_id text not null check (char_length(page_id) between 1 and 64),
  task_id uuid references tasks on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, block_id)
);
create index if not exists meeting_action_items_task on meeting_action_items (task_id) where task_id is not null;
alter table meeting_action_items enable row level security;
drop policy if exists "own meeting_action_items read" on meeting_action_items;
create policy "own meeting_action_items read" on meeting_action_items for select to authenticated
  using (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
