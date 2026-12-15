-- Playback in-point and mix level. The MP3 stays whole.
-- soundtrack_volume is 0–100. 32 matches the previous fixed mix (0.32).
alter table public.ad_projects
  add column if not exists soundtrack_start_sec numeric(6, 2) not null default 0;

alter table public.ad_projects
  add column if not exists soundtrack_volume numeric(5, 2) not null default 32;
