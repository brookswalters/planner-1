-- How much a tab book lets you bet (its credit limit). Owner-only, like the rest of Picks. Safe to run more than once.

alter table sports_books add column if not exists credit_limit numeric(10,2);
do $$ begin
  alter table sports_books add constraint sports_books_credit_limit_check check (credit_limit is null or (credit_limit >= 0 and credit_limit <= 1000000));
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
