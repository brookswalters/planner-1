-- Phase 3: Apple Pencil page. Handwritten pages are kept as PNGs in a private Storage bucket so the
-- original can be seen next to the tasks Claude read from it. Safe to run more than once.

create table if not exists pencil_pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  path text not null,                    -- <user id>/<page id>.png in the pencil bucket
  task_count int not null default 0,
  memory_count int not null default 0,
  created_at timestamptz default now()
);
create index if not exists pencil_pages_user_idx on pencil_pages (user_id, created_at desc);
alter table pencil_pages enable row level security;
drop policy if exists "own pencil_pages" on pencil_pages;
create policy "own pencil_pages" on pencil_pages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table tasks add column if not exists pencil_page_id uuid references pencil_pages on delete set null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pencil', 'pencil', false, 10485760, array['image/png'])
on conflict (id) do nothing;

drop policy if exists "own pencil pages read" on storage.objects;
drop policy if exists "own pencil pages add" on storage.objects;
drop policy if exists "own pencil pages remove" on storage.objects;
create policy "own pencil pages read" on storage.objects for select to authenticated
  using (bucket_id = 'pencil' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own pencil pages add" on storage.objects for insert to authenticated
  with check (bucket_id = 'pencil' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own pencil pages remove" on storage.objects for delete to authenticated
  using (bucket_id = 'pencil' and (storage.foldername(name))[1] = (select auth.uid())::text);
