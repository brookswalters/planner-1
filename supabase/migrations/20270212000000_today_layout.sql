-- Customize Today: which tiles show and in what order, saved on your profile so every device matches.
-- Shape: {"order": ["due", "habits", ...], "hidden": ["cards", ...]}. Owner-only (profiles RLS). Safe to run twice.
alter table profiles add column if not exists today_layout jsonb
  check (today_layout is null or (jsonb_typeof(today_layout) = 'object' and pg_column_size(today_layout) < 8000));
notify pgrst, 'reload schema';
