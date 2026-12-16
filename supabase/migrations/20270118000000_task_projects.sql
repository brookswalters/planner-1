-- Work tasks can belong to one of your Work projects (the BA project notebook), and that project
-- syncs to Notion's Projects database. Safe to run more than once.

alter table tasks add column if not exists project_id uuid references ba_projects on delete set null;
create index if not exists tasks_project_idx on tasks (project_id) where project_id is not null;

-- The Notion page a project is linked to (found by name or created by the sync).
alter table ba_projects add column if not exists notion_page_id text;
create unique index if not exists ba_projects_notion_uq on ba_projects (user_id, notion_page_id) where notion_page_id is not null;

-- A task's project must be the same person's.
create or replace function tasks_own_project() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.project_id is not null
     and not exists (select 1 from ba_projects p where p.id = new.project_id and p.user_id = new.user_id) then
    raise exception 'project not found';
  end if;
  return new;
end $$;
drop trigger if exists tasks_own_project on tasks;
create trigger tasks_own_project before insert or update of project_id, user_id on tasks
  for each row execute function tasks_own_project();
