alter table public.ad_projects
  drop constraint if exists ad_projects_status_check;

alter table public.ad_projects
  add constraint ad_projects_status_check check (
    status in (
      'draft',
      'extracted',
      'scripting',
      'scripted',
      'storyboarding',
      'animating',
      'rendering',
      'completed',
      'failed'
    )
  );
