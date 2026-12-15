-- Pets: Hank's page becomes a page for every pet (dogs, cats and others), each with its own daily
-- checklist, meds, vet visits and weight. Each person keeps their own pets. Safe to run more than once.

alter table pets add column if not exists species text not null default 'dog';
alter table pets drop constraint if exists pets_species_check;
alter table pets add constraint pets_species_check check (species in ('dog','cat','other'));
alter table pets add column if not exists sort int not null default 0;
alter table pets drop constraint if exists pets_name_check;
alter table pets add constraint pets_name_check check (length(btrim(name)) between 1 and 40);
create index if not exists pets_user_sort_idx on pets (user_id, sort, created_at);
