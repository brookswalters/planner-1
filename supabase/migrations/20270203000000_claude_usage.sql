-- How many Claude tokens each feature used: counts only, never what was sent or returned.
-- Owner-only. Shown on Settings → Claude usage. Safe to run twice.

create table if not exists claude_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  at timestamptz not null default now(),
  feature text not null check (length(feature) between 1 and 40),
  model text not null check (length(model) between 1 and 80),
  input_tokens int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  cache_read_tokens int not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens int not null default 0 check (cache_write_tokens >= 0)
);
create index if not exists claude_usage_user_at on claude_usage (user_id, at desc);

alter table claude_usage enable row level security;
drop policy if exists "own claude_usage" on claude_usage;
create policy "own claude_usage" on claude_usage for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
