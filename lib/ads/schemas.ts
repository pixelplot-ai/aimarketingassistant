import { z } from "zod"

import {
  AD_ASPECT_RATIOS,
  AD_ASSET_KINDS,
  AD_CONCEPT_OMNI_MODES,
  AD_CREATIVE_APPROACHES,
  AD_CREATIVE_STYLES,
  AD_JSON2VIDEO_TRANSITION_STYLES,
  AD_LOGO_POSITIONS,
  AD_MAX_DURATION_SEC,
  AD_MIN_DURATION_SEC,
  AD_OMNI_MODES,
  AD_RESOLUTIONS,
  AD_SCENE_PACINGS,
  AD_SCENE_ROLES,
  AD_SHOT_CONCEPT_MAX_SEC,
  AD_SHOT_MAX_SEC,
  AD_SHOT_MIN_SEC,
} from "@/lib/ads/constants"

export const brandBriefSchema = z.object({
  brandName: z.string().trim().max(120).default(""),
  productName: z.string().trim().max(160).default(""),
  offeringType: z.enum(["product", "service"]).default("product"),
  category: z.string().trim().max(120).default(""),
  summary: z.string().trim().max(1000).default(""),
  keyBenefits: z.array(z.string().trim().min(1).max(200)).max(6).default([]),
  priceText: z.string().trim().max(80).default(""),
  targetAudience: z.string().trim().max(300).default(""),
  brandTone: z.string().trim().max(200).default(""),
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .catch("#111827")
    .default("#111827"),
  accentColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .catch("#f59e0b")
    .default("#f59e0b"),
  websiteDisplay: z.string().trim().max(160).default(""),
})

export type BrandBrief = z.infer<typeof brandBriefSchema>

export const adSettingsSchema = z.object({
  aspectRatio: z.enum(AD_ASPECT_RATIOS).default("9:16"),
  targetDurationSec: z
    .number()
    .int()
    .min(AD_MIN_DURATION_SEC)
    .max(AD_MAX_DURATION_SEC)
    .default(20),
  language: z.string().trim().min(2).max(16).default("ro"),
  creativeStyle: z.enum(AD_CREATIVE_STYLES).default("cinematic_sensory"),
  creativeApproach: z.enum(AD_CREATIVE_APPROACHES).default("aida"),
  recommendation: z
    .object({
      creativeStyle: z.enum(AD_CREATIVE_STYLES),
      creativeApproach: z.enum(AD_CREATIVE_APPROACHES),
      reason: z.string().trim().max(320).default(""),
    })
    .nullable()
    .default(null),
  resolution: z.enum(AD_RESOLUTIONS).default("1080p"),
  offerText: z.string().trim().max(160).default(""),
  ctaText: z.string().trim().max(80).default(""),
  hasPresenter: z.boolean().default(false),
  presenterDescription: z.string().trim().max(400).default(""),
  enableSubtitles: z.boolean().default(true),
  enableEndCard: z.boolean().default(true),
  logoPosition: z.enum(AD_LOGO_POSITIONS).default("top-right"),
  creativeNotes: z.string().trim().max(800).default(""),
  voiceId: z.string().trim().max(120).default(""),
  voiceName: z.string().trim().max(160).default(""),
  voiceVolume: z.number().min(0).max(100).default(100),
})

export type AdSettings = z.infer<typeof adSettingsSchema>

function asPlainText(value: unknown): string {
  if (typeof value === "string") return value.trim()
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (Array.isArray(value)) {
    return value.map(asPlainText).filter(Boolean).join(", ")
  }
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>)
      .map(asPlainText)
      .filter(Boolean)
      .join(", ")
  }
  return ""
}

function looseText(fallback = "") {
  return z
    .preprocess((value) => asPlainText(value) || fallback, z.string())
    .default(fallback)
}

export const visualBibleSchema = z.object({
  worldDescription: looseText(),
  lightingStyle: looseText(),
  colorPalette: looseText(),
  cameraLensStyle: looseText(),
  wardrobeAndProps: looseText(),
  productFidelityRules: looseText(),
})

export type VisualBible = z.infer<typeof visualBibleSchema>

export const soundBibleSchema = z.object({
  voiceProfile: looseText(),
  spokenLanguage: looseText("ro"),
  musicBedStyle: looseText(),
  ambientSfxStyle: looseText(),
  pacingGuidance: looseText(),
})

export type SoundBible = z.infer<typeof soundBibleSchema>

export const adConceptDecorSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().max(120).default("Decor"),
  description: z.string().trim().max(1200).default(""),
})

export type AdConceptDecor = z.infer<typeof adConceptDecorSchema>

export const adConceptCharacterSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().max(120).default("Character"),
  description: z.string().trim().max(1200).default(""),
})

export type AdConceptCharacter = z.infer<typeof adConceptCharacterSchema>

export const adPlateImageStatusSchema = z
  .enum(["pending", "generating", "ready", "failed"])
  .default("pending")

export const adDecorPlateSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().max(120).default("Decor"),
  description: z.string().trim().max(1200).default(""),
  imagePrompt: z.string().trim().max(3000).default(""),
  imagePath: z.string().trim().max(600).nullable().default(null),
  imageStatus: adPlateImageStatusSchema,
  imageError: z.string().trim().max(1000).nullable().default(null),
})

export type AdDecorPlate = z.infer<typeof adDecorPlateSchema>

export const adCharacterPlateSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().max(120).default("Character"),
  description: z.string().trim().max(1200).default(""),
  imagePrompt: z.string().trim().max(3000).default(""),
  imagePath: z.string().trim().max(600).nullable().default(null),
  imageStatus: adPlateImageStatusSchema,
  imageSource: z.enum(["generated", "upload"]).default("generated"),
  imageError: z.string().trim().max(1000).nullable().default(null),
})

export type AdCharacterPlate = z.infer<typeof adCharacterPlateSchema>

export const adCreativeBeatSpecSchema = z.object({
  beat: z.string().trim().max(80),
  role: z.string().trim().max(40),
  goal: z.string().trim().max(400),
  visual_strategy: z.string().trim().max(600),
  product_timing: z.string().trim().max(400),
})

export const adCreativeRecipeSchema = z.object({
  playbook: z.object({
    creativeStyle: z.enum(AD_CREATIVE_STYLES),
    creativeApproach: z.enum(AD_CREATIVE_APPROACHES),
    title: z.string().trim().max(160),
    narrativeSpine: z.string().trim().max(600),
    beatArchitecture: z.array(adCreativeBeatSpecSchema).default([]),
    setDressingRules: z.string().trim().max(1000),
    pacingCurve: z.string().trim().max(500),
    visualRhythmRules: z.string().trim().max(600),
    antiClicheRules: z.string().trim().max(600),
  }),
  hook: z.object({
    slug: z.string().trim().max(80),
    name: z.string().trim().max(140),
    shortLabel: z.string().trim().max(60),
    promptInstruction: z.string().trim().max(1000),
    preferredOmniMode: z.enum(AD_CONCEPT_OMNI_MODES).default("first_frame"),
  }),
  narrativeDevice: z.object({
    slug: z.string().trim().max(80),
    name: z.string().trim().max(140),
    shortLabel: z.string().trim().max(60),
    promptInstruction: z.string().trim().max(1000),
    visualMotifRule: z.string().trim().max(600),
  }),
  audioStyle: z.object({
    slug: z.string().trim().max(80),
    name: z.string().trim().max(140),
    shortLabel: z.string().trim().max(60),
    voiceDirection: z.string().trim().max(600),
    foleyDirection: z.string().trim().max(600),
    musicDirection: z.string().trim().max(600),
    pacingRule: z.string().trim().max(500),
  }),
  motionTechniques: z
    .array(
      z.object({
        slug: z.string().trim().max(80),
        name: z.string().trim().max(140),
        targetRole: z.string().trim().max(40),
        preferredOmniMode: z.enum(AD_CONCEPT_OMNI_MODES).default("first_frame"),
        cameraPromptSnippet: z.string().trim().max(600),
        videoPromptSnippet: z.string().trim().max(600),
      }),
    )
    .default([]),
  compiledAt: z.string().trim().max(64).default(""),
})

export type AdCreativeRecipe = z.infer<typeof adCreativeRecipeSchema>

export const adConceptShotSchema = z.object({
  id: z.string().trim().min(1).max(80),
  beat: z.string().trim().max(900).default(""),
  spokenLine: z.string().trim().max(400).default(""),
  durationSec: z
    .number()
    .int()
    .min(AD_SHOT_MIN_SEC)
    .max(AD_SHOT_CONCEPT_MAX_SEC)
    .default(4),
  omniMode: z.enum(AD_CONCEPT_OMNI_MODES).default("first_frame"),
  includeProductPhoto: z.boolean().default(true),
  refAssetIds: z.array(z.string().uuid()).max(6).default([]),
})

export type AdConceptShot = z.infer<typeof adConceptShotSchema>

export const adConceptSceneSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().max(120).default("Scene"),
  role: z.enum(AD_SCENE_ROLES).default("benefit"),
  pacing: z.enum(AD_SCENE_PACINGS).default("medium"),
  summary: z.string().trim().max(600).default(""),
  decorId: z.string().trim().max(80).nullable().default(null),
  characterIds: z.array(z.string().trim().min(1).max(80)).max(4).default([]),
  shots: z.array(adConceptShotSchema).min(0).max(8).default([]),
})

export type AdConceptScene = z.infer<typeof adConceptSceneSchema>

export const adConceptSchema = z.object({
  title: z.string().trim().max(140).default(""),
  creativeAngle: z.string().trim().max(900).default(""),
  fullVoiceover: z.string().trim().max(2400).default(""),
  closingSlogan: z.string().trim().max(140).default(""),
  overview: z.string().trim().max(2400).default(""),
  structureSummary: z.string().trim().max(800).default(""),
  decors: z.array(adConceptDecorSchema).max(12).default([]),
  characters: z.array(adConceptCharacterSchema).max(8).default([]),
  scenes: z.array(adConceptSceneSchema).min(1).max(12),
})

export type AdConcept = z.infer<typeof adConceptSchema>

export const createAdProjectSchema = z.object({
  sourceUrl: z
    .string()
    .trim()
    .url("Enter a valid URL starting with http:// or https://")
    .optional()
    .or(z.literal("")),
  title: z.string().trim().max(140).optional(),
})

export const patchAdProjectSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  sourceUrl: z.string().trim().max(500).nullable().optional(),
  brandBrief: brandBriefSchema.partial().optional(),
  settings: adSettingsSchema.partial().optional(),
  visualBible: visualBibleSchema.partial().optional(),
  soundBible: soundBibleSchema.partial().optional(),
  soundtrackDurationSec: z.number().finite().min(1).max(180).optional(),
  soundtrackStartSec: z.number().finite().min(0).max(600).optional(),
  soundtrackVolume: z.number().finite().min(0).max(100).optional(),
  concept: adConceptSchema.nullable().optional(),
  sceneDecors: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(80),
        name: z.string().trim().max(120).optional(),
        description: z.string().trim().max(1200).optional(),
        imagePrompt: z.string().trim().max(3000).optional(),
      }),
    )
    .optional(),
  sceneCharacters: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(80),
        name: z.string().trim().max(120).optional(),
        description: z.string().trim().max(1200).optional(),
        imagePrompt: z.string().trim().max(3000).optional(),
      }),
    )
    .optional(),
  assetUpdates: z
    .array(
      z.object({
        id: z.string().uuid(),
        kind: z.enum(AD_ASSET_KINDS).optional(),
        label: z.string().trim().max(160).optional(),
        isSelected: z.boolean().optional(),
      }),
    )
    .optional(),
})

export const patchAdShotSchema = z
  .object({
    durationSec: z
      .number()
      .int()
      .min(AD_SHOT_MIN_SEC)
      .max(AD_SHOT_MAX_SEC)
      .optional(),
    omniMode: z.enum(AD_OMNI_MODES).optional(),
    includeProductPhoto: z.boolean().optional(),
    cameraMovement: z.string().trim().max(400).optional(),
    imagePrompt: z.string().trim().max(3000).optional(),
    endImagePrompt: z.string().trim().max(3000).nullable().optional(),
    imagePrompts: z.array(z.string().trim().max(3000)).max(4).optional(),
    videoPrompt: z.string().trim().max(4000).optional(),
    audioDirection: z.string().trim().max(1500).optional(),
    voiceoverText: z.string().trim().max(800).optional(),
    overlayText: z.string().trim().max(140).optional(),
    audioVolume: z.number().min(0).max(10).optional(),
    transitionStyle: z.enum(AD_JSON2VIDEO_TRANSITION_STYLES).optional(),
    transitionDurationSec: z.number().min(0.15).max(1.0).optional(),
    refAssetIds: z.array(z.string().uuid()).max(10).optional(),
    seed: z.number().int().min(0).max(2147483647).nullable().optional(),
  })

export const generateFramesRequestSchema = z.object({
  shotId: z.string().uuid().optional(),
  decorId: z.string().trim().min(1).max(80).optional(),
  characterId: z.string().trim().min(1).max(80).optional(),
  regenerateDecors: z.boolean().optional(),
  regenerateCharacters: z.boolean().optional(),
  regenerateCharacterSheet: z.boolean().optional(),
})

export const generateVideosRequestSchema = z.object({
  shotId: z.string().uuid().optional(),
  resolution: z.enum(AD_RESOLUTIONS).optional(),
})

function clipText(value: unknown, max: number, fallback = ""): string {
  const text = asPlainText(value)
  return (text || fallback).slice(0, max)
}

function coerceSceneRole(value: unknown): (typeof AD_SCENE_ROLES)[number] {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : ""
  const normalized = raw.replace(/[\s-]+/g, "_")
  if ((AD_SCENE_ROLES as readonly string[]).includes(normalized)) {
    return normalized as (typeof AD_SCENE_ROLES)[number]
  }
  if (/hook|open|intro|attention|pattern/.test(normalized)) return "hook"
  if (/problem|pain|friction|obstacle/.test(normalized)) return "problem"
  if (/demo|use|usage|how|action|lifestyle/.test(normalized)) return "demo"
  if (/proof|testimonial|review|result|social/.test(normalized)) return "proof"
  if (/hero|product|pack|reveal|beauty/.test(normalized)) return "hero"
  if (/brand|outro|end.?card|closer|logo/.test(normalized)) return "branding"
  if (/cta|close|end|offer|call/.test(normalized)) return "cta"
  return "benefit"
}

function coercePacing(value: unknown): (typeof AD_SCENE_PACINGS)[number] {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : ""
  if ((AD_SCENE_PACINGS as readonly string[]).includes(raw)) {
    return raw as (typeof AD_SCENE_PACINGS)[number]
  }
  if (/slow|calm|gentle|cinematic|luxury|soft/.test(raw)) return "slow"
  if (/fast|dynamic|energetic|rapid|punch|kinetic/.test(raw)) return "dynamic"
  return "medium"
}

function coerceOmniMode(value: unknown): (typeof AD_OMNI_MODES)[number] {
  const raw =
    typeof value === "string"
      ? value.trim().toLowerCase().replace(/[\s-]+/g, "_")
      : ""
  if ((AD_OMNI_MODES as readonly string[]).includes(raw)) {
    return raw as (typeof AD_OMNI_MODES)[number]
  }
  if (/first_last|last_frame|interpolation|start_end|with_ref|extra_ref/.test(raw)) {
    return "first_frame"
  }
  if (/reference|multi|lifestyle|r2v/.test(raw)) return "reference"
  return "first_frame"
}

export const directorPlanOutputSchema = z.object({
  title: z.unknown().transform((value) => clipText(value, 140, "New Ad")),
  visualBible: visualBibleSchema,
  soundBible: soundBibleSchema,
  decorPrompts: z
    .unknown()
    .optional()
    .transform((value) => {
      if (!Array.isArray(value)) return []
      return value
        .map((item) => {
          const obj = (item && typeof item === "object"
            ? item
            : {}) as Record<string, unknown>
          return {
            decorId: clipText(obj.decorId, 80),
            name: clipText(obj.name, 120, "Decor"),
            imagePrompt: clipText(obj.imagePrompt, 3000),
          }
        })
        .filter((item) => item.decorId || item.imagePrompt)
    })
    .default([]),
  characterPrompts: z
    .unknown()
    .optional()
    .transform((value) => {
      if (!Array.isArray(value)) return []
      return value
        .map((item) => {
          const obj = (item && typeof item === "object"
            ? item
            : {}) as Record<string, unknown>
          return {
            characterId: clipText(obj.characterId, 80),
            name: clipText(obj.name, 120, "Character"),
            imagePrompt: clipText(obj.imagePrompt, 3000),
          }
        })
        .filter((item) => item.characterId || item.imagePrompt)
    })
    .default([]),
  scenes: z
    .array(
      z.object({
        title: z.unknown().transform((value) => clipText(value, 120, "Scene")),
        role: z.unknown().transform(coerceSceneRole),
        pacing: z.unknown().transform(coercePacing),
        narrationGoal: z
          .unknown()
          .transform((value) => clipText(value, 400))
          .default(""),
        decorId: z
          .unknown()
          .optional()
          .transform((value) => {
            const text = clipText(value, 80)
            return text || null
          })
          .default(null),
        characterIds: z
          .unknown()
          .optional()
          .transform((value) => {
            if (!Array.isArray(value)) return []
            return value
              .map((item) => clipText(item, 80))
              .filter(Boolean)
              .slice(0, 4)
          })
          .default([]),
        shots: z
          .array(
            z.object({
              durationSec: z.unknown().transform((value) => {
                const numeric = Number(value)
                return Number.isFinite(numeric) ? Math.round(numeric) : 5
              }),
              omniMode: z.unknown().transform(coerceOmniMode),
              cameraMovement: z
                .unknown()
                .transform((value) =>
                  clipText(value, 400, "A purposeful camera move through the scene"),
                ),
              imagePrompt: z
                .unknown()
                .optional()
                .transform((value) =>
                  clipText(value, 2500, "Photorealistic commercial keyframe of the product"),
                ),
              endImagePrompt: z
                .unknown()
                .optional()
                .transform((value) => {
                  const text = clipText(value, 2500)
                  return text || null
                })
                .nullable()
                .optional(),
              imagePrompts: z
                .unknown()
                .optional()
                .transform((value) => {
                  if (!Array.isArray(value)) return []
                  return value
                    .map((item) => clipText(item, 2500))
                    .filter(Boolean)
                    .slice(0, 4)
                })
                .default([]),
              videoPrompt: z
                .unknown()
                .transform((value) =>
                  clipText(value, 3500, "Animate the opening frame with a continuous camera move"),
                ),
              audioDirection: z
                .unknown()
                .transform((value) => clipText(value, 1200))
                .default(""),
              voiceoverText: z
                .unknown()
                .optional()
                .transform((value) => clipText(value, 800))
                .default(""),
              overlayText: z
                .unknown()
                .transform((value) => clipText(value, 100))
                .default(""),
              transitionStyle: z
                .unknown()
                .optional()
                .transform((value) => {
                  const raw =
                    typeof value === "string"
                      ? value.trim().toLowerCase()
                      : "fade"
                  return (
                    AD_JSON2VIDEO_TRANSITION_STYLES as readonly string[]
                  ).includes(raw)
                    ? (raw as (typeof AD_JSON2VIDEO_TRANSITION_STYLES)[number])
                    : "fade"
                })
                .default("fade"),
              transitionDurationSec: z
                .unknown()
                .optional()
                .transform((value) => {
                  const n = Number(value)
                  if (!Number.isFinite(n)) return 0.35
                  return Math.round(Math.min(0.8, Math.max(0.2, n)) * 100) / 100
                })
                .default(0.35),
              refAssetIndexes: z
                .unknown()
                .transform((value) => {
                  if (!Array.isArray(value)) return []
                  return value
                    .map((item) => Number(item))
                    .filter((item) => Number.isInteger(item) && item >= 0)
                    .slice(0, 6)
                })
                .default([]),
            }),
          )
          .min(1)
          .max(4),
      }),
    )
    .min(1)
    .max(8),
})

export type DirectorPlanOutput = z.infer<typeof directorPlanOutputSchema>
