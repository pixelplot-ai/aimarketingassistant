-- Support multiple per-shot image prompts and generated reference frame paths

alter table public.ad_shots
  add column if not exists image_prompts jsonb not null default '[]'::jsonb,
  add column if not exists generated_frame_paths jsonb not null default '[]'::jsonb;
