-- Ad Studio no longer generates first-and-last-frame shots.
-- Existing first_last shots and library preferences become first_frame.

update public.ad_shots
set
  omni_mode = 'first_frame',
  end_image_prompt = null,
  end_frame_path = null
where omni_mode = 'first_last';

update public.ad_projects
set concept = replace(concept::text, '"omniMode": "first_last"', '"omniMode": "first_frame"')::jsonb
where concept::text like '%"omniMode": "first_last"%';

update public.ad_projects
set creative_recipe = replace(
  creative_recipe::text,
  '"preferredOmniMode": "first_last"',
  '"preferredOmniMode": "first_frame"'
)::jsonb
where creative_recipe::text like '%"preferredOmniMode": "first_last"%';

update public.ad_creative_hooks
set preferred_omni_mode = 'first_frame'
where preferred_omni_mode = 'first_last';

update public.ad_motion_techniques
set preferred_omni_mode = 'first_frame'
where preferred_omni_mode = 'first_last';

update public.ad_creative_playbooks
set
  narrative_spine = replace(narrative_spine, 'first_last', 'continuous'),
  pacing_curve = replace(pacing_curve, 'first_last', 'continuous'),
  visual_rhythm_rules = replace(visual_rhythm_rules, 'first_last', 'continuous'),
  set_dressing_rules = replace(set_dressing_rules, 'first_last', 'continuous'),
  anti_cliche_rules = replace(anti_cliche_rules, 'first_last', 'continuous'),
  beat_architecture = replace(beat_architecture::text, 'first_last', 'continuous')::jsonb
where narrative_spine like '%first_last%'
   or pacing_curve like '%first_last%'
   or visual_rhythm_rules like '%first_last%'
   or set_dressing_rules like '%first_last%'
   or anti_cliche_rules like '%first_last%'
   or beat_architecture::text like '%first_last%';

do $$
declare
  c_name text;
begin
  for c_name in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.ad_shots'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%omni_mode%'
  loop
    execute format('alter table public.ad_shots drop constraint %I', c_name);
  end loop;
end $$;

alter table public.ad_shots
  add constraint ad_shots_omni_mode_check
  check (omni_mode in ('first_frame', 'first_frame_with_refs', 'reference'));
