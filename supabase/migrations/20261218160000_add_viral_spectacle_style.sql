-- Add 5th Creative Style: 'viral_spectacle' (Viral Spectacle / High-Concept)
-- Seeds:
--   1. 4 Style x Approach playbooks (hook_proof_cta, aida, pas, bab)
--   2. 6 High-concept scroll-stopping hooks (FOOH scale, gravity twist, bullet-time, misdirection reveal, FPV dive, literalized hyperbole)
--   3. 5 High-concept conversion narrative engines (twist-and-reframe, hyperbolic outcome proof, impossible scale, kinetic portal, frozen-moment mastery)
--   4. 10 Viral TikTok camera & motion techniques (360° orbit, 180° orbit, FPV fly-through, FPV vertical dive, God's-eye top-down descent/rise, bullet-time orbit, Vertigo dolly zoom, speed-ramp hero snap, portal pass-through)
--   5. 2 Dedicated audio styles + compatibility links on top existing entries

-- =====================================================================
-- 1. PLAYBOOKS FOR viral_spectacle (4 compatible approaches)
-- =====================================================================
insert into public.ad_creative_playbooks (
  creative_style, creative_approach, title, narrative_spine,
  beat_architecture, set_dressing_rules, pacing_curve, visual_rhythm_rules, anti_cliche_rules, is_active
) values
(
  'viral_spectacle', 'hook_proof_cta',
  'Scroll-Stop Spectacle Knockout (Viral Spectacle x Hook-Proof-CTA)',
  'Detonate scroll autopilot in second 0 with an impossible or scale-violating visual hook, bridge in under 3 seconds directly into undeniable visual outcome proof, and close on an iconic orbital or top-down hero CTA.',
  '[
    {"beat":"Spectacle Hook","role":"hook","goal":"Force an immediate thumb-stop in 0-2s via one bold visual disruption (monumental scale, gravity violation, bullet-time freeze, or high-speed FPV dive) tied to the product truth.","visual_strategy":"Hyper-real commercial photography breaking one expected law of scale, perspective, or physics — zero slow setup.","product_timing":"Either monumental/surreal product presence right at t=0 or an unmistakable category metaphor bridging immediately."},
    {"beat":"Instant Bridge & Outcome Proof","role":"proof","goal":"Resolve curiosity fast (<3s bridge) and visually prove the tangible OUTCOME of the product, not just passive handling.","visual_strategy":"Dynamic 180°/360° orbit, speed-ramp hero snap, or overhead God''s-eye reveal proving cause-and-effect in crystal clarity.","product_timing":"Real physical product clearly showcased in its exact packaging/materials driving the outcome."},
    {"beat":"Iconic Payoff","role":"hero","goal":"Deliver a rewatchable signature money-shot that locks in desire and brand memory.","visual_strategy":"Sculpted dramatic lighting with bold orbital parallax or vertical crane/top-down reveal.","product_timing":"Unmistakable hero lock with rock-solid product geometry."},
    {"beat":"Direct CTA","role":"cta","goal":"Convert attention into action with one crisp, high-contrast closing beat and offer.","visual_strategy":"Clean resolved visual punch leading seamlessly into the branding end-card.","product_timing":"Prominent hero recall."}
  ]'::jsonb,
  'Hyper-real, bold architectural spaces with dramatic vertical scale, clean 360-degree sightlines around the central stage, sculptural geometry, high-contrast directional sunlight or studio rim light, and sharp 60-30-10 brand color accents. Real physics, reflections, and grounded contact shadows — never cartoony CGI.',
  'High-retention kinetic cadence: 3-4s punchy interrupt hook, 4-6s sustained spectacle showcase moves (orbits, FPV, bullet-time), 3-4s decisive CTA close.',
  'Choreograph bold TikTok-grade trajectories (360°/180° orbits, FPV dives, 90° top-down descents/rises, speed-ramps, bullet-time freezes) with one dominant move per shot and razor-sharp subject stability.',
  'Never write a predictable literal everyday routine (person wakes up -> uses product -> smiles). Never do random weirdness disconnected from the product benefit. Never use generic slow flat push-ins.'
  , true
),
(
  'viral_spectacle', 'aida',
  'Twist-and-Reveal High-Concept Arc (Viral Spectacle x AIDA)',
  'Open on a captivating, unexpected visual premise that makes the viewer ask "what am I looking at?", execute a clever optical or narrative twist that reframes it around the product, escalate desire through a spectacular sensory/outcome showcase, and land a crisp confident ask.',
  '[
    {"beat":"Attention (Unexpected Premise)","role":"hook","goal":"Hook curiosity immediately with a striking, non-obvious visual puzzle, optical misdirection, or monumental staging.","visual_strategy":"Bold camera angle (90° God''s-eye top-down, Vertigo dolly zoom, or FPV dive) revealing something visually unexpected.","product_timing":"Hold back or disguise the product briefly so the reframe lands with impact."},
    {"beat":"Interest (The Twist Reframe)","role":"demo","goal":"Flip the viewer''s assumption in one fluid visual turn, connecting the spectacle 1:1 to the product''s core differentiator.","visual_strategy":"Continuous camera sweep (180° orbit, pull-back rise, or portal pass-through) reframing the scene cleanly into the real product in action.","product_timing":"Product enters decisively at the twist moment."},
    {"beat":"Desire (Elevated Outcome)","role":"hero","goal":"Make the emotional and functional outcome look irresistible and rewatchable.","visual_strategy":"Bullet-time frozen peak moment or speed-ramp hero showcase with rich sculpted reflections and dramatic depth.","product_timing":"Hero product centered with flawless fidelity while the world reacts around it."},
    {"beat":"Action","role":"cta","goal":"Land one sharp, memorable closing invitation backed by the offer/CTA.","visual_strategy":"Composed high-impact closing frame with bold visual authority.","product_timing":"Clear hero presence before branding end-card."}
  ]'::jsonb,
  'Editorial-grade photorealistic environments with striking architectural symmetry, dramatic vertical depth for overhead/FPV moves, tactile luxury materials, and crisp directional rim light anchored by natural brand color hues.',
  'Dynamic contrast pacing: brisk 3-4s visual hook, fluid 5-6s twist-and-reveal camera journey, 4-5s dramatic hero desire peak, 3-4s clean CTA.',
  'Pair optical misdirection and twist reveals with continuous spatial camera moves (top-down rise, 180°/360° orbit, FPV fly-through, bullet-time freeze) so every transition feels like a high-budget viral reel.',
  'Never give away the punchline in a flat talking-head opening. Never repeat static eye-level medium shots. Avoid cliché corporate office or bathroom mirror setups.'
  , true
),
(
  'viral_spectacle', 'pas',
  'Hyperbolic Friction-to-Breakthrough (Viral Spectacle x PAS)',
  'Literalize the buyer''s pain into an unforgettable physical hyperbole, freeze or shatter that tension with dramatic camera craft, then unleash the product as the effortless visual breakthrough.',
  '[
    {"beat":"Problem (Literalized Hyperbole)","role":"problem","goal":"Make the customer''s hidden frustration instantly felt in 2 seconds through a bold, unforgettable physical exaggeration — not a boring literal complaint.","visual_strategy":"Dramatic Vertigo dolly zoom, claustrophobic overhead compression, or chaotic kinetic rush visualizing the emotional weight of the pain.","product_timing":"Product strictly OFF screen during the friction hyperbole."},
    {"beat":"Agitate (Peak Tension Freeze)","role":"problem","goal":"Push the visual metaphor to a razor-sharp breaking point that viewers immediately recognize emotionally.","visual_strategy":"Bullet-time mid-chaos freeze or rapid FPV push tightening on the exact moment of stall/overwhelm.","product_timing":"Product still OFF screen until the breakthrough beat."},
    {"beat":"Solve (Kinetic Breakthrough)","role":"demo","goal":"Shatter the old state in one fluid high-energy visual shift where the product resolves the exact metaphor cleanly.","visual_strategy":"Speed-ramp hero entrance, portal pass-through, or crisp 180° orbit transforming chaotic tension into effortless mastery and tangible outcome.","product_timing":"Real product enters boldly as the unmistakable catalyst."},
    {"beat":"Outcome & CTA","role":"cta","goal":"Seal the relief with visible winning results and a sharp direct-response call to action.","visual_strategy":"Expansive top-down rise or gleaming 360° hero lock showing total control.","product_timing":"Clear hero product presence."}
  ]'::jsonb,
  'Stark visual polarity rendered with cinema-grade realism: Problem stages dense dramatic geometry, cool high-contrast shadows, and kinetic pressure; Solve opens into sculptural architectural clarity, warm golden directional light, and vivid brand accents.',
  'Urgent 3-4s hyperbolic pressure, 4-5s kinetic breakthrough moment, 4-5s heroic outcome showcase, 3-4s decisive CTA.',
  'Contrast dizzying tension moves (Vertigo dolly zoom, tight FPV pressure) during Problem with commanding mastery moves (bullet-time orbit, speed-ramp hero snap, God''s-eye rise) during Solve.',
  'Never do cheesy black-and-white infomercial clumsiness. Keep the visual hyperbole sharp, modern, cinematic, and tethered 1:1 to a real customer pain point.'
  , true
),
(
  'viral_spectacle', 'bab',
  'Impossible World-Flip Bridge (Viral Spectacle x BAB)',
  'Open inside a hyper-stylized visual metaphor of the Before reality, execute a jaw-dropping spatial camera flip directly into the elevated After world, and showcase the product as the monumental bridge between them.',
  '[
    {"beat":"Before (Stylized Constraint)","role":"problem","goal":"Establish the draining or ordinary Before world through an unmistakable visual metaphor or stark architectural mood.","visual_strategy":"Tight overhead compression or cool desaturated low-angle shot conveying stagnation or friction.","product_timing":"Keep product off screen to maximize contrast."},
    {"beat":"After (Spectacular Outcome World)","role":"hero","goal":"Vault immediately into an enviable, visually electric After reality where the benefit is unmistakably visible.","visual_strategy":"Dramatic FPV fly-through or portal pass-through emerging into radiant light, scale, and effortless flow.","product_timing":"Outcome leads; product enters cleanly as anchor."},
    {"beat":"Bridge (Iconic Product Catalyst)","role":"demo","goal":"Reveal the exact real product as the effortless mechanism powering this shift.","visual_strategy":"Smooth 180°/360° hero orbit or speed-ramp close-up proving real material quality and function.","product_timing":"Real product takes center stage with strict label and geometry fidelity."},
    {"beat":"Action","role":"cta","goal":"Close with bold visual authority and a clear offer/CTA.","visual_strategy":"Commanding sculptural hero frame leading into the branding end-card.","product_timing":"Prominent hero presence."}
  ]'::jsonb,
  'High-concept architectural contrast with shared geometric sightlines: muted monolithic cool-toned Before world flipping into luminous, vibrant, tactile After world accented with natural brand hues and dramatic directional light.',
  'Deliberate dramatic contrast: 3-4s stylized Before, 5-6s continuous FPV/portal flip into After, 4-6s orbital/speed-ramp Bridge, 3-4s clean CTA.',
  'Use spatial camera transitions (FPV dive/fly-through, portal pass-through, God''s-eye top-down rise, 360° orbit) to make the Before-to-After shift feel physically exhilarating.',
  'Never just cut between two generic boring rooms. Make the reality shift visually unforgettable and undeniably tied to the offering.'
  , true
)
on conflict (creative_style, creative_approach) do update set
  title = excluded.title,
  narrative_spine = excluded.narrative_spine,
  beat_architecture = excluded.beat_architecture,
  set_dressing_rules = excluded.set_dressing_rules,
  pacing_curve = excluded.pacing_curve,
  visual_rhythm_rules = excluded.visual_rhythm_rules,
  anti_cliche_rules = excluded.anti_cliche_rules,
  is_active = true;

-- =====================================================================
-- 2. HIGH-CONCEPT SCROLL-STOPPING HOOKS (6 new + link best existing)
-- =====================================================================
insert into public.ad_creative_hooks (
  slug, name, short_label, prompt_instruction,
  compatible_styles, compatible_approaches, offering_types,
  requires_product_photo, requires_human, tone_tags, incompatible_narrative_slugs,
  preferred_omni_mode, weight, is_active
) values
(
  'fooh_monumental_scale',
  'Monumental FOOH Scale Interrupt',
  'FOOH Giant Scale',
  'Open on a hyper-realistic Fake Out-of-Home (FOOH) visual spectacle: the real product or a signature category object appears monumentally oversized inside a recognizable real-world urban plaza, architectural courtyard, or real environment with 100% grounded sunlight, shadows, and reflections — stopping the thumb instantly before bridging directly to the core benefit.',
  array['viral_spectacle'],
  array['hook_proof_cta', 'aida', 'bab'],
  array['product', 'service'],
  false, false,
  array['bold', 'direct', 'premium', 'editorial', 'professional'],
  array['same_room_polarity'],
  'first_frame', 15, true
),
(
  'gravity_defying_suspension',
  'One-Law-Broken Physics Suspension',
  'Physics Twist',
  'Violate ONE everyday law of physics in second 0 inside a photorealistic setting: the product or key category elements hang suspended mid-air, float in crisp geometric formation, or balance impossibly while natural light and shadows stay completely real — creating immediate micro-curiosity that resolves directly into the product benefit.',
  array['viral_spectacle'],
  array['hook_proof_cta', 'aida', 'bab'],
  array['product', 'service'],
  false, false,
  array['bold', 'premium', 'editorial', 'sensory', 'technical', 'professional'],
  array[]::text[],
  'first_frame', 15, true
),
(
  'bullet_time_freeze_open',
  'Bullet-Time Split-Second Freeze',
  'Bullet-Time Freeze',
  'Open right at the peak split-second of dramatic physical action (droplets, particles, motion, impact, or leap) completely FROZEN in mid-air while the camera smoothly orbits around the suspended instant before snapping back to full motion into the product payoff.',
  array['viral_spectacle', 'energetic_performance'],
  array['hook_proof_cta', 'aida', 'pas'],
  array['product', 'service'],
  false, false,
  array['bold', 'direct', 'premium', 'sensory', 'technical'],
  array['sensory_micro_ritual'],
  'first_frame', 15, true
),
(
  'misdirection_twist_reveal',
  'Optical Misdirection Twist-Reveal',
  'Twist & Reveal',
  'Open tightly on an intriguing, deceptive framing that looks like one completely unexpected scene or scale for the first 1.5 seconds, then pull back, rise overhead, or orbit to reframe the image with a clever aha-moment that introduces the product benefit.',
  array['viral_spectacle', 'cinematic_sensory'],
  array['aida', 'hook_proof_cta', 'bab'],
  array['product', 'service'],
  false, false,
  array['bold', 'editorial', 'premium', 'professional', 'technical', 'playful'],
  array[]::text[],
  'first_frame', 15, true
),
(
  'fpv_dive_entry',
  'High-Speed FPV Drone Dive Entry',
  'FPV Dive Hook',
  'Drop straight into the ad at second 0 with an exhilarating FPV racing-drone dive or fly-through swooping smoothly down over architecture or through an open gap straight toward the central subject/product, braking smoothly onto crisp focus.',
  array['viral_spectacle', 'energetic_performance'],
  array['hook_proof_cta', 'aida', 'bab'],
  array['product', 'service'],
  false, false,
  array['bold', 'direct', 'premium', 'technical', 'professional'],
  array['same_room_polarity'],
  'first_frame', 14, true
),
(
  'literalized_pain_metaphor',
  'Literalized Visual Hyperbole',
  'Visual Hyperbole',
  'Take the customer''s core frustration or desire 100% literally in an unforgettable, grounded physical image (e.g., an impossible tower of tangled friction, a literal physical barrier cracking open, time physically slowing around a stressed moment) and resolve that exact visual metaphor directly with the product in Scene 2.',
  array['viral_spectacle', 'transformation_service'],
  array['pas', 'bab', 'hook_proof_cta'],
  array['product', 'service'],
  false, false,
  array['bold', 'direct', 'professional', 'warm', 'playful'],
  array['craft_origin_to_home'],
  'first_frame', 15, true
)
on conflict (slug) do update set
  name = excluded.name,
  short_label = excluded.short_label,
  prompt_instruction = excluded.prompt_instruction,
  compatible_styles = excluded.compatible_styles,
  compatible_approaches = excluded.compatible_approaches,
  offering_types = excluded.offering_types,
  requires_product_photo = excluded.requires_product_photo,
  requires_human = excluded.requires_human,
  tone_tags = excluded.tone_tags,
  incompatible_narrative_slugs = excluded.incompatible_narrative_slugs,
  preferred_omni_mode = excluded.preferred_omni_mode,
  weight = excluded.weight,
  is_active = true;

-- Link 3 top existing non-literal hooks to viral_spectacle as well
update public.ad_creative_hooks
set compatible_styles = array_append(compatible_styles, 'viral_spectacle')
where slug in ('bold_color_interrupt', 'visual_metaphor_open', 'instant_result_first')
  and not ('viral_spectacle' = any(compatible_styles));

-- =====================================================================
-- 3. HIGH-CONCEPT NARRATIVE DEVICES (5 new + link best existing)
-- =====================================================================
insert into public.ad_narrative_devices (
  slug, name, short_label, prompt_instruction, visual_motif_rule,
  compatible_styles, compatible_approaches, offering_types,
  requires_presenter, requires_human, tone_tags, weight, is_active
) values
(
  'twist_and_reframe',
  'Twist-and-Reveal Reframing',
  'Twist & Reframe',
  'Build an intriguing, unexpected visual setup in Scene 1 that deliberately invites the viewer to guess what is happening, then execute a sharp visual reframe in Scene 2 that flips the meaning directly onto the product''s strongest verified benefit and lands on unmistakable visual outcome proof.',
  'Use one striking brand-accent geometric or physical anchor that appears in the deceptive opening and transforms its meaning during the reveal.',
  array['viral_spectacle'],
  array['aida', 'hook_proof_cta', 'pas'],
  array['product', 'service'],
  false, false,
  array['bold', 'direct', 'editorial', 'premium', 'professional', 'technical', 'playful'],
  16, true
),
(
  'hyperbolic_outcome_proof',
  'Visual Hyperbole Tied 1:1 to Outcome',
  'Hyperbolic Proof',
  'Exaggerate either the problem or the product''s core benefit into a bold, unforgettable physical visual hyperbole (impossible cleanliness, unstoppable speed, total calm amid storm, monumental durability), then immediately ground it in crisp real-product proof so the exaggeration sells rather than distracts.',
  'Echo the exact visual gesture or physical object from the hyperbolic beat inside the real product outcome shot so the brain connects them instantly.',
  array['viral_spectacle'],
  array['hook_proof_cta', 'pas', 'aida'],
  array['product', 'service'],
  false, false,
  array['bold', 'direct', 'technical', 'professional', 'playful'],
  15, true
),
(
  'impossible_scale_world',
  'Monumental / Miniature Scale Contrast',
  'Scale Spectacle',
  'Play dramatically with physical scale (FOOH monumental product towering in a real public/architectural space, or a precision miniature world unfolding around the real product) so the offering itself becomes an iconic, rewatchable visual landmark proving its category dominance.',
  'Maintain crisp real-world sunlight, grounded contact shadows, and scale cues (architecture, hands, reflections, brand-color accents) across every shot so the scale twist feels photographically real.',
  array['viral_spectacle'],
  array['aida', 'hook_proof_cta', 'bab'],
  array['product', 'service'],
  false, false,
  array['bold', 'premium', 'editorial', 'direct', 'professional'],
  15, true
),
(
  'kinetic_portal_odyssey',
  'Continuous Kinetic World-Hop',
  'Kinetic Portal',
  'Drive the viewer nonstop across 2-3 visually contrasting spaces via continuous kinetic camera motion (FPV fly-through, foreground portal pass-through, or overhead-to-ground dive), turning the journey from friction to product payoff into one exhilarating roller-coaster visual arc.',
  'Maintain consistent forward camera momentum and a recurring brand-color light/object cue guiding the eye cleanly through every spatial jump.',
  array['viral_spectacle', 'energetic_performance'],
  array['aida', 'bab', 'hook_proof_cta'],
  array['product', 'service'],
  false, false,
  array['bold', 'direct', 'premium', 'technical'],
  14, true
),
(
  'frozen_moment_mastery',
  'Time-Control Bullet-Time Mastery',
  'Time-Freeze Arc',
  'Contrast frantic real-world pressure with total stillness: freeze the decisive split-second in crisp bullet-time while the camera glides around suspended motion, introduce the product as the calm master of the moment, then snap time back into smooth victorious resolution.',
  'Anchor the eye on the crisp central subject bathed in warm sculpted rim light while suspended micro-elements hang motionless around it.',
  array['viral_spectacle'],
  array['pas', 'bab', 'aida', 'hook_proof_cta'],
  array['product', 'service'],
  false, false,
  array['bold', 'premium', 'editorial', 'sensory', 'technical', 'professional'],
  15, true
)
on conflict (slug) do update set
  name = excluded.name,
  short_label = excluded.short_label,
  prompt_instruction = excluded.prompt_instruction,
  visual_motif_rule = excluded.visual_motif_rule,
  compatible_styles = excluded.compatible_styles,
  compatible_approaches = excluded.compatible_approaches,
  offering_types = excluded.offering_types,
  requires_presenter = excluded.requires_presenter,
  requires_human = excluded.requires_human,
  tone_tags = excluded.tone_tags,
  weight = excluded.weight,
  is_active = true;

-- Link strong existing visual-twist narratives to viral_spectacle
update public.ad_narrative_devices
set compatible_styles = array_append(compatible_styles, 'viral_spectacle')
where slug in ('match_cut_anchor', 'myth_bust_twist', 'chaos_to_calm_relief')
  and not ('viral_spectacle' = any(compatible_styles));

-- =====================================================================
-- 4. VIRAL TIKTOK CAMERA & MOTION TECHNIQUES (10 new grip-ready moves)
-- =====================================================================
insert into public.ad_motion_techniques (
  slug, name, compatible_styles, scene_roles, preferred_omni_mode,
  camera_prompt_snippet, video_prompt_snippet,
  requires_product_photo, requires_human, weight, is_active
) values
(
  'full_360_hero_orbit',
  '360° Smooth Hero Orbit',
  array['viral_spectacle'],
  array['hero', 'demo', 'cta'],
  'reference',
  '50mm commercial prime executing a continuous smooth 360-degree clockwise circular orbit at constant height and constant distance around the centered subject — background and studio/architectural rim reflections sweep smoothly in a full circle while the subject stays completely still and centered.',
  'Complete one silky uninterrupted 360-degree orbit around the stationary centered hero subject at steady speed and constant radius; keep product shape, proportions, materials, and exact label faithful from every angle with zero object spin or warping.',
  true, false, 16, true
),
(
  'fast_180_dynamic_orbit',
  'Dynamic 180° Hero Orbit',
  array['viral_spectacle', 'energetic_performance', 'cinematic_sensory'],
  array['hero', 'demo', 'proof', 'cta'],
  'first_frame',
  '40mm cinema lens starting at a dramatic three-quarter front angle and gliding swiftly along a smooth 180-degree front-to-opposite-side semicircular orbit at constant radius, keeping the subject locked dead-center while foreground and background parallax sweep briskly past.',
  'Execute a crisp continuous 180-degree orbital sweep across the front face of the centered subject at constant distance; the subject remains rock-steady and undistorted while sculpted rim highlights travel dynamically across its surfaces, finishing on a sharp opposing hero angle.',
  false, false, 16, true
),
(
  'fpv_drone_flythrough',
  'FPV Racing Drone Fly-Through',
  array['viral_spectacle', 'energetic_performance'],
  array['hook', 'demo', 'problem', 'benefit'],
  'first_frame',
  '20mm ultra-wide FPV racing-drone perspective flying fast but smooth forward along a clearly defined open corridor, gently banking past architectural foreground layers and decelerating cleanly to brake sharp and level onto the central target.',
  'Launch into a fast, fluid FPV drone flight swooping through the open foreground path with controlled banking, rich depth parallax, and crisp motion energy, then smoothly decelerate and lock sharp on the hero subject at the end of the path with zero wall clipping.',
  false, false, 16, true
),
(
  'fpv_vertical_dive',
  'FPV Dramatic Top-Down Dive',
  array['viral_spectacle', 'energetic_performance'],
  array['hook', 'problem', 'hero'],
  'first_frame',
  '24mm wide FPV aerial lens starting high above the scene and executing a thrilling smooth downward swooping dive toward the central subject, pitching smoothly from steep high angle to level eye-height hero framing at the bottom of the arc.',
  'Dive decisively from high aerial perspective straight down toward the focal subject with exhilarating speed and crisp depth cues, smoothly pulling out of the dive to settle rock-steady on a razor-sharp hero composition.',
  false, false, 15, true
),
(
  'gods_eye_topdown_descent',
  'God''s-Eye 90° Top-Down Descent + Slow Twist',
  array['viral_spectacle', 'cinematic_sensory', 'energetic_performance'],
  array['hook', 'demo', 'proof'],
  'first_frame',
  'Strict 90-degree vertical God''s-eye top-down 35mm overhead camera descending straight down toward the geometric scene below while adding a subtle, hypnotic 25-degree clockwise rotation — zero perspective tilt, layout stays geometrically crisp.',
  'Descend smoothly straight down from a perfect 90-degree bird''s-eye vantage with a subtle controlled clockwise twist, transforming the tabletop or architectural layout into bold graphic symmetry before landing on a tight, crisp overhead detail.',
  false, false, 16, true
),
(
  'gods_eye_topdown_rise',
  'God''s-Eye 90° Top-Down Rise (Scale Reveal)',
  array['viral_spectacle', 'cinematic_sensory'],
  array['benefit', 'hero', 'cta'],
  'first_frame',
  'Strict 90-degree downward bird''s-eye 28mm camera starting tight over the central hero subject and rising vertically straight up while keeping pointed straight down to unveil the full monumental scale and geometric pattern of the environment.',
  'Start tight in crisp 90-degree top-down framing on the subject and ascend vertically at a steady smooth pace while keeping the lens aimed strictly straight down (no tilt-up), progressively revealing breathtaking architectural scale and clean brand-colored symmetry.',
  false, false, 15, true
),
(
  'bullet_time_freeze_orbit',
  'Bullet-Time Time-Freeze Orbit',
  array['viral_spectacle'],
  array['hook', 'proof', 'hero'],
  'first_frame',
  '35mm cinema lens arcing smoothly 90 to 140 degrees at constant distance around a split-second mid-action moment frozen in bullet-time — only the camera moves while airborne droplets, particles, or motion hang suspended in mid-air.',
  'Hold the subject and all airborne physics (droplets, dust, splashes, fabric, or objects) completely frozen in razor-sharp bullet-time suspension while the camera glides continuously in a smooth cinematic orbit around the frozen instant, optionally releasing into crisp normal motion on the final beat.',
  false, false, 16, true
),
(
  'vertigo_dolly_zoom',
  'Vertigo Effect (Dolly Zoom)',
  array['viral_spectacle', 'energetic_performance'],
  array['hook', 'problem', 'proof'],
  'first_frame',
  'Counter-opposing Vertigo dolly zoom: camera physically tracks backward while lens focal length zooms in simultaneously, keeping the centered subject at the exact same frame size while the background perspective stretches and compresses dramatically.',
  'Execute a clean, dramatic Vertigo dolly zoom centered on the main subject: subject stays locked at identical size and sharp focus in the center while the background architecture visibly warps and rushes inward for maximum psychological tension or realization.',
  false, false, 15, true
),
(
  'speed_ramp_hero_snap',
  'Speed-Ramp Push & Slow-Mo Hero Settle',
  array['viral_spectacle', 'energetic_performance'],
  array['demo', 'proof', 'hero', 'cta'],
  'first_frame',
  '35mm dynamic cinema rig executing a rapid high-energy push-in toward the focal subject that snaps smoothly into a brief, ultra-crisp slow-motion money-shot settle on the hero reveal before holding sharp.',
  'Accelerate briskly toward the action/product with kinetic forward momentum, then hit a deliberate speed-ramp down into crisp brief slow-motion right at the key impact, pour, or hero reveal moment so every surface texture and reflection pops like a viral commercial.',
  false, false, 16, true
),
(
  'portal_pass_through',
  'Foreground Portal Pass-Through',
  array['viral_spectacle', 'cinematic_sensory'],
  array['hook', 'demo', 'benefit'],
  'reference',
  '28mm smooth gimbal gliding continuously straight forward through a bold foreground architectural frame, doorway, glass aperture, or geometric gap to unveil the main hero world seamlessly on the other side.',
  'Glide forward in one unbroken continuous move right through the foreground opening/archway with strong dark-to-light foreground wipe parallax, emerging smoothly into the luminous hero space locked onto the central subject.',
  false, false, 14, true
)
on conflict (slug) do update set
  name = excluded.name,
  compatible_styles = excluded.compatible_styles,
  scene_roles = excluded.scene_roles,
  preferred_omni_mode = excluded.preferred_omni_mode,
  camera_prompt_snippet = excluded.camera_prompt_snippet,
  video_prompt_snippet = excluded.video_prompt_snippet,
  requires_product_photo = excluded.requires_product_photo,
  requires_human = excluded.requires_human,
  weight = excluded.weight,
  is_active = true;

-- Link 2 strong kinetic existing moves to viral_spectacle as secondary support
update public.ad_motion_techniques
set compatible_styles = array_append(compatible_styles, 'viral_spectacle')
where slug in ('whip_pan_energy', 'low_angle_tracking')
  and not ('viral_spectacle' = any(compatible_styles));

-- =====================================================================
-- 5. AUDIO STYLES FOR viral_spectacle (2 new + link best existing)
-- =====================================================================
insert into public.ad_audio_styles (
  slug, name, short_label,
  compatible_styles, compatible_approaches,
  voice_direction, foley_direction, music_direction, pacing_rule,
  tone_tags, weight, is_active
) values
(
  'viral_kinetic_punch',
  'Kinetic Scroll-Stop Punch',
  'Kinetic Punch',
  array['viral_spectacle', 'energetic_performance'],
  array['hook_proof_cta', 'aida', 'pas', 'bab'],
  'Sharp, magnetic, ultra-confident modern narrator — opens with an immediate curiosity hook, lands crisp micro-beats before visual twists, and closes with clean conversion conviction.',
  'Punchy cinema-grade diegetic foley synchronized tightly to speed-ramps, air-whoosh camera passes, crisp tactile impacts, and sudden time-freeze silence drops.',
  'Driving modern electronic-percussive commercial score with tight sub-bass drops and crisp rhythmic builds that dip cleanly under voice and hit hard on reveals.',
  'Short, razor-sharp clauses (5-9 words per shot) with zero filler words; leave 1 dramatic foley-led beat on the peak spectacle shot.',
  array['bold', 'direct', 'technical', 'professional', 'playful'],
  15, true
),
(
  'editorial_surreal_cool',
  'Cool Surreal Editorial Edge',
  'Editorial Cool',
  array['viral_spectacle', 'cinematic_sensory'],
  array['aida', 'bab', 'hook_proof_cta', 'pas'],
  'Effortlessly cool, poised, intriguing low-key voice with subtle wit and absolute confidence — never shouts, letting the jaw-dropping visuals carry the shock while the voice reframes the benefit cleanly.',
  'Sculpted high-definition physical foley (deep architectural resonance, crisp glass/metal acoustics, tactile motion air-rush, hyper-clean silence before the reveal).',
  'Sleek contemporary minimal-electronic / bass-driven fashion-film underscore with dark warm synth pulse and dramatic spatial swell on the hero payoff.',
  'Economical, memorable lines (4-8 words per shot) timed to land cleanly right as each optical twist resolves.',
  array['premium', 'editorial', 'bold', 'sensory', 'professional'],
  15, true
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
  tone_tags = excluded.tone_tags,
  weight = excluded.weight,
  is_active = true;

-- Link strong existing audio styles to viral_spectacle
update public.ad_audio_styles
set compatible_styles = array_append(compatible_styles, 'viral_spectacle')
where slug in ('rhythmic_foley_sync', 'punchy_conversational', 'authoritative_expert', 'deadpan_ironic_calm')
  and not ('viral_spectacle' = any(compatible_styles));
