-- Add JSON2Video v2 scene transition fields per shot

alter table public.ad_shots
  add column if not exists transition_style text not null default 'fade',
  add column if not exists transition_duration_sec numeric(3,2) not null default 0.35;
