-- Pet vaccines & checkups: rabies, distemper, bordetella, a yearly exam, a pet license... how often, when last
-- done, and (optionally) the next due date from the vet's certificate. Owner-only; never sent to Claude.
create table if not exists pet_shots (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  every_months smallint not null check (every_months between 1 and 240),
  last_on date,
  due_on date,
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists pet_shots_pet_idx on pet_shots (pet_id);
create index if not exists pet_shots_user_idx on pet_shots (user_id);

alter table pet_shots enable row level security;
drop policy if exists "own pet_shots" on pet_shots;
create policy "own pet_shots" on pet_shots for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
