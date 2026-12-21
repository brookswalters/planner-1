-- Phase 3 (6A): Money. The Money Forecast app (checking balance, cushion, dated entries you check off,
-- recurring bills and paychecks) and the Finance Dashboard (accounts, bills and subscriptions, spending
-- vs budget, income vs spending, savings goals) in one place. Everything is owner-only: each person
-- (the owner, your person) sets up and sees only their own. Never sent to Claude. Safe to run more than once.

-- One row per person: set up yet, the cushion to keep in checking, which account is checking.
create table if not exists money_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  cushion numeric not null default 1500,
  checking_account_id uuid,
  set_up_at timestamptz,
  updated_at timestamptz default now()
);

-- Checking, savings, cards, 0% payment plans, loans and other balances (Cards + Accounts).
create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  kind text not null default 'other' check (kind in ('checking','savings','card','plan','loan','betting','other')),
  balance numeric not null default 0,          -- what's in it, or what's owed on it
  as_of date,
  due_day smallint check (due_day between 1 and 31),
  credit_limit numeric,
  apr numeric,
  promo_apr_ends date,
  note text,
  sort int not null default 0,
  archived boolean not null default false,
  updated_at timestamptz default now()
);
create index if not exists accounts_user_idx on accounts (user_id, sort);

-- Recurring money: monthly bills and subscriptions, card payments, paychecks every 2 weeks, savings.
-- amount is signed (money out is negative); 0 means it varies (card payments) and gets flagged.
create table if not exists money_recurring (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  amount numeric not null default 0,
  kind text not null default 'bill' check (kind in ('bill','card','income','savings','oneoff')),
  freq text not null default 'monthly' check (freq in ('monthly','biweekly')),
  day smallint check (day between 1 and 31),    -- monthly
  anchor date,                                   -- biweekly: any recent date it happened
  end_on date,
  category text,
  autopay boolean not null default false,
  share numeric,                                 -- your share when it's split (for the budget)
  split_with text,
  in_forecast boolean not null default true,     -- false: charged to a card, not paid from checking
  account_id uuid references accounts on delete set null,  -- the card or loan it pays down
  active boolean not null default true,
  created_at timestamptz default now()
);
create index if not exists money_recurring_user_idx on money_recurring (user_id);

-- The forecast: dated money in and out of checking. Checking one off means it cleared; "Update
-- balance" settles cleared ones so they drop off the list (kept for the weekly review).
create table if not exists money_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  recurring_id uuid references money_recurring on delete set null,
  account_id uuid references accounts on delete set null,
  on_date date not null,
  name text not null,
  amount numeric not null default 0,
  kind text not null default 'bill' check (kind in ('bill','card','income','savings','oneoff')),
  note text,
  done boolean not null default false,
  cleared_on date,
  settled boolean not null default false,
  created_at timestamptz default now()
);
create index if not exists money_entries_user_idx on money_entries (user_id, on_date);
create unique index if not exists money_entries_recurring_day on money_entries (recurring_id, on_date) where recurring_id is not null;

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  posted_on date not null,
  description text not null default '',
  category text not null default 'Other',
  amount numeric not null,                       -- spending negative, money in positive
  account text,
  source text not null default 'manual' check (source in ('manual','csv','rocket','import','bill')),
  import_key text,                               -- for skipping duplicates on re-import
  created_at timestamptz default now()
);
create index if not exists transactions_user_idx on transactions (user_id, posted_on desc);
-- Not partial, so CSV imports can upsert on it (rows without a key never collide: nulls are distinct).
drop index if exists transactions_import_key;
create unique index transactions_import_key on transactions (user_id, import_key);

create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  category text not null,
  monthly numeric not null default 0,
  unique (user_id, category)
);

create table if not exists money_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  kind text not null default 'save' check (kind in ('save','payoff')),
  target numeric,
  saved numeric not null default 0,
  target_date date,
  per_paycheck numeric,
  note text,
  created_at timestamptz default now()
);

do $$
declare t text;
begin
  foreach t in array array['money_settings','accounts','money_recurring','money_entries','transactions','budgets','money_goals'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- Goals tie-in: which spending category a quit goal is about (e.g. Sports Betting), for "spent this month".
alter table goals add column if not exists money_category text;

-- Bills -> tasks.
alter table tasks add column if not exists money_entry_id uuid references money_entries on delete set null;

-- "Pay <bill> ($X)" Money tasks 3 days before a bill or card payment is due (not autopay), once each,
-- and the Sunday money check-in. Called on first open of the day and by the daily cron.
create or replace function money_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare r record; n int := 0; k int := 0; amt text;
begin
  for r in
    select e.*, coalesce(mr.autopay, false) as autopay
    from money_entries e left join money_recurring mr on mr.id = e.recurring_id
    where e.kind in ('bill','card') and not e.done and not e.settled
      and e.on_date - p_today <= 3 and e.on_date >= p_today - 7
      and not exists (select 1 from tasks t where t.money_entry_id = e.id)
  loop
    continue when r.autopay;
    amt := case when r.amount = 0 then 'amount?' else '$' || trim(to_char(abs(r.amount), 'FM999,999,990.00')) end;
    insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, money_entry_id)
    values (r.user_id, left('Pay ' || r.name || ' (' || amt || ')', 200), 'money', p_today,
            case when r.on_date <= p_today then 1 else 2 end, 10, 'money', r.id);
    n := n + 1;
  end loop;

  if extract(dow from p_today) = 0 then
    insert into tasks (user_id, title, area, plan_date, priority, duration_min, source)
    select s.user_id, '5 min: review spending + update balances', 'money', p_today, 2, 5, 'money'
    from money_settings s
    where s.set_up_at is not null
      and not exists (select 1 from tasks t where t.user_id = s.user_id and t.source = 'money'
                      and t.plan_date = p_today and t.title = '5 min: review spending + update balances');
    get diagnostics k = row_count;
    n := n + k;
  end if;
  return n;
end $$;

-- Checking off a "Pay ..." task clears its forecast entry (and un-checking puts it back).
create or replace function money_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.money_entry_id is null or new.status is not distinct from old.status then return new; end if;
  if new.status = 'done' then
    update money_entries set done = true,
      cleared_on = (coalesce(new.completed_at, now()) at time zone 'America/Chicago')::date
    where id = new.money_entry_id and not done;
  elsif old.status = 'done' then
    update money_entries set done = false, cleared_on = null where id = new.money_entry_id and not settled;
  end if;
  return new;
end $$;
drop trigger if exists tasks_money_task_done on tasks;
create trigger tasks_money_task_done after update of status on tasks
  for each row execute function money_task_done();
