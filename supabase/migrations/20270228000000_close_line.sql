-- The closing number (spread or total, for your side) next to the closing odds, so a pick shows how many
-- points it beat the close by. Filled from your own model's feed when a game is linked. Owner-only, like
-- the rest of Picks. Safe to run more than once.

alter table sports_picks add column if not exists close_line numeric(5,1);
do $$ begin
  alter table sports_picks add constraint sports_picks_close_line_check check (close_line is null or (close_line >= -100 and close_line <= 400));
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
