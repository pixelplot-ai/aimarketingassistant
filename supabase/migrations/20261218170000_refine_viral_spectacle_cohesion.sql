-- Refine 'viral_spectacle' creative libraries for story cohesion, contrast pacing,
-- grounded physical realism (zero AI sci-fi slop), and Lyria-safe music directions.

-- =====================================================================
-- 1. UPDATE viral_spectacle PLAYBOOKS: 1 World, 1 Twist, Max 2 Spectacle Peaks
-- =====================================================================
update public.ad_creative_playbooks
set
  narrative_spine = 'Stop the scroll in second 0 with ONE unexpected real-world visual twist, carry that exact premise cleanly through ONE cohesive space into undeniable visual outcome proof, and close on a sharp hero CTA with zero filler.',
  set_dressing_rules = 'ONE cohesive, photorealistic real-world architectural or urban space with clean 360-degree sightlines, real sunlight/directional shadows, tactile materials, and disciplined 60-30-10 brand color accents — never teleport to unrelated sci-fi rooms.',
  pacing_curve = 'Contrast pacing (the 1-1-2 rule): 3-4s spectacle hook peak -> clean readable 4-5s proof/demo beat -> 5-6s signature orbital or speed-ramp hero peak -> crisp 3-4s CTA close.',
  visual_rhythm_rules = 'Use AT MOST 2 radical TikTok camera peaks (Opening Hook + Hero Payoff) and keep connective proof/CTA shots clean and grounded so the viewer breathes, follows cause-and-effect, and remembers the product.',
  anti_cliche_rules = 'Never stack 4 unrelated VFX stunts or teleport between disconnected worlds. Strictly forbid floating holographic UI text, unexplained neon laser beams, mid-shot room morphs, and static levitating humans. Never write generic hype slogans.'
where creative_style = 'viral_spectacle' and creative_approach = 'hook_proof_cta';

update public.ad_creative_playbooks
set
  narrative_spine = 'Open on ONE intriguing visual premise inside a grounded real-world space, execute ONE clean optical or narrative twist that reframes it around the product''s concrete benefit, prove the real outcome clearly, and close with a sharp ask.',
  set_dressing_rules = 'ONE continuous photorealistic architectural/public setting (or two physically adjacent zones of the exact same building with identical lighting) with strong vertical depth and crisp 60-30-10 brand accents.',
  pacing_curve = 'Contrast pacing: 3-4s intriguing opening peak -> 4-5s clean twist-and-demo clarity -> 5-6s signature hero payoff move -> 3-4s composed CTA.',
  visual_rhythm_rules = 'Pair 1 opening spectacle move and 1 hero payoff move (top-down, FPV, or 180°/360° orbit) with clean, readable middle shots linked by clear visual continuity.',
  anti_cliche_rules = 'Never pile multiple gimmicks (laser + levitation + bullet-time + holograms) into one ad. No floating holographic UI text, no stiff floating people, no sudden world teleports, no generic corporate clichés.'
where creative_style = 'viral_spectacle' and creative_approach = 'aida';

update public.ad_creative_playbooks
set
  narrative_spine = 'Literalize the buyer''s core pain into ONE unforgettable physical metaphor inside a real space, keep the camera grounded on the real cause-and-effect fix as the product resolves that exact metaphor cleanly, and finish with a confident offer/CTA.',
  set_dressing_rules = 'ONE real-world architectural setting whose mood evolves cleanly through lighting and physical order (tense cluttered obstacle -> clear open space with warm directional light and brand accents) — never teleport to a different planet or sci-fi hall.',
  pacing_curve = 'Urgent 3-4s visual metaphor peak -> 4-5s grounded human/product fix -> 5-6s signature orbital/speed-ramp outcome peak -> crisp 3-4s CTA.',
  visual_rhythm_rules = 'Reserve bold spectacle camera work for the opening metaphor and the hero outcome; keep the solution beat crisp, grounded, and immediately understandable.',
  anti_cliche_rules = 'No floating holographic text, no neon energy beams, no levitating people, no mid-shot magic room morphs, and no melodramatic infomercial acting.'
where creative_style = 'viral_spectacle' and creative_approach = 'pas';

update public.ad_creative_playbooks
set
  narrative_spine = 'Open inside ONE concrete, stylized physical Before state, cross cleanly through a physical threshold or framing shift into the liberated After state inside the same cohesive world, prove the product as the tangible Bridge, and land a crisp CTA.',
  set_dressing_rules = 'Shared architectural bones and matching real-world materials across Before and After so the shift comes from physical clarity, light direction, and brand color — never jarring cuts to unrelated CGI rooms.',
  pacing_curve = '3-4s bold Before peak -> 4-5s clear physical Bridge demo -> 5-6s signature Hero outcome peak -> 3-4s grounded CTA.',
  visual_rhythm_rules = 'Use at most 2 spectacle camera peaks (Before opener + Hero After/Bridge) separated by clean readable framing so the transformation feels cohesive and believable.',
  anti_cliche_rules = 'Never teleport between outdoor concrete and indoor neon sci-fi rooms. No floating holographic UI glyphs, no laser beams, no weightless floating people.'
where creative_style = 'viral_spectacle' and creative_approach = 'bab';

-- =====================================================================
-- 2. REFINE HIGH-CONCEPT HOOKS & NARRATIVE DEVICES (GROUNDED PHYSICS, NO SLOP)
-- =====================================================================
update public.ad_creative_hooks
set
  prompt_instruction = 'Violate ONE subtle physical law in second 0 inside a grounded photorealistic setting: inanimate product elements or everyday category objects hang suspended mid-air or balance impossibly while natural sunlight, shadows, and any visible person stay 100% physically grounded — resolving cleanly into the product benefit by Scene 2.'
where slug = 'gravity_defying_suspension';

update public.ad_creative_hooks
set
  prompt_instruction = 'Open right at the peak split-second of one real physical action (splashes, droplets, airborne props, or objects frozen mid-air while any person stays anchored in a natural dynamic stance) as the camera smoothly orbits around the frozen instant, then continue cleanly in the exact same real-world space.'
where slug = 'bullet_time_freeze_open';

update public.ad_creative_hooks
set
  prompt_instruction = 'Take the customer''s core frustration literally as ONE tangible, real-world physical prop or architectural obstacle (no glowing lasers, no floating holographic text, no sci-fi portals) and resolve that exact physical metaphor directly with the product in the same setting by Scene 2.'
where slug = 'literalized_pain_metaphor';

update public.ad_narrative_devices
set
  prompt_instruction = 'Build ONE continuous cause-and-effect mini-story across 1 single cohesive real-world space (or 2 physically connected zones of the same location with identical lighting), using ONE forward spatial pass-through or reframing move to carry the viewer smoothly from friction to product payoff — zero unrelated scene jumps.'
where slug = 'kinetic_portal_odyssey';

update public.ad_narrative_devices
set
  prompt_instruction = 'Keep the entire ad in ONE real-world setting: freeze ONE decisive split-second of airborne objects/droplets/props in crisp bullet-time while the camera glides around the moment, then resume natural grounded motion as the product delivers the clear everyday outcome — zero floating holograms or levitating humans.'
where slug = 'frozen_moment_mastery';

-- =====================================================================
-- 3. KEEP AUDIO STYLE MUSIC DIRECTIONS 100% LYRIA-SAFE
-- =====================================================================
update public.ad_audio_styles
set
  music_direction = 'Driving contemporary electronic-percussive commercial underscore with tight sub-bass groove, crisp rhythmic accents, and clean musical lifts that sit smoothly beneath voice and swell gently on reveals.'
where slug = 'viral_kinetic_punch';

update public.ad_audio_styles
set
  music_direction = 'Sleek contemporary minimal-electronic fashion-film underscore with deep warm analog synth pulse, subtle atmospheric chords, and a refined spatial swell on the hero payoff.'
where slug = 'editorial_surreal_cool';
