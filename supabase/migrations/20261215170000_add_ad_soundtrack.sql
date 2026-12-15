-- One continuous instrumental bed per ad, mixed at render time.
-- Clip audio stays voice + foley. musicBedStyle in sound_bible is the brief.

alter table public.ad_projects
  add column if not exists soundtrack_path text,
  add column if not exists soundtrack_status text not null default 'pending',
  add column if not exists soundtrack_error text,
  add column if not exists soundtrack_duration_sec numeric(5, 2),
  add column if not exists soundtrack_prompt text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'ad_projects_soundtrack_status_check'
      and conrelid = 'public.ad_projects'::regclass
  ) then
    alter table public.ad_projects
      add constraint ad_projects_soundtrack_status_check
      check (soundtrack_status in ('pending', 'generating', 'ready', 'failed'));
  end if;
end $$;

update storage.buckets
set allowed_mime_types = array[
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/svg+xml',
  'video/mp4',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav'
]
where id = 'ad-studio';
