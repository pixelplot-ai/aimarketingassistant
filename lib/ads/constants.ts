export const AD_STUDIO_BUCKET = "ad-studio"

export const AD_MAX_DURATION_SEC = 35
export const AD_MIN_DURATION_SEC = 9
export const AD_SHOT_MIN_SEC = 3
export const AD_SHOT_CONCEPT_MAX_SEC = 6
export const AD_SHOT_MAX_SEC = 15
export const AD_SHOT_FIRST_LAST_MAX_SEC = 10
export const AD_END_CARD_DURATION_SEC = 4

/** 0–100. JSON2Video receives this divided by 100. 32 keeps voice in front. */
export const AD_SOUNDTRACK_VOLUME_PERCENT = 32

export const AD_SOUNDTRACK_STATUSES = [
  "pending",
  "generating",
  "ready",
  "failed",
] as const
export type AdSoundtrackStatus = (typeof AD_SOUNDTRACK_STATUSES)[number]

export const AD_OMNI_MAX_REF_IMAGES = 6
export const AD_NANO_BANANA_MAX_PRODUCT_REFS = 10
export const AD_NANO_BANANA_MAX_CHAR_REFS = 4

export const AD_ASPECT_RATIOS = ["9:16", "16:9"] as const
export type AdAspectRatio = (typeof AD_ASPECT_RATIOS)[number]

export const AD_RESOLUTIONS = ["720p", "1080p"] as const
export type AdResolution = (typeof AD_RESOLUTIONS)[number]

export const AD_PROJECT_STATUSES = [
  "draft",
  "extracted",
  "scripting",
  "scripted",
  "storyboarding",
  "animating",
  "rendering",
  "completed",
  "failed",
] as const
export type AdProjectStatus = (typeof AD_PROJECT_STATUSES)[number]

export const AD_ASSET_KINDS = [
  "product_packshot",
  "product_angle",
  "product_lifestyle",
  "brand_logo",
  "character_sheet",
  "other",
] as const
export type AdAssetKind = (typeof AD_ASSET_KINDS)[number]

export const AD_ASSET_KIND_LABELS: Record<AdAssetKind, string> = {
  product_packshot: "Product Packshot",
  product_angle: "Product Angle / Detail",
  product_lifestyle: "Product in Use / Lifestyle",
  brand_logo: "Brand Logo",
  character_sheet: "Presenter Reference",
  other: "Other Reference",
}

export const AD_SCENE_ROLES = [
  "hook",
  "problem",
  "benefit",
  "demo",
  "proof",
  "hero",
  "cta",
  "branding",
] as const
export type AdSceneRole = (typeof AD_SCENE_ROLES)[number]

export const AD_SCENE_PACINGS = ["slow", "medium", "dynamic"] as const
export type AdScenePacing = (typeof AD_SCENE_PACINGS)[number]

export const AD_CONCEPT_OMNI_MODES = ["first_frame", "reference"] as const
export type AdConceptOmniMode = (typeof AD_CONCEPT_OMNI_MODES)[number]

export const AD_CONCEPT_OMNI_MODE_LABELS: Record<AdConceptOmniMode, string> = {
  first_frame: "First Frame",
  reference: "Reference Images",
}

export const AD_OMNI_MODES = ["first_frame", "reference"] as const
export type AdOmniMode = (typeof AD_OMNI_MODES)[number]

export const AD_OMNI_MODE_LABELS: Record<AdOmniMode, string> = {
  first_frame: "First Frame (locked start)",
  reference: "Multi-Reference Action",
}

export const AD_CREATIVE_STYLES = [
  "cinematic_sensory",
  "lifestyle_demo",
  "energetic_performance",
  "transformation_service",
  "viral_spectacle",
] as const
export type AdCreativeStyle = (typeof AD_CREATIVE_STYLES)[number]

export const AD_CREATIVE_APPROACHES = [
  "aida",
  "pas",
  "bab",
  "fab",
  "hook_proof_cta",
] as const
export type AdCreativeApproach = (typeof AD_CREATIVE_APPROACHES)[number]

export const AD_CREATIVE_APPROACH_META: Record<
  AdCreativeApproach,
  {
    label: string
    description: string
    beats: string
    styles: readonly AdCreativeStyle[]
  }
> = {
  aida: {
    label: "AIDA",
    description:
      "Attention, Interest, Desire, Action. The spot moves from a stop-scroll hook to one reason to care, then to wanting the product, then to the ask.",
    beats: "Attention, interest, desire, action.",
    styles: [
      "cinematic_sensory",
      "lifestyle_demo",
      "energetic_performance",
      "viral_spectacle",
    ],
  },
  pas: {
    label: "PAS",
    description:
      "Problem, Agitate, Solve. Open on the pain, make its cost felt, then let the product resolve it.",
    beats: "Problem, agitation, solution.",
    styles: [
      "energetic_performance",
      "transformation_service",
      "lifestyle_demo",
      "viral_spectacle",
    ],
  },
  bab: {
    label: "BAB",
    description:
      "Before, After, Bridge. Show the old state, the outcome, and the product as the path between them.",
    beats: "Before, after, bridge.",
    styles: ["transformation_service", "cinematic_sensory", "viral_spectacle"],
  },
  fab: {
    label: "FAB",
    description:
      "Feature, Advantage, Benefit. Show one concrete feature, why it is better, and what the viewer gains.",
    beats: "Feature, advantage, benefit.",
    styles: ["lifestyle_demo", "cinematic_sensory"],
  },
  hook_proof_cta: {
    label: "Hook, Proof, CTA",
    description:
      "Direct response. One claim immediately, one proof, then the offer. No slow build.",
    beats: "Hook, proof, call to action.",
    styles: ["energetic_performance", "lifestyle_demo", "viral_spectacle"],
  },
}

export function approachesForStyle(
  style: AdCreativeStyle,
): AdCreativeApproach[] {
  return AD_CREATIVE_APPROACHES.filter((approach) =>
    AD_CREATIVE_APPROACH_META[approach].styles.includes(style),
  )
}

export function stylesForApproach(
  approach: AdCreativeApproach,
): readonly AdCreativeStyle[] {
  return AD_CREATIVE_APPROACH_META[approach].styles
}

export function suggestCreativePair(brief: {
  offeringType?: string
  category?: string
  brandTone?: string
  summary?: string
  productName?: string
}): {
  creativeStyle: AdCreativeStyle
  creativeApproach: AdCreativeApproach
  reason: string
} {
  const text = [
    brief.offeringType,
    brief.category,
    brief.brandTone,
    brief.summary,
    brief.productName,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()

  if (
    brief.offeringType === "service" ||
    /service|clinic|agency|consult|saas|software|abonament/.test(text)
  ) {
    return {
      creativeStyle: "transformation_service",
      creativeApproach: "bab",
      reason:
        "A service sells a change of state, so a before-and-after story fits better than a product beauty shot.",
    }
  }
  if (/luxury|premium|perfume|beauty|sensory|wine|jewel/.test(text)) {
    return {
      creativeStyle: "cinematic_sensory",
      creativeApproach: "aida",
      reason:
        "A sensory brand needs a slower desire arc: attention, interest, desire, then the ask.",
    }
  }
  if (/sale|discount|offer|shop|store|ecommerce|gadget|deal/.test(text)) {
    return {
      creativeStyle: "energetic_performance",
      creativeApproach: "hook_proof_cta",
      reason:
        "A direct offer works better as one claim, one proof, and a clear action.",
    }
  }
  return {
    creativeStyle: "lifestyle_demo",
    creativeApproach: "fab",
    reason:
      "Showing one feature, why it matters, and the benefit keeps the product recognizable.",
  }
}

export const AD_CREATIVE_STYLE_META: Record<
  AdCreativeStyle,
  { label: string; description: string }
> = {
  cinematic_sensory: {
    label: "Cinematic / Sensory",
    description:
      "Fluid pacing, rich textures, light sweeps, physics (mist, liquid, reflections), and dramatic reveals.",
  },
  lifestyle_demo: {
    label: "Lifestyle / Hands-On Demo",
    description:
      "Natural rhythm, real-world context, authentic camera movement, and clear product handling.",
  },
  energetic_performance: {
    label: "Energetic / Performance",
    description:
      "Punchy hook with internal Omni timecode beats, bold visual contrasts, and direct benefit proof.",
  },
  transformation_service: {
    label: "Transformation / Service",
    description:
      "Story-driven before-to-after contrast, visual metaphors, and clean service demonstration.",
  },
  viral_spectacle: {
    label: "Viral Spectacle / High-Concept",
    description:
      "Non-obvious visual premises, scale & physics twists, 360° orbits, FPV dives, and top-down TikTok shots engineered to stop the scroll and convert.",
  },
}

export const AD_LANGUAGES = [
  { code: "ro", label: "Română" },
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "it", label: "Italiano" },
] as const

export const AD_LOGO_POSITIONS = [
  "top-right",
  "top-left",
  "bottom-right",
  "none",
] as const
export type AdLogoPosition = (typeof AD_LOGO_POSITIONS)[number]

export const AD_SHOT_IMAGE_STATUSES = [
  "pending",
  "generating",
  "ready",
  "failed",
] as const
export type AdShotImageStatus = (typeof AD_SHOT_IMAGE_STATUSES)[number]

export const AD_SHOT_VOICEOVER_STATUSES = [
  "pending",
  "generating",
  "ready",
  "failed",
] as const
export type AdShotVoiceoverStatus = (typeof AD_SHOT_VOICEOVER_STATUSES)[number]

export const AD_SHOT_VIDEO_STATUSES = [
  "pending",
  "queued",
  "processing",
  "succeeded",
  "failed",
] as const
export type AdShotVideoStatus = (typeof AD_SHOT_VIDEO_STATUSES)[number]

export const AD_RENDER_STATUSES = [
  "queued",
  "processing",
  "succeeded",
  "failed",
] as const
export type AdRenderStatus = (typeof AD_RENDER_STATUSES)[number]

/**
 * Curated commercial-grade JSON2Video v2 xfade transition styles (+ "cut" = omit transition).
 * Every value except "cut" is an exact supported JSON2Video v2 scene transition style.
 */
export const AD_JSON2VIDEO_TRANSITION_STYLES = [
  "cut",
  "fade",
  "dissolve",
  "hblur",
  "smoothleft",
  "smoothright",
  "smoothup",
  "smoothdown",
  "fadeblack",
  "fadewhite",
  "wipeleft",
  "wiperight",
  "slideleft",
  "slideright",
] as const
export type AdTransitionStyle = (typeof AD_JSON2VIDEO_TRANSITION_STYLES)[number]

export const AD_JSON2VIDEO_TRANSITION_LABELS: Record<AdTransitionStyle, string> = {
  cut: "Hard Cut (none)",
  fade: "Crossfade (fade)",
  dissolve: "Dissolve",
  hblur: "Motion Blur (hblur)",
  smoothleft: "Smooth Left",
  smoothright: "Smooth Right",
  smoothup: "Smooth Up",
  smoothdown: "Smooth Down",
  fadeblack: "Dip to Black (fadeblack)",
  fadewhite: "Light Flash (fadewhite)",
  wipeleft: "Wipe Left",
  wiperight: "Wipe Right",
  slideleft: "Slide Left",
  slideright: "Slide Right",
}
