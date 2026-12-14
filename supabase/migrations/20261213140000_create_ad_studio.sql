-- Video Ad Studio Module Schema
-- Tables: ad_projects, ad_assets, ad_scenes, ad_shots, ad_render_jobs
-- Storage bucket: ad-studio

create or replace function public.set_ad_studio_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.ad_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_url text,
  title text not null default 'New Ad',
  status text not null default 'draft' check (
    status in (
      'draft',
      'extracted',
      'scripted',
      'storyboarding',
      'animating',
      'rendering',
      'completed',
      'failed'
    )
  ),
  brand_brief jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  visual_bible jsonb not null default '{}'::jsonb,
  sound_bible jsonb not null default '{}'::jsonb,
  final_video_path text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ad_projects_user_id_updated_idx
  on public.ad_projects (user_id, updated_at desc);

drop trigger if exists ad_projects_set_updated_at on public.ad_projects;
create trigger ad_projects_set_updated_at
  before update on public.ad_projects
  for each row execute function public.set_ad_studio_updated_at();

create table if not exists public.ad_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ad_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'other' check (
    kind in (
      'product_packshot',
      'product_angle',
      'product_lifestyle',
      'brand_logo',
      'character_sheet',
      'other'
    )
  ),
  label text not null default '',
  storage_path text not null,
  source_url text,
  mime_type text not null default 'image/png',
  is_selected boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists ad_assets_project_id_idx
  on public.ad_assets (project_id, sort_order);

create index if not exists ad_assets_user_id_idx
  on public.ad_assets (user_id);

create table if not exists public.ad_scenes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ad_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_index integer not null default 0,
  title text not null default '',
  role text not null default 'benefit' check (
    role in ('hook', 'problem', 'benefit', 'demo', 'proof', 'hero', 'cta')
  ),
  pacing text not null default 'medium' check (
    pacing in ('slow', 'medium', 'dynamic')
  ),
  narration_goal text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists ad_scenes_project_id_idx
  on public.ad_scenes (project_id, order_index);

create index if not exists ad_scenes_user_id_idx
  on public.ad_scenes (user_id);

create table if not exists public.ad_shots (
  id uuid primary key default gen_random_uuid(),
  scene_id uuid not null references public.ad_scenes(id) on delete cascade,
  project_id uuid not null references public.ad_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_index integer not null default 0,
  duration_sec integer not null default 5 check (duration_sec >= 3 and duration_sec <= 15),
  omni_mode text not null default 'first_frame' check (
    omni_mode in ('first_frame', 'first_frame_with_refs', 'first_last', 'reference')
  ),
  camera_movement text not null default '',
  image_prompt text not null default '',
  end_image_prompt text,
  video_prompt text not null default '',
  audio_direction text not null default '',
  overlay_text text not null default '',
  audio_volume numeric(4,2) not null default 1.00 check (audio_volume >= 0 and audio_volume <= 10),
  ref_asset_ids uuid[] not null default '{}'::uuid[],
  start_frame_path text,
  end_frame_path text,
  image_status text not null default 'pending' check (
    image_status in ('pending', 'generating', 'ready', 'failed')
  ),
  image_error text,
  video_path text,
  video_status text not null default 'pending' check (
    video_status in ('pending', 'queued', 'processing', 'succeeded', 'failed')
  ),
  provider_task_id text,
  seed integer,
  video_error text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ad_shots_project_id_idx
  on public.ad_shots (project_id, order_index);

create index if not exists ad_shots_scene_id_idx
  on public.ad_shots (scene_id, order_index);

create index if not exists ad_shots_user_id_idx
  on public.ad_shots (user_id);

create index if not exists ad_shots_provider_task_id_idx
  on public.ad_shots (provider_task_id)
  where provider_task_id is not null;

drop trigger if exists ad_shots_set_updated_at on public.ad_shots;
create trigger ad_shots_set_updated_at
  before update on public.ad_shots
  for each row execute function public.set_ad_studio_updated_at();

create table if not exists public.ad_render_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ad_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'json2video',
  provider_project_id text,
  webhook_token text not null,
  manifest jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (
    status in ('queued', 'processing', 'succeeded', 'failed')
  ),
  output_path text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ad_render_jobs_project_id_idx
  on public.ad_render_jobs (project_id, created_at desc);

create index if not exists ad_render_jobs_user_id_idx
  on public.ad_render_jobs (user_id);

create index if not exists ad_render_jobs_provider_project_id_idx
  on public.ad_render_jobs (provider_project_id)
  where provider_project_id is not null;

drop trigger if exists ad_render_jobs_set_updated_at on public.ad_render_jobs;
create trigger ad_render_jobs_set_updated_at
  before update on public.ad_render_jobs
  for each row execute function public.set_ad_studio_updated_at();

-- Row Level Security
alter table public.ad_projects enable row level security;
alter table public.ad_assets enable row level security;
alter table public.ad_scenes enable row level security;
alter table public.ad_shots enable row level security;
alter table public.ad_render_jobs enable row level security;

drop policy if exists ad_projects_owner_all on public.ad_projects;
create policy ad_projects_owner_all on public.ad_projects
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists ad_assets_owner_all on public.ad_assets;
create policy ad_assets_owner_all on public.ad_assets
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists ad_scenes_owner_all on public.ad_scenes;
create policy ad_scenes_owner_all on public.ad_scenes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists ad_shots_owner_all on public.ad_shots;
create policy ad_shots_owner_all on public.ad_shots
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists ad_render_jobs_owner_all on public.ad_render_jobs;
create policy ad_render_jobs_owner_all on public.ad_render_jobs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Private Storage bucket for Ad Studio assets, frames, clips, and renders
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ad-studio',
  'ad-studio',
  false,
  104857600,
  array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'video/mp4', 'video/quicktime']
)
on conflict (id) do nothing;

drop policy if exists ad_studio_storage_owner_select on storage.objects;
create policy ad_studio_storage_owner_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ad-studio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists ad_studio_storage_owner_insert on storage.objects;
create policy ad_studio_storage_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ad-studio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists ad_studio_storage_owner_update on storage.objects;
create policy ad_studio_storage_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ad-studio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'ad-studio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists ad_studio_storage_owner_delete on storage.objects;
create policy ad_studio_storage_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ad-studio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
