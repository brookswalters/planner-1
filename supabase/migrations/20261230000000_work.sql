-- Phase 3 (6C5): Work + Career. A wins log (one line a day, tagged), an on-call log that doubles as a
-- personal runbook (searchable), a BA project notebook (requirements, decisions, open questions,
-- stakeholders), and skills to learn with one small task a week. Owner-only. Work data never leaves
-- Supabase except into a Claude prompt the owner triggers (résumé bullets). Safe to run more than once.

create table if not exists work_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  manager text,                      -- who the 1:1 is with (shown as "your 1:1 with <manager>")
  last_one_on_one date,              -- "wins since my last 1:1" starts the day after this
  work_page_url text check (work_page_url ~ '^https://'),        -- Notion links (opened, never read)
  one_on_one_url text check (one_on_one_url ~ '^https://'),
  meeting_notes_url text check (meeting_notes_url ~ '^https://'),
  job_hunt_url text check (job_hunt_url ~ '^https://'),
  updated_at timestamptz default now()
);

create table if not exists work_wins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  text text not null check (length(btrim(text)) between 1 and 500),
  tags text[] not null default '{}'
    check (tags <@ array['ticket','report','ERP','on-call','project','people']::text[]),
  created_at timestamptz default now()
);
create index if not exists work_wins_user_day_idx on work_wins (user_id, day desc);

create table if not exists oncall_incidents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  happened_on date not null,
  system text not null default 'other' check (system in ('M2K','WMS','SSRS','KACE','other')),
  system_other text check (length(system_other) <= 60),
  symptom text not null check (length(btrim(symptom)) between 1 and 1000),
  root_cause text check (length(root_cause) <= 2000),
  fix text check (length(fix) <= 4000),
  minutes int check (minutes between 1 and 10080),   -- time to resolve
  search tsvector generated always as (
    to_tsvector('english',
      system || ' ' || coalesce(system_other, '') || ' ' || symptom || ' ' || coalesce(root_cause, '') || ' ' || coalesce(fix, ''))
  ) stored,
  created_at timestamptz default now()
);
create index if not exists oncall_user_idx on oncall_incidents (user_id, happened_on desc);
create index if not exists oncall_search_idx on oncall_incidents using gin (search);

create table if not exists ba_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  notes_url text check (notes_url ~ '^https://'),    -- the project's Notion meeting notes (stay in Notion)
  active boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists ba_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  project_id uuid not null references ba_projects on delete cascade,
  kind text not null check (kind in ('requirement','decision','question','stakeholder')),
  title text not null check (length(btrim(title)) between 1 and 300),  -- requirement, what was decided, the question, a name
  details text check (length(details) <= 4000),       -- notes, the answer, a stakeholder's role
  who text check (length(who) <= 120),                -- decided by / ask whom / department
  on_date date,                                       -- decided on / answered on
  status text not null default 'open'
    check (status in ('open','asked','answered','proposed','agreed','done','dropped','active')),
  sort int not null default 0,
  created_at timestamptz default now()
);
create index if not exists ba_items_project_idx on ba_items (project_id, kind, sort);

create table if not exists skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  why text check (length(why) <= 500),
  weekday smallint not null default 5 check (weekday between 0 and 6),  -- 0 = Monday ... 6 = Sunday
  minutes int not null default 30 check (minutes between 10 and 240),
  status text not null default 'active' check (status in ('active','paused','done')),
  sort int not null default 0,
  created_at timestamptz default now()
);

create table if not exists skill_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  skill_id uuid not null references skills on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  done_on date,
  sort int not null default 0,
  created_at timestamptz default now()
);
create index if not exists skill_steps_skill_idx on skill_steps (skill_id, sort);

-- Résumé bullets Claude wrote from chosen wins (kept so they're on every device; copy to Job Hunt).
create table if not exists resume_bullets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  text text not null check (length(btrim(text)) between 1 and 400),
  win_ids uuid[] not null default '{}',
  created_at timestamptz default now()
);

do $$
declare t text;
begin
  foreach t in array array['work_settings','work_wins','oncall_incidents','ba_projects','ba_items','skills','skill_steps','resume_bullets'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- Items and steps must hang off the owner's own project / skill.
create or replace function work_own_parent() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if tg_table_name = 'ba_items' then
    if not exists (select 1 from ba_projects p where p.id = new.project_id and p.user_id = new.user_id) then
      raise exception 'project not found';
    end if;
  else
    if not exists (select 1 from skills s where s.id = new.skill_id and s.user_id = new.user_id) then
      raise exception 'skill not found';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ba_items_own on ba_items;
create trigger ba_items_own before insert or update of project_id, user_id on ba_items
  for each row execute function work_own_parent();
drop trigger if exists skill_steps_own on skill_steps;
create trigger skill_steps_own before insert or update of skill_id, user_id on skill_steps
  for each row execute function work_own_parent();

alter table tasks add column if not exists ba_item_id uuid references ba_items on delete set null;
alter table tasks add column if not exists skill_id uuid references skills on delete cascade;
alter table tasks add column if not exists skill_step_id uuid references skill_steps on delete set null;

-- "Seen this before?": on-call entries matching any of the words, best match first.
create or replace function oncall_search(p_text text, p_limit int default 5)
returns setof oncall_incidents
language sql stable security invoker set search_path = public as $$
  with q as (
    select to_tsquery('english', string_agg(quote_literal(w) || ':*', ' | ')) as tq
    from (
      select distinct w from regexp_split_to_table(lower(coalesce(p_text, '')), '[^a-z0-9]+') as w
      where length(w) >= 3 limit 40
    ) words
  )
  select i.* from oncall_incidents i, q
  where q.tq is not null and i.search @@ q.tq
  order by ts_rank(i.search, q.tq) desc, i.happened_on desc
  limit least(greatest(coalesce(p_limit, 5), 1), 50)
$$;

-- On each active skill's weekday, its next step becomes a Work task (one a week, one open at a time).
-- With no steps left, the task is simply "<skill> · <minutes> min". Runs as the caller; the daily cron
-- (service role) does everyone.
create or replace function learning_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare r record; st skill_steps; n int := 0; monday date := p_today - (extract(isodow from p_today)::int - 1);
begin
  for r in
    select s.* from skills s
    where s.status = 'active' and s.weekday = extract(isodow from p_today)::int - 1
      and not exists (select 1 from tasks t where t.skill_id = s.id and (t.status in ('todo','doing') or t.plan_date >= monday))
  loop
    select * into st from skill_steps where skill_id = r.id and done_on is null order by sort, created_at limit 1;
    insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, skill_id, skill_step_id)
    values (r.user_id,
            case when st.id is null then r.name || ' · ' || r.minutes || ' min' else r.name || ': ' || st.title end,
            'work', p_today, 3, r.minutes, 'work', r.id, st.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Finishing a learning task finishes its step (and un-finishing undoes it). Finishing an
-- "Ask ..." task moves its open question to "asked".
create or replace function work_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
declare d date;
begin
  if new.status is not distinct from old.status then return new; end if;
  d := (coalesce(new.completed_at, now()) at time zone 'America/Chicago')::date;
  if new.skill_step_id is not null then
    if new.status = 'done' then
      update skill_steps set done_on = d where id = new.skill_step_id and done_on is null;
    elsif old.status = 'done' then
      update skill_steps set done_on = null where id = new.skill_step_id;
    end if;
  end if;
  if new.ba_item_id is not null then
    if new.status = 'done' then
      update ba_items set status = 'asked' where id = new.ba_item_id and kind = 'question' and status = 'open';
    elsif old.status = 'done' then
      update ba_items set status = 'open' where id = new.ba_item_id and kind = 'question' and status = 'asked';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tasks_work_done on tasks;
create trigger tasks_work_done after update of status on tasks
  for each row execute function work_task_done();
