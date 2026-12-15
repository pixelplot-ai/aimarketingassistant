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
  weight: number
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

function pickWeighted<T extends { slug: string; weight?: number }>(
  items: T[],
  avoidStrict: Set<string>,
  avoidSoft: Set<string>,
): T | null {
  if (items.length === 0) return null
  const withoutStrict = items.filter((item) => !avoidStrict.has(item.slug))
  const pool = withoutStrict.length > 0 ? withoutStrict : items
  const withoutSoft = pool.filter((item) => !avoidSoft.has(item.slug))
  const preferred = withoutSoft.length > 0 ? withoutSoft : pool

  const totalWeight = preferred.reduce(
    (sum, item) => sum + Math.max(1, Number(item.weight ?? 10)),
    0,
  )
  let roll = Math.random() * totalWeight
  for (const item of preferred) {
    roll -= Math.max(1, Number(item.weight ?? 10))
    if (roll <= 0) return item
  }
  return preferred[preferred.length - 1] ?? null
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

  // 2. Hook selection (strictly filtered by style, approach, offering, product availability)
  const eligibleHooks = hooks.filter(
    (h) =>
      includesOrEmpty(h.compatible_styles, style) &&
      includesOrEmpty(h.compatible_approaches, approach) &&
      includesOrEmpty(h.offering_types, offering) &&
      (!h.requires_product_photo || input.hasProductPhotos),
  )
  const fallbackHooks = hooks.filter(
    (h) =>
      includesOrEmpty(h.compatible_styles, style) &&
      (!h.requires_product_photo || input.hasProductPhotos),
  )
  const chosenHook = pickWeighted(
    eligibleHooks.length > 0 ? eligibleHooks : fallbackHooks.length > 0 ? fallbackHooks : hooks,
    strictHookAvoid,
    recentHookSlugs,
  )

  // 3. Narrative Device selection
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
  const chosenNarrative = pickWeighted(
    eligibleNarratives.length > 0
      ? eligibleNarratives
      : fallbackNarratives.length > 0
        ? fallbackNarratives
        : narratives,
    strictNarrativeAvoid,
    recentNarrativeSlugs,
  )

  // 4. Audio Archetype selection
  const eligibleAudio = audioStyles.filter(
    (a) =>
      includesOrEmpty(a.compatible_styles, style) &&
      includesOrEmpty(a.compatible_approaches, approach),
  )
  const fallbackAudio = audioStyles.filter((a) =>
    includesOrEmpty(a.compatible_styles, style),
  )
  const chosenAudio = pickWeighted(
    eligibleAudio.length > 0
      ? eligibleAudio
      : fallbackAudio.length > 0
        ? fallbackAudio
        : audioStyles,
    strictAudioAvoid,
    recentAudioSlugs,
  )

  // 5. Select 3-4 distinct Omni Motion Techniques mapped across story roles
  const eligibleMotions = motions.filter(
    (m) =>
      includesOrEmpty(m.compatible_styles, style) &&
      (!m.requires_product_photo || input.hasProductPhotos),
  )
  const motionPool = eligibleMotions.length > 0 ? eligibleMotions : motions

  const roleSlots: Array<{ label: string; roles: string[] }> = [
    { label: "hook", roles: ["hook", "problem"] },
    { label: "demo", roles: ["demo", "problem", "proof"] },
    { label: "benefit", roles: ["benefit", "proof", "demo"] },
    { label: "hero", roles: ["hero", "cta"] },
  ]

  const pickedMotionSlugs = new Set<string>()
  const motionTechniques: AdCreativeRecipe["motionTechniques"] = []

  for (const slot of roleSlots) {
    const slotCandidates = motionPool.filter(
      (m) =>
        !pickedMotionSlugs.has(m.slug) &&
        (m.scene_roles ?? []).some((r) => slot.roles.includes(r)),
    )
    const fallbackCandidates = motionPool.filter(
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

  return [
    `PLAYBOOK — ${recipe.playbook.title}:`,
    `- Spine: ${recipe.playbook.narrativeSpine}`,
    "- Story beats:",
    beatsText,
    `- Pacing & Rhythm: ${recipe.playbook.pacingCurve} ${recipe.playbook.visualRhythmRules}`,
    `- Set Aesthetic: ${recipe.playbook.setDressingRules}`,
    `- Avoid: ${recipe.playbook.antiClicheRules}`,
    "",
    `HOOK — "${recipe.hook.name}" (preferred mode: ${recipe.hook.preferredOmniMode}):`,
    recipe.hook.promptInstruction,
    "",
    `NARRATIVE ENGINE — "${recipe.narrativeDevice.name}":`,
    `${recipe.narrativeDevice.promptInstruction} Visual motif: ${recipe.narrativeDevice.visualMotifRule}`,
    "",
    `AUDIO ARCHETYPE — "${recipe.audioStyle.name}" (in ${languageLabel}):`,
    `Voice: ${recipe.audioStyle.voiceDirection} Foley: ${recipe.audioStyle.foleyDirection} Pacing: ${recipe.audioStyle.pacingRule}`,
    "",
    "MOTION CUES (assign across story shots):",
    motionHints,
  ].join("\n")
}

export function buildDirectorCreativeDirective(
  recipe: AdCreativeRecipe,
  languageLabel: string,
): string {
  const motionText = recipe.motionTechniques
    .map(
      (m) =>
        `  - [${m.targetRole.toUpperCase()} | "${m.name}" | ${m.preferredOmniMode}] Camera: ${m.cameraPromptSnippet} | Motion: ${m.videoPromptSnippet}`,
    )
    .join("\n")

  return [
    `CREATIVE DIRECTION — ${recipe.playbook.title}:`,
    `- Narrative Spine: ${recipe.playbook.narrativeSpine}`,
    `- Visual Motif: ${recipe.narrativeDevice.visualMotifRule}`,
    `- Rhythm: ${recipe.playbook.visualRhythmRules} ${recipe.playbook.pacingCurve}`,
    `- Avoid: ${recipe.playbook.antiClicheRules}`,
    "",
    `SELECTED OMNI 1.2 MOTION TECHNIQUES (adapt naturally into ${languageLabel}):`,
    motionText,
    "",
    `AUDIO ARCHETYPE — "${recipe.audioStyle.name}" (STRICTLY VOICE + DIEGETIC FOLEY ONLY, ZERO MUSIC IN CLIPS):`,
    `- Voice: ${recipe.audioStyle.voiceDirection}`,
    `- Diegetic action foley: ${recipe.audioStyle.foleyDirection}`,
    `- NO background music / soundtrack / piano / cello / synth / beat inside individual clips (only physical action sounds + voice so the final mix has clean continuity).`,
    `- Spoken timing: ${recipe.audioStyle.pacingRule}`,
  ].join("\n")
}
