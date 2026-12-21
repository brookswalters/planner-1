-- Check-ups that aren't tied to a doctor you've added: flu shot, tetanus booster, blood work, skin check...
-- How often, and when you last had it. Owner-only, like the rest of Health; never sent to Claude.
create table if not exists health_checkups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  every_months smallint not null check (every_months between 1 and 240),
  last_on date,
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists health_checkups_user_idx on health_checkups (user_id);

alter table health_checkups enable row level security;
drop policy if exists "own health_checkups" on health_checkups;
create policy "own health_checkups" on health_checkups for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
