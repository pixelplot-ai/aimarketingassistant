-- Refine Ad Creative Libraries:
-- 1. Add tone_tags, requires_human, and incompatible_narrative_slugs for coherent, brand-fit recipe compilation
-- 2. Remove narrow beverage/office-only example bias from prompt instructions
-- 3. Add authoritative_expert audio archetype for technical/B2B/professional brands

alter table public.ad_creative_hooks
  add column if not exists tone_tags text[] not null default '{}',
  add column if not exists incompatible_narrative_slugs text[] not null default '{}',
  add column if not exists requires_human boolean not null default false;

alter table public.ad_narrative_devices
  add column if not exists tone_tags text[] not null default '{}',
  add column if not exists requires_human boolean not null default false;

alter table public.ad_audio_styles
  add column if not exists tone_tags text[] not null default '{}';

alter table public.ad_motion_techniques
  add column if not exists requires_human boolean not null default false;

-- =====================================================================
-- 1. HOOKS: tone tags, incompatibilities, human requirements, domain-neutral copy
-- =====================================================================
update public.ad_creative_hooks
set
  tone_tags = array['bold', 'direct', 'premium', 'professional', 'technical'],
  incompatible_narrative_slugs = array[]::text[],
  requires_human = false
where slug = 'bold_color_interrupt';

update public.ad_creative_hooks
set
  tone_tags = array['professional', 'technical', 'warm', 'sensory', 'direct'],
  incompatible_narrative_slugs = array[]::text[],
  requires_human = false
where slug = 'hands_in_motion_open';

update public.ad_creative_hooks
set
  tone_tags = array['bold', 'direct', 'playful', 'warm'],
  incompatible_narrative_slugs = array['sensory_micro_ritual', 'craft_origin_to_home'],
  requires_human = true,
  prompt_instruction = 'Open right in the middle of urgent physical motion at second 0, authentic to the customer''s real environment — ZERO static warm-up. Let the viewer catch up to the story already in motion.'
where slug = 'in_medias_res_rush';

update public.ad_creative_hooks
set
  tone_tags = array['direct', 'professional', 'technical', 'bold', 'warm'],
  incompatible_narrative_slugs = array['same_room_polarity', 'chaos_to_calm_relief', 'comedic_escalation_payoff'],
  requires_human = false
where slug = 'instant_result_first';

update public.ad_creative_hooks
set
  tone_tags = array['direct', 'bold', 'professional', 'technical', 'warm'],
  incompatible_narrative_slugs = array['comedic_escalation_payoff', 'chaos_to_calm_relief', 'myth_bust_twist', 'same_room_polarity'],
  requires_human = false,
  prompt_instruction = 'Open with the offering entering the real workspace or environment decisively (placed, unboxed, slid onto a surface, or lifted into active position) to create immediate forward momentum.'
where slug = 'kinetic_unboxing_arrival';

update public.ad_creative_hooks
set
  tone_tags = array['premium', 'editorial', 'sensory', 'professional'],
  incompatible_narrative_slugs = array['comedic_escalation_payoff'],
  requires_human = false
where slug = 'light_switch_reveal';

update public.ad_creative_hooks
set
  tone_tags = array['premium', 'sensory', 'editorial', 'technical', 'professional'],
  incompatible_narrative_slugs = array['comedic_escalation_payoff'],
  requires_human = false
where slug = 'macro_mystery_pullback';

update public.ad_creative_hooks
set
  tone_tags = array['warm', 'playful', 'direct', 'professional'],
  incompatible_narrative_slugs = array['sensory_micro_ritual', 'craft_origin_to_home'],
  requires_human = true,
  prompt_instruction = 'Open on a crisp, universally recognizable 2-second everyday friction authentic to this customer''s actual domain (never generic office clichés unless the brand is for an office), played with realistic restraint and zero cartoon overacting.'
where slug = 'relatable_micro_fail';

update public.ad_creative_hooks
set
  tone_tags = array['sensory', 'premium', 'warm', 'technical'],
  incompatible_narrative_slugs = array['comedic_escalation_payoff', 'inner_monologue_contrast'],
  requires_human = false,
  prompt_instruction = 'Lead with one unmistakable tactile physical sound paired with tight visual detail authentic to this product or craft (seal break, crisp pour, tool snap, texture contact, material rustle) before any voiceover speaks.'
where slug = 'sound_first_asmr';

update public.ad_creative_hooks
set
  tone_tags = array['warm', 'professional', 'editorial', 'direct'],
  incompatible_narrative_slugs = array['comedic_escalation_payoff', 'sensory_micro_ritual'],
  requires_human = true,
  prompt_instruction = 'Open on an unguarded, honest 3-second moment of pause inside the customer''s real environment paired with one grounded, resonant opening sentence.'
where slug = 'uncomfortable_truth_mirror';

update public.ad_creative_hooks
set
  tone_tags = array['playful', 'bold'],
  incompatible_narrative_slugs = array['craft_origin_to_home', 'sensory_micro_ritual'],
  requires_human = true,
  prompt_instruction = 'Open on a calm ordinary moment abruptly punctuated by a tiny comedic surprise or ironic contrast (a raised eyebrow, a sudden pause, or a witty opening line that reframes what is on screen).'
where slug = 'unexpected_deadpan_twist';

update public.ad_creative_hooks
set
  tone_tags = array['editorial', 'premium', 'professional', 'warm'],
  incompatible_narrative_slugs = array['comedic_escalation_payoff'],
  requires_human = false,
  prompt_instruction = 'Open with a striking real-world physical metaphor rooted in the customer''s category (disorder yielding to precision, harsh conditions vs. protected calm, friction giving way to flow) — grounded and cinematic, never cheesy CGI.'
where slug = 'visual_metaphor_open';

-- =====================================================================
-- 2. NARRATIVE DEVICES: tone tags, human flags, domain-neutral copy
-- =====================================================================
update public.ad_narrative_devices
set
  tone_tags = array['warm', 'professional', 'direct', 'bold'],
  requires_human = false,
  prompt_instruction = 'Open in dense visual and acoustic pressure authentic to the category (competing demands, harsh conditions, hurried movement), then snap cleanly into focused control and physical calm the moment the offering takes over.'
where slug = 'chaos_to_calm_relief';

update public.ad_narrative_devices
set
  tone_tags = array['playful', 'bold'],
  requires_human = true
where slug = 'comedic_escalation_payoff';

update public.ad_narrative_devices
set
  tone_tags = array['premium', 'editorial', 'sensory', 'professional', 'technical'],
  requires_human = false
where slug = 'craft_origin_to_home';

update public.ad_narrative_devices
set
  tone_tags = array['warm', 'playful', 'direct'],
  requires_human = true
where slug = 'inner_monologue_contrast';

update public.ad_narrative_devices
set
  tone_tags = array['bold', 'direct', 'premium', 'professional'],
  requires_human = false,
  prompt_instruction = 'Move across 2 to 3 distinct real spaces from the customer''s actual world linked by one consistent physical action or visual anchor (a recurring tool, gesture, material, or brand-color detail) so cuts feel choreographed.'
where slug = 'match_cut_anchor';

update public.ad_narrative_devices
set
  tone_tags = array['technical', 'professional', 'direct', 'bold'],
  requires_human = false,
  prompt_instruction = 'Put the product or service through one believable, demanding real-world condition specific to this category and let it pass effortlessly with tangible visual proof.'
where slug = 'micro_challenge_test';

update public.ad_narrative_devices
set
  tone_tags = array['direct', 'bold', 'technical', 'professional', 'playful'],
  requires_human = false
where slug = 'myth_bust_twist';

update public.ad_narrative_devices
set
  tone_tags = array['warm', 'professional', 'editorial', 'premium'],
  requires_human = false,
  prompt_instruction = 'Keep the story anchored in ONE single physical location/decor, transforming its state and light from tense, dim, or problematic into clear, sunlit, and resolved so the viewer feels the transformation viscerally.',
  visual_motif_rule = 'Keep the exact same core location and visual anchor identical while shifting lighting temperature and physical order from tense/cool to clear/warm.'
where slug = 'same_room_polarity';

update public.ad_narrative_devices
set
  tone_tags = array['sensory', 'premium', 'editorial', 'warm'],
  requires_human = false,
  prompt_instruction = 'Turn a focused slice of real use into an absorbing physical sequence of tactile gestures, directional light, and authentic material textures from the brand''s world.',
  visual_motif_rule = 'Thread a consistent directional light signature and one recurring tactile material authentic to the product''s real environment through every shot.'
where slug = 'sensory_micro_ritual';

update public.ad_narrative_devices
set
  tone_tags = array['technical', 'professional', 'direct', 'sensory', 'bold'],
  requires_human = false
where slug = 'show_dont_tell_proof';

-- =====================================================================
-- 3. AUDIO STYLES: tone tags, domain-neutral foley + new technical authority style
-- =====================================================================
update public.ad_audio_styles
set
  tone_tags = array['sensory', 'premium', 'warm'],
  foley_direction = 'Hyper-crisp foreground tactile foley authentic to the real materials on screen (seal open, pour, texture contact, subtle air or surface interaction) mixed front and center.'
where slug = 'asmr_foley_first';

update public.ad_audio_styles
set
  tone_tags = array['premium', 'editorial', 'sensory', 'professional'],
  foley_direction = 'Soft natural ambiance and refined physical textures authentic to the setting (wind, footsteps, material movement, gentle tactile contact).'
where slug = 'cinematic_sparse_breath';

update public.ad_audio_styles
set
  tone_tags = array['warm', 'professional', 'direct', 'bold'],
  foley_direction = 'Layered real-world friction ambiance early in the spot cutting cleanly to calm environment tone and one crisp decisive tactile sound at the turning point.'
where slug = 'contrast_noise_to_calm';

update public.ad_audio_styles
set
  tone_tags = array['playful', 'bold'],
  foley_direction = 'Sharp punctuated real-world foley strictly from the objects and actions on screen, timed cleanly to visual beats.'
where slug = 'deadpan_ironic_calm';

update public.ad_audio_styles
set
  tone_tags = array['premium', 'editorial', 'sensory']
where slug = 'editorial_luxury_minimal';

update public.ad_audio_styles
set
  tone_tags = array['direct', 'bold', 'warm', 'professional', 'technical']
where slug = 'punchy_conversational';

update public.ad_audio_styles
set
  tone_tags = array['bold', 'direct', 'technical', 'professional', 'sensory']
where slug = 'rhythmic_foley_sync';

update public.ad_audio_styles
set
  tone_tags = array['warm', 'professional', 'direct']
where slug = 'warm_human_confidant';

insert into public.ad_audio_styles (
  slug, name, short_label,
  compatible_styles, compatible_approaches,
  voice_direction, foley_direction, music_direction, pacing_rule,
  weight, is_active, tone_tags
) values (
  'authoritative_expert',
  'Clear Technical Authority',
  'Expert Voice',
  array['lifestyle_demo', 'energetic_performance', 'transformation_service', 'cinematic_sensory'],
  array['fab', 'aida', 'pas', 'hook_proof_cta', 'bab'],
  'Crisp, composed, credible specialist voice — confident and factual, zero cheesy hype or forced jokes; speaks like an experienced pro who trusts real proof.',
  'Clean, grounded physical foley strictly tied to the real action, tools, and environment on screen.',
  'Modern understated rhythmic pulse with clean low-end confidence sitting smoothly beneath speech.',
  'Clear declarative sentences of 6-11 words calibrated to clip duration, finishing 0.4s before clip end.',
  12,
  true,
  array['technical', 'professional', 'direct']
)
on conflict (slug) do update set
  name = excluded.name,
  short_label = excluded.short_label,
  compatible_styles = excluded.compatible_styles,
  compatible_approaches = excluded.compatible_approaches,
  voice_direction = excluded.voice_direction,
  foley_direction = excluded.foley_direction,
  music_direction = excluded.music_direction,
  pacing_rule = excluded.pacing_rule,
  weight = excluded.weight,
  is_active = excluded.is_active,
  tone_tags = excluded.tone_tags;

-- =====================================================================
-- 4. MOTION TECHNIQUES: mark human-actor-dependent shots + de-bias wording
-- =====================================================================
update public.ad_motion_techniques
set requires_human = false;

update public.ad_motion_techniques
set requires_human = true
where slug in (
  'crash_zoom_reaction',
  'kinetic_walk_and_talk',
  'calm_wide_exhale',
  'detail_cut_action_sequence',
  'handheld_intimate_pov'
);

update public.ad_motion_techniques
set
  camera_prompt_snippet = '50mm lens executing a crisp decisive push-in onto the character''s eyes and authentic micro-reaction.',
  video_prompt_snippet = 'Hold natural motion for a beat, then punctuate the realization or turning point with a crisp decisive optical push-in as the character reacts subtly.'
where slug = 'crash_zoom_reaction';

-- =====================================================================
-- 5. PLAYBOOKS: align shot pacing range cleanly with 3-6s bounds
-- =====================================================================
update public.ad_creative_playbooks
set pacing_curve = 'Brisk, kinetic pacing (3-6s shots) combining snappy internal timecode micro-beats with 1 deliberate payoff beat.'
where creative_style = 'energetic_performance' and creative_approach = 'aida';
