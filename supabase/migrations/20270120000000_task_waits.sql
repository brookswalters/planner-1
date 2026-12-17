-- A task can wait on several tasks (wait_ids); it's ⏳ until all of them are done. Replaces the single
-- after_id link, which is copied over and left in place. Life Hub only (not synced to Notion).
-- Safe to run more than once.

alter table tasks add column if not exists wait_ids uuid[] not null default '{}';
update tasks set wait_ids = array[after_id] where after_id is not null and wait_ids = '{}';
create index if not exists tasks_wait_ids_idx on tasks using gin (wait_ids) where wait_ids <> '{}';

-- Each one is the same person's task, never itself, at most 20, and never round in a circle.
create or replace function tasks_check_waits() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if cardinality(new.wait_ids) = 0 then return new; end if;
  if cardinality(new.wait_ids) > 20 then raise exception 'a task can wait on at most 20 others'; end if;
  if new.id = any(new.wait_ids) then raise exception 'a task can''t wait on itself'; end if;
  if exists (
    select 1 from unnest(new.wait_ids) w
    where not exists (select 1 from tasks t where t.id = w and t.user_id = new.user_id)
  ) then
    raise exception 'task to wait on not found';
  end if;
  if exists (
    with recursive r(id, depth) as (
      select w, 1 from unnest(new.wait_ids) w
      union
      select x.w, r.depth + 1
      from r join tasks t on t.id = r.id cross join lateral unnest(t.wait_ids) as x(w)
      where r.depth < 50
    )
    select 1 from r where r.id = new.id
  ) then
    raise exception 'those tasks would wait on each other';
  end if;
  return new;
end $$;
drop trigger if exists tasks_check_waits on tasks;
create trigger tasks_check_waits before insert or update of wait_ids, user_id on tasks
  for each row execute function tasks_check_waits();
