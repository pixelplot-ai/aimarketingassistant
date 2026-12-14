-- Add reusable scene decors and scene characters to ad_projects and link them from ad_scenes

alter table public.ad_projects
  add column if not exists scene_decors jsonb not null default '[]'::jsonb,
  add column if not exists scene_characters jsonb not null default '[]'::jsonb;

alter table public.ad_scenes
  add column if not exists decor_id text,
  add column if not exists character_ids jsonb not null default '[]'::jsonb;
