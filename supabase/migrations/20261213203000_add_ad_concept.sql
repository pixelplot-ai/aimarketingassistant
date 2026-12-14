-- Add concept blueprint on ad_projects and per-shot include_product_photo flag on ad_shots

alter table public.ad_projects
  add column if not exists concept jsonb;

alter table public.ad_shots
  add column if not exists include_product_photo boolean not null default true;
