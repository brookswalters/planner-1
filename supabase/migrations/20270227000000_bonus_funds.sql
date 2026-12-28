-- Picks paid with bonus funds that pay back like cash (the stake comes back on a win), beside cash and free bets.
-- Owner-only, like the rest of Picks. Safe to run more than once.

alter table sports_picks drop constraint if exists sports_picks_funding_check;
alter table sports_picks add constraint sports_picks_funding_check check (funding in ('cash', 'bonus', 'bonus_cash'));

notify pgrst, 'reload schema';
