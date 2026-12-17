-- Linked tasks: a task can be a step of another (parent_id, synced with Notion's Parent Task) and can
-- wait on another (after_id, Life Hub only). Safe to run more than once.

alter table tasks add column if not exists parent_id uuid references tasks on delete set null;
alter table tasks add column if not exists after_id uuid references tasks on delete set null;
create index if not exists tasks_parent_idx on tasks (parent_id) where parent_id is not null;
create index if not exists tasks_after_idx on tasks (after_id) where after_id is not null;

-- Both links point at the same person's task, never at itself, and never round in a circle.
create or replace function tasks_check_links() returns trigger
language plpgsql security invoker set search_path = public as $$
declare
  cur uuid;
  n int;
begin
  if new.parent_id is not null then
    if new.parent_id = new.id then raise exception 'a task can''t be its own step'; end if;
    if not exists (select 1 from tasks t where t.id = new.parent_id and t.user_id = new.user_id) then
      raise exception 'parent task not found';
    end if;
    cur := new.parent_id; n := 0;
    while cur is not null and n < 50 loop
      if cur = new.id then raise exception 'those tasks would be steps of each other'; end if;
      select parent_id into cur from tasks where id = cur;
      n := n + 1;
    end loop;
  end if;
  if new.after_id is not null then
    if new.after_id = new.id then raise exception 'a task can''t wait on itself'; end if;
    if not exists (select 1 from tasks t where t.id = new.after_id and t.user_id = new.user_id) then
      raise exception 'task to wait on not found';
    end if;
    cur := new.after_id; n := 0;
    while cur is not null and n < 50 loop
      if cur = new.id then raise exception 'those tasks would wait on each other'; end if;
      select after_id into cur from tasks where id = cur;
      n := n + 1;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists tasks_check_links on tasks;
create trigger tasks_check_links before insert or update of parent_id, after_id, user_id on tasks
  for each row execute function tasks_check_links();
