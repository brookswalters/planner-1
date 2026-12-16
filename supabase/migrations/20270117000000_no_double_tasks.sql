-- No more doubled automatic tasks (bills, birthdays, pet doses, upkeep, ...).
-- The app made the day's automatic tasks on first open with one call per kind. If the app reloaded
-- partway through (or two devices opened at once) a kind could run twice at the same moment, and
-- both runs added the same task. Now one call runs them all, one run at a time.
-- Safe to run more than once.

create or replace function daily_tasks(p_today date) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  steps text[] := array['rollover_tasks', 'pet_due_tasks', 'people_date_tasks', 'money_tasks', 'upkeep_tasks',
                        'meal_tasks', 'learning_tasks', 'trip_tasks', 'health_due_tasks', 'car_due_tasks',
                        'event_series_fill', 'gym_tasks', 'house_tasks'];
  f text;
  r jsonb;
  out jsonb := '{}';
begin
  -- Wait for any other run (another device, a reload, the nightly job) to finish first, so this one
  -- sees what it added and skips it.
  perform pg_advisory_xact_lock(hashtext('lifehub:daily_tasks'));
  foreach f in array steps loop
    begin
      execute format('select to_jsonb(%I($1))', f) into r using p_today;
      out := out || jsonb_build_object(f, r);
    exception when others then
      -- One kind failing (or not set up yet) doesn't stop the rest.
      raise warning 'daily_tasks: % failed: %', f, sqlerrm;
      out := out || jsonb_build_object(f, null);
    end;
  end loop;
  return out;
end $$;

grant execute on function daily_tasks(date) to authenticated;

-- Clean up copies already made that way: an open automatic task with the same title, kind and day as
-- another made within two minutes of it. If you checked one off, the open copy goes; if both are
-- open, the first one is kept. Tasks you typed in, lists,
-- Notion and Card Vault are never touched.
delete from tasks t
where t.status <> 'done'
  and t.source not in ('app', 'dump', 'lists', 'manual', 'shortcut', 'screenshot', 'notion', 'card-vault')
  and t.notion_page_id is null
  and exists (
    select 1 from tasks o
    where o.user_id = t.user_id
      and o.id <> t.id
      and o.title = t.title
      and o.area = t.area
      and o.source is not distinct from t.source
      and o.plan_date is not distinct from t.plan_date
      and o.start_at is not distinct from t.start_at
      and o.money_entry_id is not distinct from t.money_entry_id
      and abs(extract(epoch from (o.created_at - t.created_at))) < 120
      -- the twin was checked off, or both are open and the twin came first
      and (o.status = 'done' or (o.status <> 'done' and (o.created_at, o.id) < (t.created_at, t.id)))
  );
