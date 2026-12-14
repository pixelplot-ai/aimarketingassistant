-- Smart Creative Prompt Compiler Libraries + Branding Scene Role
-- Tables: ad_creative_playbooks, ad_creative_hooks, ad_narrative_devices,
--         ad_motion_techniques, ad_audio_styles
-- Alters: ad_projects.creative_recipe, ad_scenes.role ('branding')

alter table public.ad_projects
  add column if not exists creative_recipe jsonb;

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.ad_scenes'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%role%';
  if c_name is not null then
    execute format('alter table public.ad_scenes drop constraint %I', c_name);
  end if;
end $$;

alter table public.ad_scenes
  add constraint ad_scenes_role_check
  check (role in ('hook', 'problem', 'benefit', 'demo', 'proof', 'hero', 'cta', 'branding'));

-- 1. Style x Approach Playbooks (12 compatible pairs)
create table if not exists public.ad_creative_playbooks (
  id uuid primary key default gen_random_uuid(),
  creative_style text not null,
  creative_approach text not null,
  title text not null,
  narrative_spine text not null,
  beat_architecture jsonb not null default '[]'::jsonb,
  set_dressing_rules text not null,
  pacing_curve text not null,
  visual_rhythm_rules text not null,
  anti_cliche_rules text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (creative_style, creative_approach)
);

-- 2. Scroll-Stopping Hooks
create table if not exists public.ad_creative_hooks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_label text not null,
  prompt_instruction text not null,
  compatible_styles text[] not null default '{}',
  compatible_approaches text[] not null default '{}',
  offering_types text[] not null default array['product', 'service'],
  requires_product_photo boolean not null default false,
  preferred_omni_mode text not null default 'first_frame',
  weight integer not null default 10,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Narrative Devices (Story Engines)
create table if not exists public.ad_narrative_devices (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_label text not null,
  prompt_instruction text not null,
  visual_motif_rule text not null,
  compatible_styles text[] not null default '{}',
  compatible_approaches text[] not null default '{}',
  offering_types text[] not null default array['product', 'service'],
  requires_presenter boolean not null default false,
  weight integer not null default 10,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Gemini Omni 1.2 Motion & Visual Techniques
create table if not exists public.ad_motion_techniques (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  compatible_styles text[] not null default '{}',
  scene_roles text[] not null default '{}',
  preferred_omni_mode text not null default 'first_frame',
  camera_prompt_snippet text not null,
  video_prompt_snippet text not null,
  requires_product_photo boolean not null default false,
  weight integer not null default 10,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Native Omni Audio Archetypes
create table if not exists public.ad_audio_styles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_label text not null,
  compatible_styles text[] not null default '{}',
  compatible_approaches text[] not null default '{}',
  voice_direction text not null,
  foley_direction text not null,
  music_direction text not null,
  pacing_rule text not null,
  weight integer not null default 10,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- RLS (read-only for authenticated users; service-role manages writes)
alter table public.ad_creative_playbooks enable row level security;
alter table public.ad_creative_hooks enable row level security;
alter table public.ad_narrative_devices enable row level security;
alter table public.ad_motion_techniques enable row level security;
alter table public.ad_audio_styles enable row level security;

drop policy if exists "auth_read_ad_creative_playbooks" on public.ad_creative_playbooks;
create policy "auth_read_ad_creative_playbooks" on public.ad_creative_playbooks
  for select to authenticated using (true);

drop policy if exists "auth_read_ad_creative_hooks" on public.ad_creative_hooks;
create policy "auth_read_ad_creative_hooks" on public.ad_creative_hooks
  for select to authenticated using (true);

drop policy if exists "auth_read_ad_narrative_devices" on public.ad_narrative_devices;
create policy "auth_read_ad_narrative_devices" on public.ad_narrative_devices
  for select to authenticated using (true);

drop policy if exists "auth_read_ad_motion_techniques" on public.ad_motion_techniques;
create policy "auth_read_ad_motion_techniques" on public.ad_motion_techniques
  for select to authenticated using (true);

drop policy if exists "auth_read_ad_audio_styles" on public.ad_audio_styles;
create policy "auth_read_ad_audio_styles" on public.ad_audio_styles
  for select to authenticated using (true);

-- =====================================================================
-- SEED 1: ALL 12 COMPATIBLE STYLE x APPROACH PLAYBOOKS
-- =====================================================================
insert into public.ad_creative_playbooks (
  creative_style, creative_approach, title, narrative_spine,
  beat_architecture, set_dressing_rules, pacing_curve, visual_rhythm_rules, anti_cliche_rules
) values
(
  'cinematic_sensory', 'aida',
  'Sensory Desire Arc (Cinematic x AIDA)',
  'Open on an intriguing tactile texture or atmospheric mystery, slow-reveal the craft and ritual, peak on visceral sensory satisfaction, and close on calm brand authority.',
  '[
    {"beat":"Attention","role":"hook","goal":"Stop the scroll with pure tactile curiosity and atmosphere before naming anything.","visual_strategy":"Tight macro texture, light refraction, mist, droplets, or rhythmic physical gesture — hold back full reveal for 2-3s.","product_timing":"Optional tease or detail only; avoid full packshot catalog pose."},
    {"beat":"Interest","role":"demo","goal":"Reveal the craft, material honesty, or ritual that makes this offering distinct.","visual_strategy":"Continuous purposeful camera glide revealing real environment, hands interacting naturally, and tangible texture.","product_timing":"Introduce naturally in motion/use if product photos exist."},
    {"beat":"Desire","role":"hero","goal":"Make the viewer feel the sensory reward (warmth, crispness, smoothness, calm luxury).","visual_strategy":"Sculpted key light + warm rim highlights, micro-physics (steam, shimmer, fabric drift, liquid settle).","product_timing":"Hero presence or human sensory enjoyment at peak lighting."},
    {"beat":"Action","role":"cta","goal":"Deliver a composed, confident invitation without loud sales hype.","visual_strategy":"Clean resolved framing with negative space and deliberate breath before the branding closer.","product_timing":"Grounded final hero moment or calm lifestyle payoff."}
  ]'::jsonb,
  'Use tactile architectural surfaces (honed travertine, warm oak, brushed brass, raw linen, fluted glass), deep directional light with sculpted shadows, generous negative space, and subtle 10% brand HEX accents in light spill or objects.',
  'Slow-to-medium fluid cadence: unhurried 4-6s shots that let light, texture, and physical physics breathe.',
  'Prefer continuous unbroken shots, first_last light/reveal transitions, and silky optical glides over frantic cuts.',
  'Never open with a generic smiling person holding a product to camera. Never use bland white studio voids or plastic CGI sheen.'
),
(
  'lifestyle_demo', 'aida',
  'Authentic Everyday Discovery (Lifestyle x AIDA)',
  'Drop into a relatable real-life moment, demonstrate the offering effortlessly in real hands, show the immediate everyday upgrade, and invite the viewer casually.',
  '[
    {"beat":"Attention","role":"hook","goal":"Establish an immediately recognizable daily scene with a tiny hook or contrast.","visual_strategy":"Natural daylight location with lived-in props and a grounded human micro-action.","product_timing":"No forced packshot yet; set the real context first."},
    {"beat":"Interest","role":"demo","goal":"Show the real product or service stepping cleanly into the routine.","visual_strategy":"Clear hands-on handling at eye level or natural over-the-shoulder angle with believable gestures.","product_timing":"Product clearly used in real hands (if photos exist)."},
    {"beat":"Desire","role":"benefit","goal":"Show the tangible ease, comfort, or joy immediately after use.","visual_strategy":"Warm candid reaction and effortless continuation of the person''s day.","product_timing":"Secondary presence in environment while human outcome leads."},
    {"beat":"Action","role":"cta","goal":"Natural friendly nudge backed by the verified offer or CTA.","visual_strategy":"Confident resolved frame connecting person and product in the same warm space.","product_timing":"Clear hero placement in lived-in decor."}
  ]'::jsonb,
  'Lived-in authentic spaces with believable everyday details (slightly creased linen, ceramic mug, plants, natural window blinds, lived-in clutter kept tidy), soft directional window daylight, natural skin texture.',
  'Medium conversational rhythm (3-5s per shot), alternating candid wide/medium context with crisp close-up handling.',
  'Mix natural handheld energy with locked functional demo shots; keep lighting consistent across angles of the same room.',
  'Avoid stiff stock-photo grins staring blankly at the lens or robotic unmotivated product spinning.'
),
(
  'energetic_performance', 'aida',
  'High-Momentum Pattern Interrupt (Energetic x AIDA)',
  'Interrupt scroll immediately with bold motion or comedic urgency, prove value through rapid kinetic beats, amplify the payoff, and land a punchy direct-response ask.',
  '[
    {"beat":"Attention","role":"hook","goal":"Break viewer autopilot in the first 1.5 seconds via sudden motion, visual contrast, or relatable chaos.","visual_strategy":"Dynamic low-angle tracking, whip-pan energy, or bold brand-color object entering frame fast.","product_timing":"Optional punchy prop entrance or pure situational hook."},
    {"beat":"Interest","role":"demo","goal":"Demonstrate speed, ease, or standout feature with brisk kinetic clarity.","visual_strategy":"Use internal Omni timecodes ([0-1.5s], [1.5-3s], [3-5s]) for rapid physical action beats without clipping.","product_timing":"Show product in brisk active use if product photos exist."},
    {"beat":"Desire","role":"proof","goal":"Deliver a crisp, undeniable visual payoff or witty punchline moment.","visual_strategy":"Sharp contrast between hectic setup and effortless winning state, with clean framing.","product_timing":"Product heroically integrated in the winning outcome."},
    {"beat":"Action","role":"cta","goal":"Direct, crisp, zero-fluff call to action with verified offer.","visual_strategy":"Clean punchy hero composition with high visual contrast ready for overlay/CTA.","product_timing":"Prominent hero frame if product exists."}
  ]'::jsonb,
  'Crisp high-contrast contemporary sets with bold architectural geometry, clean sightlines for fast camera tracking, and deliberate brand HEX color pops against structured neutral backgrounds.',
  'Brisk, kinetic pacing (3-5s shots) combining snappy internal timecode micro-beats with 1 deliberate punchline beat.',
  'Use whip-pans, crash-zooms, low-angle tracking, and brisk timecode rhythms — never sleepy slow push-ins.',
  'Never waste the first 3 seconds on slow fades or empty scenery. Never dump 5 features in one breath.'
),
(
  'energetic_performance', 'pas',
  'Fast Friction-to-Fix (Energetic x PAS)',
  'Hit an immediately recognizable annoyance in motion, escalate the absurdity/cost for 3 seconds, then snap cleanly into the crisp solution and punchy payoff.',
  '[
    {"beat":"Problem","role":"problem","goal":"Show the exact everyday friction happening right now — zero abstract lecturing.","visual_strategy":"Kinetic close-up or rushed physical action showing the annoyance directly (never show the product yet).","product_timing":"Product strictly OFF screen during the problem."},
    {"beat":"Agitate","role":"problem","goal":"Escalate the annoyance with a sharp visual beat or comedic micro-fail.","visual_strategy":"Quick timecode escalation or tight reaction shot emphasizing wasted time/effort.","product_timing":"Product still OFF screen."},
    {"beat":"Solve","role":"demo","goal":"Snap cleanly into the product/service resolving the friction effortlessly.","visual_strategy":"Visual shift in light/rhythm (whip-pan or first_last contrast) showing instant ease and control.","product_timing":"Product enters boldly as the clear hero (when photos exist)."},
    {"beat":"Payoff & CTA","role":"cta","goal":"Lock in the relief and deliver one sharp call to action.","visual_strategy":"Clean confident hero shot with satisfied human payoff or crisp product showcase.","product_timing":"Clear hero visibility."}
  ]'::jsonb,
  'Two-tone visual contrast: slightly cooler, busier, tighter framing during Problem/Agitate; cleaner geometry, warmer directional light, and brand HEX accents once Solve arrives.',
  'Urgent, punchy opening (3-4s), snappy transition into Solve (4-5s), crisp decisive close (3-4s).',
  'Contrast frantic kinetic camera work in the problem with locked, effortless precision in the solution.',
  'Never make the problem melodramatic black-and-white infomercial acting. Keep friction dry, modern, and real.'
),
(
  'transformation_service', 'pas',
  'Deep Pain-to-Clarity Shift (Transformation x PAS)',
  'Expose a genuine operational or life bottleneck visually, make its hidden cost felt through a concrete physical metaphor, then transform the environment into calm mastery.',
  '[
    {"beat":"Problem","role":"problem","goal":"Ground the real pain point in a tangible physical scene the buyer immediately recognizes.","visual_strategy":"Overloaded workspace, tangled workflow, dim cool light, or tense posture — concrete props, never vague labels.","product_timing":"No product yet; focus 100% on the lived friction."},
    {"beat":"Agitate","role":"problem","goal":"Make the stuck feeling palpable through one specific micro-moment of stall or overwhelm.","visual_strategy":"Tighter framing on hands pausing, eyes glancing at clock/screen, cool flat shadows.","product_timing":"No product yet."},
    {"beat":"Solve","role":"hero","goal":"Show the decisive shift into clarity, speed, and control brought by the service/product.","visual_strategy":"Dramatic first_last lighting and order transformation — warm directional light sweeps in, space clears, posture opens.","product_timing":"Introduce product/service outcome clearly here."},
    {"beat":"Outcome & CTA","role":"cta","goal":"Leave the viewer in the calm, empowered after-state with a clear invitation.","visual_strategy":"Confident open framing with warm brand-accent light and clean composition.","product_timing":"Natural hero/service payoff."}
  ]'::jsonb,
  'Build clear visual polarity inside real architecture: Problem uses cluttered domain-specific props and cool muted daylight; Solve transforms the exact space with uncluttered surfaces, warm directional sun/tungsten light, and brand HEX accents.',
  'Measured build of tension (3-4s per beat), lingering slightly (4-6s) on the visual transformation moment so the relief lands.',
  'Leverage first_last before-to-after transformations in the exact same decor so the shift feels cinematic and undeniable.',
  'Never rely on floating holographic UI text or cheesy thumbs-up gestures to represent a service.'
),
(
  'lifestyle_demo', 'pas',
  'Relatable Snag & Simple Fix (Lifestyle x PAS)',
  'Open on a minor real-world snag anyone recognizes, let a dry reaction land, then demonstrate the natural hands-on fix in the exact same authentic space.',
  '[
    {"beat":"Problem","role":"problem","goal":"Show a tiny authentic snag in an ordinary day (no melodrama).","visual_strategy":"Candid medium or close-up in a real room; relatable body language.","product_timing":"Keep product out of frame."},
    {"beat":"Agitate","role":"problem","goal":"One quick dry beat showing why the usual workaround fails.","visual_strategy":"Subtle micro-expression or quick clumsy hand gesture with the old way.","product_timing":"Keep product out of frame."},
    {"beat":"Solve","role":"demo","goal":"Demonstrate the product/service fixing the snag smoothly in real time.","visual_strategy":"Clear hands-on demonstration in warm natural light, showing tactile ease.","product_timing":"Product takes center stage naturally in hand/use."},
    {"beat":"Benefit & CTA","role":"cta","goal":"Show the person effortlessly moving on with their day + warm direct ask.","visual_strategy":"Relaxed candid wide/medium frame with natural smile and product visible.","product_timing":"Grounded naturally in frame."}
  ]'::jsonb,
  'Authentic lived-in interior with real textures, everyday props specific to the routine, soft natural window light, and understated brand HEX touches in wardrobe or ceramics.',
  'Natural human cadence (3-5s shots) with one brief pause beat for comedic/relatable recognition.',
  'Keep camera grounded at human eye height; move smoothly from candid observation to clean close-up demo.',
  'Avoid exaggerated infomercial disasters or fake scripted enthusiasm.'
),
(
  'transformation_service', 'bab',
  'Same-World Before-After Bridge (Transformation x BAB)',
  'Establish the heavy Before state, leap visually into the liberating After state, then reveal the product or service as the effortless Bridge connecting the two.',
  '[
    {"beat":"Before","role":"problem","goal":"Show the constrained, draining Before reality with unmistakable physical detail.","visual_strategy":"Tighter framing, cool overcast shadows, visible visual friction/clutter in the real environment.","product_timing":"No product in the Before state."},
    {"beat":"After","role":"hero","goal":"Reveal the bright, effortless After outcome so the viewer immediately wants to live there.","visual_strategy":"Open airy framing, warm golden directional light, calm confident posture and clean environment.","product_timing":"Outcome-first; product can appear subtly or enter in Bridge."},
    {"beat":"Bridge","role":"demo","goal":"Show exactly how the offering bridges Before to After without complexity.","visual_strategy":"Concrete physical action or first_last transformation connecting the two worlds seamlessly.","product_timing":"Feature the real product/service clearly as the catalyst."},
    {"beat":"Action","role":"cta","goal":"Seal the promise with one grounded closing beat.","visual_strategy":"Resolved hero framing aligned with brand colors before the branding closer.","product_timing":"Clean hero visibility."}
  ]'::jsonb,
  'Maintain shared architectural bones across Before and After so the contrast comes from set dressing, light temperature (cool flat -> warm sculpted), posture, and brand HEX accents rather than random unrelated rooms.',
  'Deliberate contrast rhythm: tight 3-4s Before, expansive 4-5s After, crisp 4-5s Bridge.',
  'Use first_last lighting/space shifts or match-cut camera geometry between Before and After.',
  'Never explain the Bridge only in voiceover while showing generic B-roll; make the shift visible on screen.'
),
(
  'cinematic_sensory', 'bab',
  'Atmospheric Alchemical Shift (Cinematic x BAB)',
  'Contrast a muted, sensory-starved Before with a lush, elevated After, revealing the product as the tactile alchemical catalyst between them.',
  '[
    {"beat":"Before","role":"problem","goal":"Create quiet visual tension through muted color, stillness, or flat light.","visual_strategy":"Restrained composition, cool shadows, quiet ambient texture.","product_timing":"Product absent to preserve contrast."},
    {"beat":"After","role":"hero","goal":"Unleash rich warmth, color, texture, and sensory delight.","visual_strategy":"Golden rim light, tactile motion (mist, pour, shimmer, fabric), lush depth of field.","product_timing":"Subtle presence or full sensory payoff."},
    {"beat":"Bridge","role":"demo","goal":"Reveal the product/craft in exquisite detail as the catalyst of the shift.","visual_strategy":"Sculpted close-up / macro-to-wide reveal showing exact real materials and craftsmanship.","product_timing":"Full hero product showcase (when photos exist)."},
    {"beat":"Action","role":"cta","goal":"End on poised, memorable brand resonance.","visual_strategy":"Composed balanced frame with breathing room.","product_timing":"Hero product or serene sensory linger."}
  ]'::jsonb,
  'Architectural minimalism meets rich organic materiality (stone, glass, water, linen, dark wood); dramatic shift from desaturated cool ambient light to warm golden directional light with subtle brand HEX glow.',
  'Unhurried 4-6s cinematic beats with graceful optical movement.',
  'Favor first_last illumination reveals and smooth dolly/orbital movements over rapid cuts.',
  'Avoid generic neon vaporwave glows or over-saturated artificial HDR.'
),
(
  'lifestyle_demo', 'fab',
  'Hands-On Proof of One Standout Feature (Lifestyle x FAB)',
  'Zoom right into one tangible standout feature in action, prove why it outperforms ordinary alternatives, and land on the real everyday benefit felt by the user.',
  '[
    {"beat":"Feature","role":"hook","goal":"Spotlight ONE specific, concrete feature immediately in real physical action.","visual_strategy":"Crisp close-up of hands engaging the exact mechanism, texture, or detail.","product_timing":"Product enters early if photos exist (feature-led)."},
    {"beat":"Advantage","role":"demo","goal":"Visually prove why this feature works better, faster, or cleaner than standard options.","visual_strategy":"Clear real-time physical demonstration showing cause-and-effect without cuts.","product_timing":"Product clearly in active use."},
    {"beat":"Benefit","role":"benefit","goal":"Translate the feature into tangible human relief, confidence, or saved time.","visual_strategy":"Pull back to the person enjoying the real-life outcome in their natural environment.","product_timing":"Product grounded naturally beside the user."},
    {"beat":"Action","role":"cta","goal":"Simple, grounded closing invitation.","visual_strategy":"Clean confident closing frame with natural warmth.","product_timing":"Clear hero recall."}
  ]'::jsonb,
  'Clean, bright, tactile real-world spaces (kitchen counter, sunlit desk, studio bench) where the product''s physical detail stands out sharply against calm matte neutral surfaces and subtle brand HEX props.',
  'Clear, purposeful 4-5s beats — fast enough to stay engaging, slow enough for the eye to verify the feature.',
  'Pair tight detail close-ups with smooth rack-focus or pull-back shots into human context.',
  'Never list 4-5 features at once. Pick ONE concrete feature and prove it visually.'
),
(
  'cinematic_sensory', 'fab',
  'Craftsmanship Spotlight (Cinematic x FAB)',
  'Celebrate one signature craft detail or ingredient with museum-grade cinematography, demonstrate its superior physical behavior, and elevate the emotional benefit.',
  '[
    {"beat":"Feature","role":"hook","goal":"Turn one physical detail (texture, ingredient, finish, mechanism) into visual art.","visual_strategy":"Macro sensory shot with sculpted raking light revealing authentic micro-textures.","product_timing":"Macro product detail or raw signature material."},
    {"beat":"Advantage","role":"demo","goal":"Show the superior physics or precision in motion (smooth pour, clean glide, pure finish).","visual_strategy":"Controlled slow-glide or orbital movement highlighting material superiority.","product_timing":"Real product showcased with strict material fidelity."},
    {"beat":"Benefit","role":"hero","goal":"Connect that craftsmanship to an elevated personal feeling or ritual.","visual_strategy":"Warm atmospheric human interaction or serene hero composition.","product_timing":"Hero placement in sculpted light."},
    {"beat":"Action","role":"cta","goal":"Understated prestige close.","visual_strategy":"Clean symmetrical or rule-of-thirds hero frame with gentle light motion.","product_timing":"Hero product or elevated lifestyle finish."}
  ]'::jsonb,
  'Gallery-grade tactile surfaces (slate, warm plaster, smoked glass, natural timber), dramatic directional raking light that catches micro-texture, disciplined 60-30-10 color palette anchored by brand HEX tones.',
  'Composed 4-6s shots with intentional stillness and fluid optical motion.',
  'Use raking light sweeps, macro-to-wide first_last transitions, and controlled parallax.',
  'Avoid generic turntable 360-spin catalog shots on empty black/white backdrops.'
),
(
  'energetic_performance', 'hook_proof_cta',
  'Direct-Response Knockout (Energetic x Hook-Proof-CTA)',
  'Open with one sharp, undeniable visual hook, immediately back it up with concrete visual proof in motion, and drive straight into a bold offer/CTA with zero filler.',
  '[
    {"beat":"Hook","role":"hook","goal":"Deliver one bold visual/verbal claim in under 2 seconds that stops the thumb.","visual_strategy":"High-contrast punchy framing, sudden physical entrance, or witty visual contradiction.","product_timing":"Optional punchy tease or clean situational interrupt."},
    {"beat":"Proof","role":"proof","goal":"Immediately prove the claim with unmistakable physical evidence in motion.","visual_strategy":"Dynamic multi-beat demo (internal timecodes or crisp tracking shot) showing the real result happening.","product_timing":"Hero product clearly demonstrated if product photos exist."},
    {"beat":"Payoff / Offer","role":"hero","goal":"Reinforce the winning outcome and remove final hesitation.","visual_strategy":"Crisp energetic hero composition with satisfied reaction or gleaming product finish.","product_timing":"Prominent hero frame."},
    {"beat":"CTA","role":"cta","goal":"One sharp, unmistakable direct-response call to action.","visual_strategy":"Bold clean frame with clear visual hierarchy leading into the branding end-card.","product_timing":"Clear hero visual."}
  ]'::jsonb,
  'Punchy contemporary environments with crisp lighting, clean uncluttered foregrounds, strong figure-ground separation, and bold strategic brand HEX accents.',
  'Tight, high-retention 3-4s shots — zero wasted setup, every second earns attention.',
  'Combine snappy internal timecodes, brisk tracking, and crash-zoom/whip-pan punctuation.',
  'No slow atmospheric intros. No vague brand philosophy. Claim -> Proof -> Ask.'
),
(
  'lifestyle_demo', 'hook_proof_cta',
  'Candid Direct Proof (Lifestyle x Hook-Proof-CTA)',
  'Hook with a sharp relatable observation from daily life, prove the benefit immediately through authentic hands-on demo, and close with a warm direct offer.',
  '[
    {"beat":"Hook","role":"hook","goal":"Open with a candid, relatable everyday question or tiny visual surprise.","visual_strategy":"Natural eye-level candid shot in a real location; immediate human presence or tactile action.","product_timing":"Optional natural entrance or set up the claim first."},
    {"beat":"Proof","role":"proof","goal":"Demonstrate the exact real-world result right in front of the camera.","visual_strategy":"Unbroken hands-on demo shot so the proof feels honest and unmanipulated.","product_timing":"Product clearly used and visible in real hands."},
    {"beat":"CTA","role":"cta","goal":"Warm, trustworthy invitation paired with the verified offer/CTA.","visual_strategy":"Friendly natural closing frame with clear product/outcome visibility.","product_timing":"Grounded naturally in frame."}
  ]'::jsonb,
  'Bright, believable real-world interiors with crisp natural daylight, authentic everyday props, real skin/fabric textures, and cohesive brand HEX details.',
  'Direct, natural 3-5s shots with zero filler or fluff.',
  'Keep camera authentic and steady — candid eye-level framing plus one tight proof close-up.',
  'Avoid overly slick corporate commercials; keep it honest, specific, and human.'
)
on conflict (creative_style, creative_approach) do nothing;

-- =====================================================================
-- SEED 2: SCROLL-STOPPING HOOKS (12)
-- =====================================================================
insert into public.ad_creative_hooks (
  slug, name, short_label, prompt_instruction,
  compatible_styles, compatible_approaches, offering_types, requires_product_photo, preferred_omni_mode, weight
) values
(
  'in_medias_res_rush',
  'In Medias Res (Mid-Action Rush)',
  'Mid-Action Hook',
  'Open right in the middle of urgent physical motion at second 0 (waking up late, rushing out a door, grabbing a bag, sudden movement) — ZERO static warm-up. Let the viewer catch up to the story in motion.',
  array['energetic_performance', 'lifestyle_demo'],
  array['aida', 'pas', 'hook_proof_cta'],
  array['product', 'service'], false, 'first_frame', 12
),
(
  'macro_mystery_pullback',
  'Macro Mystery Pull-Back',
  'Macro Mystery',
  'Start so close on an intriguing physical texture, liquid ripple, light reflection, or raw craft detail that the viewer needs 2 seconds to recognize what it is, then pull back smoothly to reveal the full subject and setting.',
  array['cinematic_sensory', 'lifestyle_demo'],
  array['aida', 'fab', 'bab'],
  array['product', 'service'], false, 'first_last', 12
),
(
  'relatable_micro_fail',
  'Relatable Everyday Micro-Fail',
  'Micro-Fail',
  'Open on a dry, universally recognizable 2-second annoyance (spilled coffee, tangled cables, staring at a frozen screen, awkward workaround) played with realistic restraint — zero cartoon overacting.',
  array['lifestyle_demo', 'energetic_performance', 'transformation_service'],
  array['pas', 'bab', 'hook_proof_cta'],
  array['product', 'service'], false, 'first_frame', 12
),
(
  'sound_first_asmr',
  'Sound-First Tactile Trigger',
  'ASMR Trigger',
  'Lead with one unmistakable tactile physical sound paired with tight visual detail (cap click, crisp pour, ceramic clink, latch snap, steam hiss, brush stroke) before any voiceover speaks.',
  array['cinematic_sensory', 'lifestyle_demo'],
  array['aida', 'fab'],
  array['product'], true, 'first_frame', 11
),
(
  'bold_color_interrupt',
  'Signature Color Interrupt',
  'Color Interrupt',
  'Open on a muted neutral environment suddenly pierced by a vivid object or action carrying the brand''s primary/accent HEX color entering frame decisively (sliding through a door, landing on a table, stepping into frame).',
  array['energetic_performance', 'cinematic_sensory'],
  array['aida', 'hook_proof_cta', 'fab'],
  array['product', 'service'], false, 'first_frame', 11
),
(
  'visual_metaphor_open',
  'Concrete Physical Metaphor',
  'Visual Metaphor',
  'Open with a striking real-world physical metaphor for the customer''s state (a desk buried in sticky notes, noisy rain against glass vs. calm interior, a heavy tangled knot loosening) — grounded and cinematic, never cheesy CGI.',
  array['transformation_service', 'cinematic_sensory'],
  array['pas', 'bab', 'aida'],
  array['service', 'product'], false, 'first_last', 11
),
(
  'unexpected_deadpan_twist',
  'Deadpan Surprise / Spit-Take Beat',
  'Deadpan Twist',
  'Open on a calm ordinary moment abruptly punctuated by a tiny comedic surprise or ironic contrast (raising an eyebrow, stopping mid-sip, a dry deadpan opening line that reframes what is on screen).',
  array['energetic_performance', 'lifestyle_demo'],
  array['aida', 'hook_proof_cta', 'pas'],
  array['product', 'service'], false, 'first_frame', 10
),
(
  'light_switch_reveal',
  'Shadow-to-Light Awakening',
  'Light Reveal',
  'Begin in moody low-key silhouette or morning shadow where forms are barely outlined, then sweep a crisp beam of warm directional light across the subject/space to bring everything alive.',
  array['cinematic_sensory', 'transformation_service'],
  array['aida', 'bab', 'fab'],
  array['product', 'service'], false, 'first_last', 11
),
(
  'instant_result_first',
  'Finished Result First',
  'Result First',
  'Start directly on the enviable finished outcome or proof (glowing result, pristine space, effortless performance) for 2-3 seconds, then show how simply it was achieved.',
  array['lifestyle_demo', 'energetic_performance', 'transformation_service'],
  array['hook_proof_cta', 'bab', 'fab'],
  array['product', 'service'], false, 'first_frame', 11
),
(
  'hands_in_motion_open',
  'Hands-Only Craft Opening',
  'Hands Craft',
  'Open tightly on skilled or real everyday hands performing one crisp physical action with the object/tools on a tactile surface — immediate human warmth and clarity without revealing the face yet.',
  array['lifestyle_demo', 'cinematic_sensory'],
  array['fab', 'aida', 'hook_proof_cta'],
  array['product', 'service'], false, 'first_frame', 10
),
(
  'uncomfortable_truth_mirror',
  'Quiet Moment of Recognition',
  'Quiet Truth',
  'Open on an unguarded, honest 3-second moment of pause (leaning back at a cluttered desk, checking a watch in traffic, exhaling before starting over) paired with one dry, resonant opening sentence.',
  array['transformation_service', 'lifestyle_demo'],
  array['pas', 'bab'],
  array['service', 'product'], false, 'first_frame', 10
),
(
  'kinetic_unboxing_arrival',
  'Dynamic Arrival / Delivery Beat',
  'Arrival Beat',
  'Open with the offering arriving physically into the person''s space (sliding across a counter, lifted from a bag, placed decisively on a surface) creating immediate forward momentum.',
  array['energetic_performance', 'lifestyle_demo'],
  array['aida', 'hook_proof_cta', 'fab'],
  array['product'], true, 'first_frame', 10
)
on conflict (slug) do nothing;

-- =====================================================================
-- SEED 3: NARRATIVE DEVICES / STORY ENGINES (10)
-- =====================================================================
insert into public.ad_narrative_devices (
  slug, name, short_label, prompt_instruction, visual_motif_rule,
  compatible_styles, compatible_approaches, offering_types, requires_presenter, weight
) values
(
  'comedic_escalation_payoff',
  'Comedic Escalation + Dry Payoff',
  'Comedic Escalation',
  'Build a crisp mini-story where small everyday obstacles stack up briskly while the narrator stays dryly unbothered, ending on an ironic or delightfully effortless payoff where the product/service wins.',
  'Carry ONE unmistakable recurring visual motif (a bold brand-colored garment, prop, or packaging accent) across every scene so the eye links the entire journey.',
  array['energetic_performance', 'lifestyle_demo'],
  array['aida', 'pas', 'hook_proof_cta'],
  array['product', 'service'], false, 12
),
(
  'sensory_micro_ritual',
  'Sensory Micro-Ritual',
  'Sensory Ritual',
  'Turn a 20-second slice of the day (first quiet morning minute, evening reset, craft preparation) into an intoxicating physical sequence of tactile gestures, light, and material textures.',
  'Thread a consistent directional light signature and recurring tactile material (ceramic, linen, steam, glass reflection) through every shot.',
  array['cinematic_sensory', 'lifestyle_demo'],
  array['aida', 'fab', 'bab'],
  array['product', 'service'], false, 12
),
(
  'same_room_polarity',
  'Same-Space Polarity Shift',
  'Same-Space Shift',
  'Keep the story anchored in the EXACT same physical room/decor, transforming its mood from tense/dim/cluttered into sunlit/clear/effortless so the viewer feels the transformation viscerally.',
  'Keep the exact architectural anchor (window, desk, counter) identical while shifting lighting temperature from cool flat shadow to warm directional glow.',
  array['transformation_service', 'cinematic_sensory', 'lifestyle_demo'],
  array['pas', 'bab'],
  array['service', 'product'], false, 12
),
(
  'match_cut_anchor',
  'Match-Cut Anchor Across Worlds',
  'Match-Cut Journey',
  'Move across 2-3 distinct decors (e.g., home -> city/cafe/work -> home) linked by one consistent physical action or visual anchor (a cup, shoes stepping, a notebook opening, a brand-color object) so cuts feel choreographed.',
  'Repeat the exact same brand-colored anchor object or motion direction across scene boundaries to glue different decors together.',
  array['energetic_performance', 'cinematic_sensory', 'lifestyle_demo'],
  array['aida', 'bab', 'hook_proof_cta'],
  array['product', 'service'], false, 11
),
(
  'show_dont_tell_proof',
  'Pure Visual Proof (Show, Don''t Tell)',
  'Pure Visual Proof',
  'Let physical cause-and-effect do 80% of the selling: show the exact real-time action, reaction, texture change, or side-by-side behavior with minimal, ultra-crisp commentary.',
  'Keep the focal subject framed consistently along the same visual axis so every physical change reads immediately.',
  array['lifestyle_demo', 'energetic_performance', 'cinematic_sensory'],
  array['fab', 'hook_proof_cta', 'pas'],
  array['product', 'service'], false, 11
),
(
  'inner_monologue_contrast',
  'Inner Monologue vs. Calm Reality',
  'Inner Monologue',
  'Pair a candid, witty internal voiceover (what the viewer secretly thinks in that situation) with grounded physical scenes that turn the corner once the product/service steps in.',
  'Use subtle facial micro-expressions and grounded everyday props in brand-accent tones to keep the human story authentic.',
  array['lifestyle_demo', 'transformation_service', 'energetic_performance'],
  array['pas', 'aida', 'bab'],
  array['product', 'service'], false, 11
),
(
  'myth_bust_twist',
  'Expectation vs. Reality Twist',
  'Expectation Twist',
  'Set up the conventional assumption people have about this category in Scene 1, flip it cleanly in Scene 2 with concrete visual proof, and celebrate the smarter way in Scene 3.',
  'Use a decisive visual contrast (stiff/complicated old way vs. fluid effortless new way) accentuated by brand color.',
  array['energetic_performance', 'lifestyle_demo', 'transformation_service'],
  array['hook_proof_cta', 'fab', 'pas'],
  array['product', 'service'], false, 10
),
(
  'chaos_to_calm_relief',
  'Noise-to-Silence Relief',
  'Chaos to Calm',
  'Open in dense visual and acoustic motion (busy street, notifications, hurried hands), then snap abruptly into serene focus and physical calm the moment the offering takes over.',
  'Contrast busy layered foreground movement early on with clean negative space and warm focused light in the second half.',
  array['transformation_service', 'cinematic_sensory', 'energetic_performance'],
  array['pas', 'bab', 'aida'],
  array['service', 'product'], false, 11
),
(
  'craft_origin_to_home',
  'Craftsmanship-to-Everyday Bridge',
  'Craft to Home',
  'Connect the mastery behind how the product/service is made (precision, care, quality) directly to the effortless moment the buyer enjoys it in their own space.',
  'Mirror one signature physical gesture or texture between the craft scene and the customer scene.',
  array['cinematic_sensory', 'lifestyle_demo'],
  array['aida', 'fab', 'bab'],
  array['product', 'service'], false, 10
),
(
  'micro_challenge_test',
  'Real-Life Stress Test',
  'Real-Life Test',
  'Put the product/service through one believable real-life challenge (busy morning, tight deadline, heavy use) and let it pass effortlessly with tangible visual proof.',
  'Keep the brand''s accent color visible as a subtle cue of reliability throughout the test beats.',
  array['energetic_performance', 'lifestyle_demo'],
  array['hook_proof_cta', 'fab', 'pas'],
  array['product', 'service'], false, 10
)
on conflict (slug) do nothing;

-- =====================================================================
-- SEED 4: GEMINI OMNI 1.2 MOTION & VISUAL TECHNIQUES (20)
-- =====================================================================
insert into public.ad_motion_techniques (
  slug, name, compatible_styles, scene_roles, preferred_omni_mode,
  camera_prompt_snippet, video_prompt_snippet, requires_product_photo, weight
) values
(
  'macro_to_wide_pullback',
  'Macro-to-Wide Reveal Pull-Back',
  array['cinematic_sensory', 'lifestyle_demo', 'transformation_service'],
  array['hook', 'hero', 'benefit'],
  'first_last',
  'Start on an intimate 85mm macro close-up with razor-thin depth of field, gliding smoothly backward into a balanced 35mm medium-wide establishing shot.',
  'Continuous uninterrupted pull-back from tight tactile macro texture to the full resolved composition, letting depth of field open gracefully with natural parallax.',
  false, 12
),
(
  'whip_pan_energy',
  'Kinetic Whip-Pan Energy',
  array['energetic_performance', 'lifestyle_demo'],
  array['hook', 'demo', 'problem'],
  'first_frame',
  '35mm handheld dynamic camera at eye level with snappy kinetic horizontal whip-pan momentum and realistic motion blur at the turn.',
  'Launch cleanly from the opening frame into an energetic physical action accented by a brisk purposeful camera whip-pan that follows the subject''s momentum without losing clarity.',
  false, 11
),
(
  'low_angle_tracking',
  'Low-Angle Forward Tracking',
  array['energetic_performance', 'cinematic_sensory', 'lifestyle_demo'],
  array['hook', 'demo', 'proof'],
  'first_frame',
  '28mm wide cinema lens mounted low near floor/counter level, tracking forward smoothly alongside the moving subject with strong foreground parallax.',
  'Track briskly at low angle alongside the forward movement, capturing grounded footsteps/hands, crisp foreground depth passing the lens, and confident momentum.',
  false, 12
),
(
  'light_sweep_transformation',
  'Dramatic Directional Light-Sweep',
  array['cinematic_sensory', 'transformation_service'],
  array['hook', 'hero', 'benefit'],
  'first_last',
  '50mm prime lens on locked fluid slider, subtle lateral drift as sculpted directional light transforms the frame from cool shadow to warm golden clarity.',
  'Smooth continuous lighting evolution from Start Frame shadow to End Frame warm directional illumination, revealing surface grain, subtle dust/steam motes, and crisp reflections.',
  false, 12
),
(
  'timecode_micro_montage',
  'Internal Timecode Micro-Montage',
  array['energetic_performance'],
  array['hook', 'demo', 'problem', 'proof'],
  'reference',
  '35mm crisp commercial lens with punchy kinetic framing shifts synced to brisk physical beats.',
  'Use tight internal timecode beats ([0-1.5s], [1.5-3s], [3-4.5s]) inside one cohesive shot so three distinct rapid physical actions snap cleanly in rhythm with crisp foley.',
  false, 12
),
(
  'rack_focus_reveal',
  'Optical Rack-Focus Reveal',
  array['cinematic_sensory', 'lifestyle_demo', 'transformation_service'],
  array['demo', 'hero', 'benefit'],
  'first_frame',
  '85mm f/1.8 cinema prime with creamy bokeh; slow optical rack-focus shifting sharpness from soft foreground element to crisp hero subject.',
  'Hold a gentle micro-drift while smoothly racking focus from soft foreground atmosphere onto the crisp hero subject, keeping lighting and physical textures lifelike.',
  false, 11
),
(
  'orbital_hero_parallax',
  'Controlled 30-Degree Orbital Parallax',
  array['cinematic_sensory', 'lifestyle_demo'],
  array['hero', 'demo', 'cta'],
  'first_frame',
  '50mm anamorphic-feel prime gliding along a smooth 30-degree arc around the subject so background layers shift with rich parallax.',
  'Arc smoothly 30 degrees around the subject while preserving exact geometry, materials, and labels; catch natural specular highlights moving gently across real surfaces.',
  true, 11
),
(
  'crash_zoom_reaction',
  'Punchy Push-In on Micro-Reaction',
  array['energetic_performance', 'lifestyle_demo'],
  array['hook', 'problem', 'proof'],
  'first_frame',
  '50mm lens executing a crisp decisive push-in onto the character''s eyes and subtle deadpan reaction.',
  'Hold natural motion for a beat, then punctuate the comedic or surprise moment with a crisp decisive optical push-in as the character reacts subtly.',
  false, 10
),
(
  'overhead_flatlay_choreography',
  'Overhead Top-Down Choreography',
  array['lifestyle_demo', 'energetic_performance', 'cinematic_sensory'],
  array['hook', 'demo', 'proof'],
  'first_frame',
  '90-degree locked overhead top-down 35mm frame over a tactile surface with crisp directional side light casting subtle grounded shadows.',
  'Hands enter cleanly from frame edges to arrange, open, pour, or activate the subject with crisp rhythmic precision and lifelike shadows across the tabletop.',
  false, 11
),
(
  'handheld_intimate_pov',
  'Authentic First-Person / Over-Shoulder POV',
  array['lifestyle_demo', 'transformation_service'],
  array['demo', 'problem', 'benefit'],
  'first_frame',
  '35mm natural handheld camera slightly over the shoulder with subtle organic breathing motion and eye-level intimacy.',
  'Follow the character''s hands and gaze organically through the real task with natural micro-movement, believable weight, and crisp tactile foley.',
  false, 11
),
(
  'before_after_same_camera',
  'Locked-Axis Before-to-After Morph',
  array['transformation_service', 'cinematic_sensory'],
  array['hero', 'benefit', 'proof'],
  'first_last',
  '35mm tripod-locked architectural framing keeping room geometry 100% aligned while light, order, and atmosphere transform.',
  'Seamless continuous transformation from the tense/cluttered Start Frame into the sunlit, serene End Frame across the exact same room geometry with zero jitter.',
  false, 12
),
(
  'lateral_dolly_reveal',
  'Foreground Wipe Lateral Dolly',
  array['cinematic_sensory', 'lifestyle_demo', 'transformation_service'],
  array['hook', 'benefit', 'hero'],
  'first_frame',
  '40mm cinema lens dollying smoothly sideways past a soft out-of-focus foreground edge (doorframe, plant leaf, glass edge) to uncover the scene.',
  'Glide smoothly sideways past the soft foreground element to unveil the subject mid-action in crisp directional light with natural spatial depth.',
  false, 11
),
(
  'tilt_up_hero_entrance',
  'Grounded Tilt-Up Hero Reveal',
  array['cinematic_sensory', 'energetic_performance', 'lifestyle_demo'],
  array['hero', 'cta', 'demo'],
  'first_last',
  '50mm lens tilting smoothly upward from grounded base/surface detail to full composed hero framing.',
  'Begin on tactile surface detail and tilt upward in one fluid motion to reveal the full subject framed cleanly against warm rim light.',
  false, 10
),
(
  'sensory_physics_closeup',
  'Tactile Micro-Physics Close-Up',
  array['cinematic_sensory'],
  array['hook', 'demo', 'hero'],
  'first_frame',
  '100mm macro cinema lens with shallow depth of field and high-contrast raking backlight capturing micro-physics.',
  'Slow, hypnotic real-world physics — fine condensation beading, silky pour, rising wisps of steam, crisp fabric ripple, or light caustics dancing naturally across the surface.',
  false, 12
),
(
  'kinetic_walk_and_talk',
  'Backward Steadicam Walk-Track',
  array['energetic_performance', 'lifestyle_demo'],
  array['hook', 'problem', 'benefit', 'cta'],
  'reference',
  '35mm steadicam retreating smoothly ahead of the walking subject at chest-to-eye height with lively environmental depth behind them.',
  'Retreat smoothly in front of the subject as they move purposefully through the space with natural stride, clothing movement, and candid conversational delivery.',
  false, 10
),
(
  'tabletop_slide_snap',
  'Crisp Tabletop Slide & Settle',
  array['energetic_performance', 'lifestyle_demo'],
  array['hook', 'demo', 'cta'],
  'first_frame',
  '50mm low tabletop eye-level frame focusing sharply along the surface plane with crisp side light.',
  'The subject slides or sets down cleanly into crisp focus on the tactile surface with natural physical momentum, subtle vibration, and clear acoustic impact.',
  true, 10
),
(
  'calm_wide_exhale',
  'Expansive Pull-Back Exhale',
  array['transformation_service', 'cinematic_sensory', 'lifestyle_demo'],
  array['benefit', 'hero', 'cta'],
  'first_frame',
  '35mm smooth slow retreat widening from the character''s relieved expression to show the whole calm, sunlit space around them.',
  'Pull back gently as the character relaxes their shoulders and exhales, revealing the harmonious, uncluttered space bathed in warm natural light.',
  false, 11
),
(
  'detail_cut_action_sequence',
  'Two-Beat Hands & Reaction Sequence',
  array['lifestyle_demo', 'energetic_performance'],
  array['demo', 'proof'],
  'reference',
  '50mm natural commercial lens combining tight hands-on action framing with a clean medium reaction angle in identical lighting.',
  'Flow cleanly via internal timecodes ([0-2s] tight hands executing the action cleanly -> [2-4.5s] immediate candid human reaction in the same room and light).',
  false, 11
),
(
  'silhouette_to_clarity_arc',
  'Backlit Silhouette-to-Front Arc',
  array['cinematic_sensory', 'transformation_service'],
  array['hook', 'hero'],
  'first_last',
  '50mm lens arcing smoothly from backlit edge-lit silhouette into clear front three-quarter key lighting.',
  'Arc continuously from dramatic rim-lit silhouette in the Start Frame into full warm three-quarter clarity in the End Frame, preserving every material detail.',
  false, 10
),
(
  'crisp_product_lock_glow',
  'Poised Hero Lock with Living Light',
  array['cinematic_sensory', 'lifestyle_demo', 'energetic_performance', 'transformation_service'],
  array['hero', 'cta'],
  'first_frame',
  '65mm commercial prime with subtle micro-push and living dappled natural light moving softly across the background surface.',
  'Keep the hero subject rock-steady and sharp while living light reflections, subtle air/steam motion, or soft shadow drift breathe life into the final beat.',
  true, 11
)
on conflict (slug) do nothing;

-- =====================================================================
-- SEED 5: NATIVE OMNI AUDIO ARCHETYPES (8)
-- =====================================================================
insert into public.ad_audio_styles (
  slug, name, short_label, compatible_styles, compatible_approaches,
  voice_direction, foley_direction, music_direction, pacing_rule, weight
) values
(
  'deadpan_ironic_calm',
  'Deadpan Dry Narrator',
  'Deadpan Dry',
  array['energetic_performance', 'lifestyle_demo'],
  array['aida', 'pas', 'hook_proof_cta'],
  'Dry, understated, slightly deadpan conversational voiceover (calm radio-host / witty friend delivery) contrasting humorously with kinetic visuals.',
  'Sharp punctuated real-world foley (door latch, cup clink, keyboard clatter, sneaker squeak, crisp tap) timed to visual beats.',
  'Upbeat modern indie-electronic groove with tight rhythmic pulse sitting cleanly underneath speech.',
  'Short punchy clauses (5-10 words per clip) with crisp comedic pauses; every line finishes 0.4s before clip end.',
  12
),
(
  'asmr_foley_first',
  'Tactile ASMR Foley-First',
  'ASMR Foley',
  array['cinematic_sensory', 'lifestyle_demo'],
  array['aida', 'fab', 'bab'],
  'Minimal, warm, intimate close-mic voice entering gently only on key beats — allow at least one shot to breathe on pure tactile sound.',
  'Hyper-crisp foreground tactile foley (liquid pour, cap twist, steam whisper, linen brush, ceramic touch) mixed front and center.',
  'Sparse warm atmospheric pad or subtle acoustic texture that never competes with foley.',
  'Unhurried 4-8 word phrases with generous natural silence around tactile sound effects.',
  12
),
(
  'punchy_conversational',
  'Punchy Direct Conversational',
  'Punchy Direct',
  array['energetic_performance', 'lifestyle_demo'],
  array['hook_proof_cta', 'pas', 'aida', 'fab'],
  'Confident, crisp, modern everyday voice — zero cheesy radio announcer pitch; speaks like a sharp friend sharing a genuine discovery.',
  'Clean, snappy practical SFX reinforcing every key gesture and transition.',
  'Tight energetic percussive bed that builds cleanly toward the proof and CTA.',
  'Direct sentences of 6-12 words calibrated strictly to clip duration, ending 0.4s early.',
  12
),
(
  'cinematic_sparse_breath',
  'Cinematic Sparse + Silence Beat',
  'Cinematic Sparse',
  array['cinematic_sensory', 'transformation_service'],
  array['aida', 'bab', 'fab'],
  'Poised, resonant, calm voice with quiet authority; speaks few carefully chosen words with deliberate breathing space.',
  'Soft natural room tone and refined physical textures (wind, glass shimmer, soft footsteps, gentle pour).',
  'Minimalist contemporary cello/piano or warm analog synth swell that opens emotionally during the reveal.',
  'Leave intentional musical/ambient breath; 5-9 meaningful words per beat.',
  11
),
(
  'rhythmic_foley_sync',
  'Rhythmic Foley-Driven Groove',
  'Rhythmic Foley',
  array['energetic_performance', 'cinematic_sensory'],
  array['aida', 'hook_proof_cta', 'fab'],
  'Crisp, rhythmic, tightly edited voiceover phrases riding the exact beat of the visual actions.',
  'Everyday object sounds (click, snap, pour, step, zip) act as musical percussion driving the spot forward.',
  'Minimal rhythmic bass/percussion groove synced seamlessly with foley hits.',
  'Short staccato phrases (4-8 words) matching rapid physical beats cleanly.',
  11
),
(
  'warm_human_confidant',
  'Warm Authentic Confidant',
  'Warm Human',
  array['lifestyle_demo', 'transformation_service'],
  array['pas', 'bab', 'aida', 'fab'],
  'Warm, grounded, relatable human voice speaking naturally in first or second person — empathetic during friction, genuinely relieved during payoff.',
  'Believable room ambiance and soft natural hands-on sounds.',
  'Warm understated acoustic guitar / soft keys bed that lifts subtly once the solution arrives.',
  'Natural conversational pacing (7-12 words per clip), never rushed, finishing 0.4s before clip end.',
  12
),
(
  'contrast_noise_to_calm',
  'Tension-to-Stillness Audio Shift',
  'Noise-to-Calm',
  array['transformation_service', 'energetic_performance'],
  array['pas', 'bab'],
  'Slightly brisk tense cadence during Problem/Before, dropping into a noticeably slower, calmer, grounded tone once the solution arrives.',
  'Layered everyday noise early (notifications, chatter, hurried typing) cutting sharply to pure serene room tone and a single clean tactile sound.',
  'Subtle pulsing tension bed that clears into warm open chords at the turning point.',
  'Use a brief 0.5s near-silence reset at the turning point so the calm voice lands hard.',
  11
),
(
  'editorial_luxury_minimal',
  'Editorial Prestige Minimal',
  'Editorial Minimal',
  array['cinematic_sensory'],
  array['aida', 'fab', 'bab'],
  'Refined, unhurried, low-register editorial voice — effortless confidence, zero urgency or exclamation marks.',
  'Micro-detailed luxury foley (heavy glass, silk movement, soft stone contact).',
  'Subtle architectural ambient score with warm sub-bass resonance.',
  'Ultra-economical phrasing (4-7 words per shot) with calm pauses.',
  10
)
on conflict (slug) do nothing;
