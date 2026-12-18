import {
  AD_CONCEPT_OMNI_MODES,
  AD_CREATIVE_APPROACH_META,
  AD_CREATIVE_STYLE_META,
  type AdConceptOmniMode,
} from "@/lib/ads/constants"
import {
  adCreativeRecipeSchema,
  type AdCreativeRecipe,
  type AdSettings,
  type BrandBrief,
} from "@/lib/ads/schemas"
import { createAdminClient } from "@/services/supabase/admin"

type ToneTag =
  | "technical"
  | "professional"
  | "premium"
  | "editorial"
  | "sensory"
  | "warm"
  | "direct"
  | "bold"
  | "playful"

interface PlaybookRow {
  creative_style: string
  creative_approach: string
  title: string
  narrative_spine: string
  beat_architecture: unknown
  set_dressing_rules: string
  pacing_curve: string
  visual_rhythm_rules: string
  anti_cliche_rules: string
}

interface HookRow {
  slug: string
  name: string
  short_label: string
  prompt_instruction: string
  compatible_styles: string[] | null
  compatible_approaches: string[] | null
  offering_types: string[] | null
  requires_product_photo: boolean
  requires_human?: boolean | null
  tone_tags?: string[] | null
  incompatible_narrative_slugs?: string[] | null
  preferred_omni_mode: string
  weight: number
}

interface NarrativeRow {
  slug: string
  name: string
  short_label: string
  prompt_instruction: string
  visual_motif_rule: string
  compatible_styles: string[] | null
  compatible_approaches: string[] | null
  offering_types: string[] | null
  requires_presenter: boolean
  requires_human?: boolean | null
  tone_tags?: string[] | null
  weight: number
}

interface MotionRow {
  slug: string
  name: string
  compatible_styles: string[] | null
  scene_roles: string[] | null
  preferred_omni_mode: string
  camera_prompt_snippet: string
  video_prompt_snippet: string
  requires_product_photo: boolean
  requires_human?: boolean | null
  weight: number
}

interface AudioRow {
  slug: string
  name: string
  short_label: string
  compatible_styles: string[] | null
  compatible_approaches: string[] | null
  voice_direction: string
  foley_direction: string
  music_direction: string
  pacing_rule: string
  tone_tags?: string[] | null
  weight: number
}

interface BrandToneProfile {
  desired: Set<ToneTag>
  disallowed: Set<ToneTag>
}

function inferBrandToneProfile(
  brandBrief: BrandBrief,
  settings: AdSettings,
): BrandToneProfile {
  const haystack = [
    brandBrief.brandTone,
    brandBrief.category,
    brandBrief.summary,
    brandBrief.targetAudience,
    brandBrief.productName,
    settings.creativeNotes,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()

  const desired = new Set<ToneTag>()
  const disallowed = new Set<ToneTag>()

  const isPlayful =
    /\b(fun|playful|witty|ironic|humor|humorous|comedy|comedic|sarcastic|quirky|amuzant|juc[aă]u[sș]|ironic[aă]?|hazliu|glume[tț])\b/i.test(
      haystack,
    )
  const isTechnical =
    /\b(technical|tehnic|agricol|agricultur|industrial|medical|pharma|clinic|clinic[aă]|b2b|engineering|ingineri|chimic|fungicid|erbicid|seminte|fermier|farm|enterprise|software|finance|financiar|legal|juridic|construc[tț]ii|auto|mecanic)\b/i.test(
      haystack,
    )
  const isProfessional =
    /\b(professional|profesional|expert|autoritar|serios|trust|credibil|oficial|corporate|consultan[tț]|business|clinic|certificat)\b/i.test(
      haystack,
    )
  const isPremium =
    /\b(luxury|lux|premium|prestige|editorial|high[- ]end|boutique|artisan|artizanal|rafinat|elegant|exclusiv|fine|perfume|parfum|jewel|bijuter|wine|vin)\b/i.test(
      haystack,
    )
  const isSensory =
    /\b(sensory|senzorial|aroma|arom[aă]|textur[aă]|coffee|cafea|chocolate|ciocolat|skincare|beauty|cosmetic|spa|fragrance|parfum|gourmet|culinar|taste|gust)\b/i.test(
      haystack,
    )
  const isWarm =
    /\b(warm|cald|human|uman|family|famili|friendly|prietenos|natural|organic|bio|biologic|eco|care|grij[aă]|home|acas[aă]|wellness|s[aă]n[aă]tate)\b/i.test(
      haystack,
    )
  const isBold =
    /\b(bold|energetic|urgent|fast|rapid|performance|sport|fitness|sale|discount|reducere|ofert[aă]|promo|impact|puternic|dinamic)\b/i.test(
      haystack,
    )

  if (isTechnical) {
    desired.add("technical")
    desired.add("professional")
    desired.add("direct")
  }
  if (isProfessional) {
    desired.add("professional")
    desired.add("direct")
  }
  if (isPremium) {
    desired.add("premium")
    desired.add("editorial")
  }
  if (isSensory) {
    desired.add("sensory")
  }
  if (isWarm) {
    desired.add("warm")
  }
  if (isBold || settings.creativeStyle === "viral_spectacle") {
    desired.add("bold")
    desired.add("direct")
  }
  if (isPlayful) {
    desired.add("playful")
  }

  // Prevent random comedy/deadpan irony from leaking into serious technical, medical, or luxury brands
  if ((isTechnical || isProfessional || isPremium) && !isPlayful) {
    disallowed.add("playful")
  }

  return { desired, disallowed }
}

function isToneBlocked(
  tags: string[] | null | undefined,
  profile: BrandToneProfile,
): boolean {
  if (!tags || tags.length === 0 || profile.disallowed.size === 0) return false
  const hasDisallowed = tags.some((t) => profile.disallowed.has(t as ToneTag))
  if (!hasDisallowed) return false
  // Block if the item leans predominantly on a disallowed tone (e.g. playful+bold with no matching desired tone)
  const hasStrongDesiredMatch = tags.some(
    (t) =>
      profile.desired.has(t as ToneTag) &&
      !profile.disallowed.has(t as ToneTag) &&
      t !== "bold",
  )
  return !hasStrongDesiredMatch
}

function computeToneMultiplier(
  tags: string[] | null | undefined,
  profile: BrandToneProfile,
): number {
  if (!tags || tags.length === 0) return 1
  let matches = 0
  for (const tag of tags) {
    if (profile.desired.has(tag as ToneTag)) {
      matches += 1
    }
  }
  const hasDisallowed = tags.some((t) => profile.disallowed.has(t as ToneTag))
  if (hasDisallowed && matches === 0) return 0.15
  if (matches >= 2) return 2.8
  if (matches === 1) return 1.8
  return 1
}

function coerceConceptMode(raw: string): AdConceptOmniMode {
  if ((AD_CONCEPT_OMNI_MODES as readonly string[]).includes(raw)) {
    return raw as AdConceptOmniMode
  }
  return "first_frame"
}

function includesOrEmpty(list: string[] | null | undefined, val: string): boolean {
  if (!list || list.length === 0) return true
  return list.includes(val)
}

function pickWeighted<
  T extends { slug: string; weight?: number; tone_tags?: string[] | null },
>(
  items: T[],
  avoidStrict: Set<string>,
  avoidSoft: Set<string>,
  toneProfile?: BrandToneProfile,
): T | null {
  if (items.length === 0) return null

  const toneSafe = toneProfile
    ? items.filter((item) => !isToneBlocked(item.tone_tags, toneProfile))
    : items
  const tonePool = toneSafe.length > 0 ? toneSafe : items

  const withoutStrict = tonePool.filter((item) => !avoidStrict.has(item.slug))
  const pool = withoutStrict.length > 0 ? withoutStrict : tonePool
  const withoutSoft = pool.filter((item) => !avoidSoft.has(item.slug))
  const preferred = withoutSoft.length > 0 ? withoutSoft : pool

  const weighted = preferred.map((item) => {
    const base = Math.max(1, Number(item.weight ?? 10))
    const mult = toneProfile
      ? computeToneMultiplier(item.tone_tags, toneProfile)
      : 1
    return { item, score: Math.max(0.1, base * mult) }
  })

  const totalWeight = weighted.reduce((sum, entry) => sum + entry.score, 0)
  let roll = Math.random() * totalWeight
  for (const entry of weighted) {
    roll -= entry.score
    if (roll <= 0) return entry.item
  }
  return weighted[weighted.length - 1]?.item ?? null
}

const SPECTACLE_MOTION_SLUGS = new Set([
  "full_360_hero_orbit",
  "fast_180_dynamic_orbit",
  "fpv_drone_flythrough",
  "fpv_vertical_dive",
  "gods_eye_topdown_descent",
  "gods_eye_topdown_rise",
  "bullet_time_freeze_orbit",
  "vertigo_dolly_zoom",
  "speed_ramp_hero_snap",
  "portal_pass_through",
])

const CLEAN_CLARITY_MOTION_SLUGS = new Set([
  "lateral_dolly_reveal",
  "rack_focus_reveal",
  "crisp_product_lock_glow",
  "low_angle_tracking",
  "overhead_flatlay_choreography",
  "tabletop_slide_snap",
  "calm_wide_exhale",
  "tilt_up_hero_entrance",
  "macro_to_wide_pullback",
])

function buildRoleSlotsFromPlaybook(
  playbook: AdCreativeRecipe["playbook"],
): Array<{ label: string; roles: string[] }> {
  const roleAliasMap: Record<string, string[]> = {
    hook: ["hook", "problem"],
    problem: ["problem", "hook"],
    demo: ["demo", "proof", "problem"],
    benefit: ["benefit", "proof", "demo"],
    proof: ["proof", "demo", "benefit"],
    hero: ["hero", "cta", "benefit"],
    cta: ["cta", "hero"],
  }

  const seen = new Set<string>()
  const slots: Array<{ label: string; roles: string[] }> = []

  for (const beat of playbook.beatArchitecture) {
    const role = beat.role.trim().toLowerCase()
    if (!role || seen.has(role)) continue
    seen.add(role)
    slots.push({
      label: role,
      roles: roleAliasMap[role] ?? [role, "demo", "hero"],
    })
  }

  if (slots.length >= 3) {
    return slots.slice(0, 4)
  }

  return [
    { label: "hook", roles: ["hook", "problem"] },
    { label: "demo", roles: ["demo", "problem", "proof"] },
    { label: "benefit", roles: ["benefit", "proof", "demo"] },
    { label: "hero", roles: ["hero", "cta"] },
  ]
}

function fallbackPlaybook(settings: AdSettings): AdCreativeRecipe["playbook"] {
  const styleMeta = AD_CREATIVE_STYLE_META[settings.creativeStyle]
  const approachMeta = AD_CREATIVE_APPROACH_META[settings.creativeApproach]
  return {
    creativeStyle: settings.creativeStyle,
    creativeApproach: settings.creativeApproach,
    title: `${styleMeta.label} x ${approachMeta.label}`,
    narrativeSpine: `${approachMeta.description} Executed with ${styleMeta.description}`,
    beatArchitecture: [],
    setDressingRules:
      "Grounded real-world architecture with 4-6 domain-specific physical props, tactile materials, real light direction, and 60-30-10 color balance with brand HEX accents.",
    pacingCurve: "Natural 3-6s shots paced cleanly to story beats.",
    visualRhythmRules:
      "Vary framing and camera trajectories purposefully across shots; never repeat static push-ins.",
    antiClicheRules:
      "Avoid stock-photo grins, blank studio voids, generic labels, and artificial CGI sheen.",
  }
}

export async function compileCreativeRecipe(input: {
  userId: string
  projectId: string
  brandBrief: BrandBrief
  settings: AdSettings
  hasProductPhotos: boolean
  previousRecipe?: AdCreativeRecipe | null
  shuffle?: boolean
}): Promise<AdCreativeRecipe> {
  const admin = createAdminClient()

  const [
    playbooksRes,
    hooksRes,
    narrativesRes,
    motionsRes,
    audioRes,
    recentProjectsRes,
  ] = await Promise.all([
    admin
      .from("ad_creative_playbooks")
      .select("*")
      .eq("is_active", true),
    admin
      .from("ad_creative_hooks")
      .select("*")
      .eq("is_active", true),
    admin
      .from("ad_narrative_devices")
      .select("*")
      .eq("is_active", true),
    admin
      .from("ad_motion_techniques")
      .select("*")
      .eq("is_active", true),
    admin
      .from("ad_audio_styles")
      .select("*")
      .eq("is_active", true),
    admin
      .from("ad_projects")
      .select("id, creative_recipe")
      .eq("user_id", input.userId)
      .neq("id", input.projectId)
      .not("creative_recipe", "is", null)
      .order("updated_at", { ascending: false })
      .limit(5),
  ])

  const playbooks = (playbooksRes.data ?? []) as PlaybookRow[]
  const hooks = (hooksRes.data ?? []) as HookRow[]
  const narratives = (narrativesRes.data ?? []) as NarrativeRow[]
  const motions = (motionsRes.data ?? []) as MotionRow[]
  const audioStyles = (audioRes.data ?? []) as AudioRow[]

  const toneProfile = inferBrandToneProfile(input.brandBrief, input.settings)

  // Collect recently used slugs for anti-repetition
  const recentHookSlugs = new Set<string>()
  const recentNarrativeSlugs = new Set<string>()
  const recentAudioSlugs = new Set<string>()
  const recentMotionSlugs = new Set<string>()

  for (const row of recentProjectsRes.data ?? []) {
    const parsed = adCreativeRecipeSchema.safeParse(row.creative_recipe)
    if (!parsed.success) continue
    recentHookSlugs.add(parsed.data.hook.slug)
    recentNarrativeSlugs.add(parsed.data.narrativeDevice.slug)
    recentAudioSlugs.add(parsed.data.audioStyle.slug)
    for (const m of parsed.data.motionTechniques) {
      recentMotionSlugs.add(m.slug)
    }
  }

  const strictHookAvoid = new Set<string>()
  const strictNarrativeAvoid = new Set<string>()
  const strictAudioAvoid = new Set<string>()
  const strictMotionAvoid = new Set<string>()

  if (input.shuffle && input.previousRecipe) {
    strictHookAvoid.add(input.previousRecipe.hook.slug)
    strictNarrativeAvoid.add(input.previousRecipe.narrativeDevice.slug)
    strictAudioAvoid.add(input.previousRecipe.audioStyle.slug)
    for (const m of input.previousRecipe.motionTechniques) {
      strictMotionAvoid.add(m.slug)
    }
  }

  const style = input.settings.creativeStyle
  const approach = input.settings.creativeApproach
  const offering = input.brandBrief.offeringType || "product"

  // 1. Exact Style x Approach playbook
  const matchedPlaybook =
    playbooks.find(
      (p) => p.creative_style === style && p.creative_approach === approach,
    ) ??
    playbooks.find((p) => p.creative_style === style) ??
    null

  const playbook: AdCreativeRecipe["playbook"] = matchedPlaybook
    ? {
        creativeStyle: style,
        creativeApproach: approach,
        title: matchedPlaybook.title,
        narrativeSpine: matchedPlaybook.narrative_spine,
        beatArchitecture: Array.isArray(matchedPlaybook.beat_architecture)
          ? matchedPlaybook.beat_architecture
          : [],
        setDressingRules: matchedPlaybook.set_dressing_rules,
        pacingCurve: matchedPlaybook.pacing_curve,
        visualRhythmRules: matchedPlaybook.visual_rhythm_rules,
        antiClicheRules: matchedPlaybook.anti_cliche_rules,
      }
    : fallbackPlaybook(input.settings)

  // 2. Narrative Device selection FIRST so Hook and Audio stay coherent with the story arc
  const eligibleNarratives = narratives.filter(
    (n) =>
      includesOrEmpty(n.compatible_styles, style) &&
      includesOrEmpty(n.compatible_approaches, approach) &&
      includesOrEmpty(n.offering_types, offering) &&
      (!n.requires_presenter || input.settings.hasPresenter),
  )
  const fallbackNarratives = narratives.filter(
    (n) =>
      includesOrEmpty(n.compatible_styles, style) &&
      (!n.requires_presenter || input.settings.hasPresenter),
  )
  const baseNarratives =
    eligibleNarratives.length > 0
      ? eligibleNarratives
      : fallbackNarratives.length > 0
        ? fallbackNarratives
        : narratives

  const nonHumanNarratives = !input.settings.hasPresenter
    ? baseNarratives.filter((n) => !n.requires_human)
    : baseNarratives
  const narrativePool =
    nonHumanNarratives.length > 0 ? nonHumanNarratives : baseNarratives

  const chosenNarrative = pickWeighted(
    narrativePool,
    strictNarrativeAvoid,
    recentNarrativeSlugs,
    toneProfile,
  )

  // 3. Hook selection (filtered by style, approach, offering, product availability, AND narrative compatibility)
  const isHookCompatibleWithNarrative = (h: HookRow) => {
    if (!chosenNarrative) return true
    const blocked = h.incompatible_narrative_slugs ?? []
    return !blocked.includes(chosenNarrative.slug)
  }

  const eligibleHooks = hooks.filter(
    (h) =>
      includesOrEmpty(h.compatible_styles, style) &&
      includesOrEmpty(h.compatible_approaches, approach) &&
      includesOrEmpty(h.offering_types, offering) &&
      (!h.requires_product_photo || input.hasProductPhotos) &&
      isHookCompatibleWithNarrative(h),
  )
  const fallbackHooks = hooks.filter(
    (h) =>
      includesOrEmpty(h.compatible_styles, style) &&
      (!h.requires_product_photo || input.hasProductPhotos) &&
      isHookCompatibleWithNarrative(h),
  )
  const baseHooks =
    eligibleHooks.length > 0
      ? eligibleHooks
      : fallbackHooks.length > 0
        ? fallbackHooks
        : hooks

  const nonHumanHooks = !input.settings.hasPresenter
    ? baseHooks.filter((h) => !h.requires_human)
    : baseHooks
  const hookPool = nonHumanHooks.length > 0 ? nonHumanHooks : baseHooks

  const chosenHook = pickWeighted(
    hookPool,
    strictHookAvoid,
    recentHookSlugs,
    toneProfile,
  )

  // 4. Audio Archetype selection (tone-aware + coherent with Hook & Narrative)
  const eligibleAudio = audioStyles.filter(
    (a) =>
      includesOrEmpty(a.compatible_styles, style) &&
      includesOrEmpty(a.compatible_approaches, approach),
  )
  const fallbackAudio = audioStyles.filter((a) =>
    includesOrEmpty(a.compatible_styles, style),
  )
  let audioPool =
    eligibleAudio.length > 0
      ? eligibleAudio
      : fallbackAudio.length > 0
        ? fallbackAudio
        : audioStyles

  if (chosenHook?.slug === "sound_first_asmr") {
    const foleyLed = audioPool.filter((a) =>
      [
        "asmr_foley_first",
        "cinematic_sparse_breath",
        "rhythmic_foley_sync",
        "authoritative_expert",
      ].includes(a.slug),
    )
    if (foleyLed.length > 0) audioPool = foleyLed
  }

  const chosenAudio = pickWeighted(
    audioPool,
    strictAudioAvoid,
    recentAudioSlugs,
    toneProfile,
  )

  // 5. Select distinct Omni Motion Techniques aligned to Playbook beat roles
  const eligibleMotions = motions.filter(
    (m) =>
      includesOrEmpty(m.compatible_styles, style) &&
      (!m.requires_product_photo || input.hasProductPhotos),
  )
  const baseMotionPool = eligibleMotions.length > 0 ? eligibleMotions : motions

  const storyExpectsHuman =
    input.settings.hasPresenter ||
    Boolean(chosenHook?.requires_human) ||
    Boolean(chosenNarrative?.requires_human)

  const humanFilteredMotions = !storyExpectsHuman
    ? baseMotionPool.filter((m) => !m.requires_human)
    : baseMotionPool
  const motionPool =
    humanFilteredMotions.length >= 4 ? humanFilteredMotions : baseMotionPool

  const roleSlots = buildRoleSlotsFromPlaybook(playbook)

  const pickedMotionSlugs = new Set<string>()
  const motionTechniques: AdCreativeRecipe["motionTechniques"] = []

  // For viral_spectacle: cap radical camera stunts to MAX 2 signature peaks
  // (Opening Hook + Hero Peak) and give middle proof/demo/CTA slots clean,
  // readable camera moves so the ad tells a cohesive story with breathing room.
  const spectacleSlotIndexes = new Set<number>()
  if (style === "viral_spectacle" && roleSlots.length > 0) {
    spectacleSlotIndexes.add(0)
    const heroIdx = roleSlots.findIndex(
      (slot, idx) => idx > 0 && slot.label === "hero",
    )
    if (heroIdx !== -1) {
      spectacleSlotIndexes.add(heroIdx)
    } else if (roleSlots.length >= 3) {
      spectacleSlotIndexes.add(roleSlots.length - 1)
    }
  }

  const allHumanSafeMotions = !storyExpectsHuman
    ? motions.filter(
        (m) =>
          !m.requires_human &&
          (!m.requires_product_photo || input.hasProductPhotos),
      )
    : motions.filter((m) => !m.requires_product_photo || input.hasProductPhotos)

  for (let slotIdx = 0; slotIdx < roleSlots.length; slotIdx++) {
    const slot = roleSlots[slotIdx]
    const isViralSpectacleStyle = style === "viral_spectacle"
    const isSpectaclePeakSlot = spectacleSlotIndexes.has(slotIdx)

    const activePool = isViralSpectacleStyle
      ? isSpectaclePeakSlot
        ? motionPool.filter((m) => SPECTACLE_MOTION_SLUGS.has(m.slug))
        : allHumanSafeMotions.filter((m) =>
            CLEAN_CLARITY_MOTION_SLUGS.has(m.slug),
          )
      : motionPool

    const effectivePool = activePool.length > 0 ? activePool : motionPool

    const slotCandidates = effectivePool.filter(
      (m) =>
        !pickedMotionSlugs.has(m.slug) &&
        (m.scene_roles ?? []).some((r) => slot.roles.includes(r)),
    )
    const fallbackCandidates = effectivePool.filter(
      (m) => !pickedMotionSlugs.has(m.slug),
    )
    const picked = pickWeighted(
      slotCandidates.length > 0 ? slotCandidates : fallbackCandidates,
      strictMotionAvoid,
      recentMotionSlugs,
    )
    if (picked) {
      pickedMotionSlugs.add(picked.slug)
      motionTechniques.push({
        slug: picked.slug,
        name: picked.name,
        targetRole: slot.label,
        preferredOmniMode:
          !input.hasProductPhotos && picked.preferred_omni_mode === "reference"
            ? "first_frame"
            : coerceConceptMode(picked.preferred_omni_mode),
        cameraPromptSnippet: picked.camera_prompt_snippet,
        videoPromptSnippet: picked.video_prompt_snippet,
      })
    }
  }

  return adCreativeRecipeSchema.parse({
    playbook,
    hook: chosenHook
      ? {
          slug: chosenHook.slug,
          name: chosenHook.name,
          shortLabel: chosenHook.short_label,
          promptInstruction: chosenHook.prompt_instruction,
          preferredOmniMode:
            !input.hasProductPhotos &&
            chosenHook.preferred_omni_mode === "reference"
              ? "first_frame"
              : coerceConceptMode(chosenHook.preferred_omni_mode),
        }
      : {
          slug: "default_hook",
          name: "Kinetic Opening",
          shortLabel: "Kinetic Hook",
          promptInstruction:
            "Open immediately mid-action with concrete visual curiosity — zero static warm-up.",
          preferredOmniMode: "first_frame",
        },
    narrativeDevice: chosenNarrative
      ? {
          slug: chosenNarrative.slug,
          name: chosenNarrative.name,
          shortLabel: chosenNarrative.short_label,
          promptInstruction: chosenNarrative.prompt_instruction,
          visualMotifRule: chosenNarrative.visual_motif_rule,
        }
      : {
          slug: "default_story",
          name: "Grounded Story Arc",
          shortLabel: "Story Arc",
          promptInstruction:
            "Build a clear narrative arc with real tension, a visual turn, and an unmistakable payoff.",
          visualMotifRule:
            "Carry one consistent brand-color visual motif across all scenes.",
        },
    audioStyle: chosenAudio
      ? {
          slug: chosenAudio.slug,
          name: chosenAudio.name,
          shortLabel: chosenAudio.short_label,
          voiceDirection: chosenAudio.voice_direction,
          foleyDirection: chosenAudio.foley_direction,
          musicDirection: chosenAudio.music_direction,
          pacingRule: chosenAudio.pacing_rule,
        }
      : {
          slug: "default_audio",
          name: "Natural Commercial Audio",
          shortLabel: "Natural Voice",
          voiceDirection: "Natural, crisp, authentic voiceover matching brand tone.",
          foleyDirection: "Grounded real-world tactile foley synced to visuals.",
          musicDirection: "Clean modern background bed sitting smoothly beneath speech.",
          pacingRule: "Finish every spoken line 0.4s before clip end.",
        },
    motionTechniques,
    compiledAt: new Date().toISOString(),
  })
}

export function buildConceptCreativeDirective(
  recipe: AdCreativeRecipe,
  languageLabel: string,
): string {
  const beatsText =
    recipe.playbook.beatArchitecture.length > 0
      ? recipe.playbook.beatArchitecture
          .map(
            (b, i) =>
              `  ${i + 1}. ${b.beat} (role="${b.role}"): ${b.goal} | Visual: ${b.visual_strategy} | Product: ${b.product_timing}`,
          )
          .join("\n")
      : `  ${recipe.playbook.title}: ${recipe.playbook.narrativeSpine}`

  const motionHints = recipe.motionTechniques
    .map(
      (m) =>
        `  - ${m.targetRole} -> "${m.name}" (${m.preferredOmniMode}): ${m.videoPromptSnippet}`,
    )
    .join("\n")

  const isViralSpectacle =
    recipe.playbook.creativeStyle === "viral_spectacle"

  const cameraHeader = isViralSpectacle
    ? "BALANCED VIRAL CAMERA CHOREOGRAPHY (use AT MOST 2 signature TikTok spectacle moves — Opening Peak + Hero Payoff — and keep the connective demo/proof/CTA shots clean and readable so the viewer absorbs the story and product without visual fatigue):"
    : "CAMERA VOCABULARY (draw from these techniques where they fit the beat naturally — never invent an awkward action just to force a move):"

  return [
    "PRIORITY ORDER: 1) Brand brief truth & authentic tone -> 2) Playbook story beats -> 3) Opening hook & narrative engine -> 4) Audio & camera palette.",
    "",
    `PLAYBOOK — ${recipe.playbook.title}:`,
    `- Spine: ${recipe.playbook.narrativeSpine}`,
    "- Story beats (follow this progression; note the branding logo end-card is appended automatically after the final story beat):",
    beatsText,
    `- Pacing & Rhythm: ${recipe.playbook.pacingCurve} ${recipe.playbook.visualRhythmRules}`,
    `- Set Aesthetic: ${recipe.playbook.setDressingRules}`,
    `- Avoid: ${recipe.playbook.antiClicheRules}`,
    "",
    `OPENING HOOK — "${recipe.hook.name}" (preferred mode: ${recipe.hook.preferredOmniMode}):`,
    recipe.hook.promptInstruction,
    "",
    `NARRATIVE ENGINE — "${recipe.narrativeDevice.name}":`,
    `${recipe.narrativeDevice.promptInstruction} Visual motif: ${recipe.narrativeDevice.visualMotifRule}`,
    "",
    `VOICE & FOLEY — "${recipe.audioStyle.name}" (in ${languageLabel}; zero music in individual clips):`,
    `Voice: ${recipe.audioStyle.voiceDirection} Foley: ${recipe.audioStyle.foleyDirection} Pacing: ${recipe.audioStyle.pacingRule}`,
    "",
    cameraHeader,
    motionHints,
  ].join("\n")
}

export function buildDirectorCreativeDirective(
  recipe: AdCreativeRecipe,
  languageLabel: string,
): string {
  const isViralSpectacle =
    recipe.playbook.creativeStyle === "viral_spectacle"

  const motionText = recipe.motionTechniques
    .map(
      (m) =>
        `  - [${m.targetRole.toUpperCase()} | "${m.name}" | ${m.preferredOmniMode}] Camera: ${m.cameraPromptSnippet} | Motion: ${m.videoPromptSnippet}`,
    )
    .join("\n")

  const cameraDirectiveHeader = isViralSpectacle
    ? `BALANCED TIKTOK SPECTACLE & CLARITY CAMERA CHOREOGRAPHY (adapt naturally into ${languageLabel}; execute the 2 assigned spectacle peaks with the 5-point grip contract — Start Framing -> Path -> Subject Lock & Constant Distance -> Speed Curve -> Exact End Frame — and keep the connective proof/demo/CTA shots clean, grounded, and readable for contrast):`
    : `CAMERA & MOTION VOCABULARY (adapt naturally into ${languageLabel}; split static lens/angle into staticFraming and camera trajectory into cameraMovement; scale every move strictly to each shot's durationSec — never force a 6s move into a 3s shot):`

  return [
    `CREATIVE DIRECTION — ${recipe.playbook.title}:`,
    `- Narrative Spine: ${recipe.playbook.narrativeSpine}`,
    `- Visual Motif: ${recipe.narrativeDevice.visualMotifRule}`,
    `- Rhythm: ${recipe.playbook.visualRhythmRules} ${recipe.playbook.pacingCurve}`,
    `- Avoid: ${recipe.playbook.antiClicheRules}`,
    "",
    cameraDirectiveHeader,
    motionText,
    "",
    `AUDIO & VOICEOVER ARCHETYPE — "${recipe.audioStyle.name}":`,
    `- Separate ElevenLabs v4 voiceover tone (apply ONLY to voiceoverText with [audio tags]): ${recipe.audioStyle.voiceDirection} ${recipe.audioStyle.pacingRule}`,
    `- Video clip audio (STRICTLY DIEGETIC FOLEY ONLY — ZERO VOICE, ZERO SPEECH, ZERO MUSIC in videoPrompt & audioDirection): ${recipe.audioStyle.foleyDirection}`,
  ].join("\n")
}
