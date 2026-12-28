-- Sportsbooks that run a tab: the balance can go below $0, and you square up on a set day
-- once you're up or down by a set amount. Owner-only, like the rest of Picks. Safe to run more than once.

alter table sports_books add column if not exists tab boolean not null default false;
alter table sports_books add column if not exists settle_dow smallint;
alter table sports_books add column if not exists settle_at numeric(10,2);
-- Free play the book adds when you pay in, as a percent of the payment (e.g. 50).
alter table sports_books add column if not exists free_play_pct numeric(5,2);
do $$ begin
  alter table sports_books add constraint sports_books_settle_dow_check check (settle_dow is null or settle_dow between 0 and 6);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table sports_books add constraint sports_books_settle_at_check check (settle_at is null or (settle_at >= 0 and settle_at <= 1000000));
exception when duplicate_object then null; end $$;

-- A tab's balance can be negative (you owe). Books without a tab still can't go below $0 (the app checks).
alter table sports_balances drop constraint if exists sports_balances_balance_check;
alter table sports_balances add constraint sports_balances_balance_check check (balance >= -1000000 and balance <= 100000000);

do $$ begin
  alter table sports_books add constraint sports_books_free_play_pct_check check (free_play_pct is null or (free_play_pct >= 0 and free_play_pct <= 500));
exception when duplicate_object then null; end $$;

-- On a tab the free play sits beside the balance (which can be $0 or less), so bonus no longer has to fit
-- inside it here; for other books the app still keeps bonus within the balance.
alter table sports_balances drop constraint if exists sports_balances_bonus_check;
alter table sports_balances add constraint sports_balances_bonus_check check (bonus is null or (bonus >= 0 and bonus <= 1000000));

notify pgrst, 'reload schema';
