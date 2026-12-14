-- Link list items to planner tasks: an item sent to Today/Week becomes a task, and checking
-- either one off checks off the other. Safe to run more than once.

alter table list_items add column if not exists task_id uuid references tasks on delete set null;
create unique index if not exists list_items_task_idx on list_items (task_id) where task_id is not null;

-- Send list items to the planner in one step. Runs as the signed-in person (RLS applies).
-- p_items: [{ "item_id": uuid, "plan_date": "YYYY-MM-DD" | null, "start_at": timestamptz | null }]
create or replace function plan_list_items(p_items jsonb) returns int
language plpgsql security invoker set search_path = public as $$
declare
  r jsonb;
  it list_items%rowtype;
  sec_title text;
  new_id uuid;
  n int := 0;
begin
  for r in select * from jsonb_array_elements(p_items) loop
    select * into it from list_items where id = (r->>'item_id')::uuid and not done;
    if not found then continue; end if;
    select title into sec_title from list_sections where id = it.section_id;
    if it.task_id is not null and exists (select 1 from tasks where id = it.task_id) then
      update tasks set plan_date = (r->>'plan_date')::date, start_at = (r->>'start_at')::timestamptz,
        status = 'todo', completed_at = null
      where id = it.task_id;
    else
      insert into tasks (title, area, plan_date, start_at, duration_min, source, notes)
      values (it.text, 'personal', (r->>'plan_date')::date, (r->>'start_at')::timestamptz, 30, 'lists', 'From ' || coalesce(sec_title, 'Lists'))
      returning id into new_id;
      update list_items set task_id = new_id where id = it.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Checked off on the planner -> crossed off on the list (and back).
create or replace function sync_task_to_list() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.status = 'done' and old.status is distinct from 'done' then
    update list_items set done = true, done_at = now() where task_id = new.id and not done;
  elsif old.status = 'done' and new.status in ('todo', 'doing') then
    update list_items set done = false, done_at = null where task_id = new.id and done;
  end if;
  if new.title is distinct from old.title then
    update list_items set text = new.title where task_id = new.id and text is distinct from new.title;
  end if;
  return null;
end $$;
drop trigger if exists tasks_sync_list on tasks;
create trigger tasks_sync_list after update of status, title on tasks
  for each row execute function sync_task_to_list();

-- Crossed off on the list -> done on the planner (and back).
create or replace function sync_list_to_task() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.task_id is null then return null; end if;
  if new.done and not old.done then
    update tasks set status = 'done', completed_at = now() where id = new.task_id and status <> 'done';
  elsif old.done and not new.done then
    update tasks set status = 'todo', completed_at = null where id = new.task_id and status = 'done';
  end if;
  if new.text is distinct from old.text then
    update tasks set title = new.text where id = new.task_id and title is distinct from new.text;
  end if;
  return null;
end $$;
drop trigger if exists list_items_sync_task on list_items;
create trigger list_items_sync_task after update of done, text on list_items
  for each row execute function sync_list_to_task();
