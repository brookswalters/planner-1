-- Your monthly Claude spend limit (an estimate from Settings → Claude usage). Owner-only. Safe to run twice.

create table if not exists claude_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  monthly_limit numeric(8,2) check (monthly_limit is null or monthly_limit > 0),
  pause_at_limit boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table claude_settings enable row level security;
drop policy if exists "own claude_settings" on claude_settings;
create policy "own claude_settings" on claude_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
