import { randomUUID } from "node:crypto"
import { z } from "zod"

import {
  AD_CONCEPT_OMNI_MODES,
  AD_END_CARD_DURATION_SEC,
  AD_LANGUAGES,
  AD_OMNI_MAX_REF_IMAGES,
  AD_SCENE_PACINGS,
  AD_SHOT_CONCEPT_MAX_SEC,
  AD_SHOT_MIN_SEC,
  type AdConceptOmniMode,
  type AdScenePacing,
  type AdSceneRole,
} from "@/lib/ads/constants"
import {
  adConceptSchema,
  type AdConcept,
  type AdConceptCharacter,
  type AdConceptDecor,
  type AdCreativeRecipe,
  type AdSettings,
  type BrandBrief,
} from "@/lib/ads/schemas"
import type { AdAssetRow } from "@/lib/ads/types"
import { buildConceptCreativeDirective } from "@/services/ads/creative-compiler"
import { loadAdProductVisionParts } from "@/services/ads/storage"
import { getGeminiApiKey } from "@/services/gemini/apiKey"

const GEMINI_CONCEPT_MODEL = "gemini-3.1-pro-preview"

const STORY_SCENE_ROLES = [
  "hook",
  "problem",
  "benefit",
  "demo",
  "proof",
  "hero",
  "cta",
] as const

const CONCEPT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    creativeAngle: { type: "STRING" },
    fullVoiceover: { type: "STRING" },
    overview: { type: "STRING" },
    closingSlogan: { type: "STRING" },
    closingSpokenLine: { type: "STRING" },
    decors: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          key: { type: "STRING" },
          name: { type: "STRING" },
          description: { type: "STRING" },
        },
        required: ["key", "name", "description"],
      },
    },
    characters: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          key: { type: "STRING" },
          name: { type: "STRING" },
          description: { type: "STRING" },
        },
        required: ["key", "name", "description"],
      },
    },
    scenes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          role: { type: "STRING", enum: [...STORY_SCENE_ROLES] },
          pacing: { type: "STRING", enum: [...AD_SCENE_PACINGS] },
          summary: { type: "STRING" },
          decorKey: { type: "STRING" },
          characterKeys: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          shots: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                beat: { type: "STRING" },
                spokenLine: { type: "STRING" },
                durationSec: { type: "INTEGER" },
                omniMode: { type: "STRING", enum: [...AD_CONCEPT_OMNI_MODES] },
                includeProductPhoto: { type: "BOOLEAN" },
                refAssetIndexes: {
                  type: "ARRAY",
                  items: { type: "INTEGER" },
                },
              },
              required: [
                "beat",
                "spokenLine",
                "durationSec",
                "omniMode",
                "includeProductPhoto",
              ],
            },
          },
        },
        required: ["title", "role", "pacing", "summary", "decorKey", "shots"],
      },
    },
  },
  required: [
    "title",
    "creativeAngle",
    "fullVoiceover",
    "overview",
    "closingSlogan",
    "closingSpokenLine",
    "decors",
    "characters",
    "scenes",
  ],
}

function parseConceptJson(rawText: string): unknown {
  let cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim()
  const first = cleaned.indexOf("{")
  const last = cleaned.lastIndexOf("}")
  if (first !== -1 && last > first) {
    cleaned = cleaned.slice(first, last + 1)
  }
  try {
    return JSON.parse(cleaned)
  } catch {
    return JSON.parse(cleaned.replace(/,\s*([}\]])/g, "$1"))
  }
}

function asText(value: unknown, max: number, fallback = ""): string {
  if (typeof value === "string") return (value.trim() || fallback).slice(0, max)
  if (Array.isArray(value)) {
    return (
      value
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean)
        .join(", ") || fallback
    ).slice(0, max)
  }
  return fallback.slice(0, max)
}

function coerceStoryRole(value: unknown): Exclude<AdSceneRole, "branding"> {
  const raw =
    typeof value === "string"
      ? value.trim().toLowerCase().replace(/[\s-]+/g, "_")
      : ""
  if ((STORY_SCENE_ROLES as readonly string[]).includes(raw)) {
    return raw as Exclude<AdSceneRole, "branding">
  }
  if (/hook|open|intro|attention/.test(raw)) return "hook"
  if (/problem|pain|agitat/.test(raw)) return "problem"
  if (/demo|action|use|bridge/.test(raw)) return "demo"
  if (/proof|result|review/.test(raw)) return "proof"
  if (/hero|product|reveal|desire|after/.test(raw)) return "hero"
  if (/cta|close|offer|end/.test(raw)) return "cta"
  return "benefit"
}

function coercePacing(value: unknown): AdScenePacing {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : ""
  if ((AD_SCENE_PACINGS as readonly string[]).includes(raw)) {
    return raw as AdScenePacing
  }
  if (/slow|calm|cinematic/.test(raw)) return "slow"
  if (/fast|dynamic|energetic|rapid/.test(raw)) return "dynamic"
  return "medium"
}

function coerceConceptMode(value: unknown): AdConceptOmniMode {
  const raw =
    typeof value === "string"
      ? value.trim().toLowerCase().replace(/[\s-]+/g, "_")
      : ""
  if ((AD_CONCEPT_OMNI_MODES as readonly string[]).includes(raw)) {
    return raw as AdConceptOmniMode
  }
  if (/last|interp|start_end|before_after/.test(raw)) return "first_last"
  if (/ref|multi|r2v|angle/.test(raw)) return "reference"
  return "first_frame"
}

const rawConceptOutputSchema = z.object({
  title: z
    .unknown()
    .optional()
    .transform((v) => asText(v, 140, "New Ad")),
  creativeAngle: z
    .unknown()
    .optional()
    .transform((v) => asText(v, 900, "")),
  fullVoiceover: z
    .unknown()
    .optional()
    .transform((v) => asText(v, 1400, "")),
  overview: z
    .unknown()
    .optional()
    .transform((v) => asText(v, 2400, "")),
  closingSlogan: z
    .unknown()
    .optional()
    .transform((v) => asText(v, 140, "")),
  closingSpokenLine: z
    .unknown()
    .optional()
    .transform((v) => asText(v, 240, "")),
  decors: z
    .array(
      z.object({
        key: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 60, "")),
        name: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 120, "Decor")),
        description: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 1200, "")),
      }),
    )
    .optional()
    .default([]),
  characters: z
    .array(
      z.object({
        key: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 60, "")),
        name: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 120, "Character")),
        description: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 1200, "")),
      }),
    )
    .optional()
    .default([]),
  scenes: z
    .array(
      z.object({
        title: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 120, "Scene")),
        role: z.unknown().optional().transform(coerceStoryRole),
        pacing: z.unknown().optional().transform(coercePacing),
        summary: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 600, "")),
        decorKey: z
          .unknown()
          .optional()
          .transform((v) => asText(v, 60, "")),
        characterKeys: z
          .unknown()
          .optional()
          .transform((v) => {
            if (!Array.isArray(v)) return []
            return v
              .map((item) => asText(item, 60, ""))
              .filter(Boolean)
              .slice(0, 4)
          })
          .default([]),
        shots: z
          .array(
            z.object({
              beat: z
                .unknown()
                .optional()
                .transform((v) => asText(v, 900, "")),
              spokenLine: z
                .unknown()
                .optional()
                .transform((v) => asText(v, 400, "")),
              durationSec: z
                .unknown()
                .optional()
                .transform((v) => {
                  const n = Number(v)
                  const rounded = Number.isFinite(n) ? Math.round(n) : 4
                  return Math.min(
                    AD_SHOT_CONCEPT_MAX_SEC,
                    Math.max(AD_SHOT_MIN_SEC, rounded),
                  )
                }),
              omniMode: z.unknown().optional().transform(coerceConceptMode),
              includeProductPhoto: z
                .unknown()
                .optional()
                .transform((v) => (typeof v === "boolean" ? v : false)),
              refAssetIndexes: z
                .unknown()
                .optional()
                .transform((v) => {
                  if (!Array.isArray(v)) return []
                  return v
                    .map((x) => Number(x))
                    .filter((x) => Number.isInteger(x) && x >= 0)
                    .slice(0, AD_OMNI_MAX_REF_IMAGES)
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

function resolveLanguageDisplay(code: string): string {
  const match = AD_LANGUAGES.find((lang) => lang.code === code)
  return match ? `${match.label} (${match.code})` : code
}

const PACKAGING_MENTION_RE =
  /\b(doz[aăe]|sticl[aăe]|cuti[ae]|ambalaj|etichet[aăe]|flacon|borcan|recipient|tub|pachet|can|bottle|box|jar|packaging|label)\b/i

export async function generateAdConcept(input: {
  brandBrief: BrandBrief
  settings: AdSettings
  selectedAssets: AdAssetRow[]
  recipe: AdCreativeRecipe
}): Promise<AdConcept> {
  const apiKey = getGeminiApiKey()
  const endCardSec = input.settings.enableEndCard ? AD_END_CARD_DURATION_SEC : 0
  const approxStorySec = Math.max(
    8,
    input.settings.targetDurationSec - endCardSec,
  )
  const minStorySec = Math.max(8, approxStorySec - 4)
  const maxStorySec = Math.min(31, approxStorySec + 2)

  const referenceAssets = input.selectedAssets.filter(
    (asset) => asset.kind !== "brand_logo" && asset.kind !== "character_sheet",
  )
  const hasProductPhotos = referenceAssets.length > 0

  const assetCatalog = referenceAssets.map((asset, index) => ({
    index,
    kind: asset.kind,
    label: asset.label || asset.kind,
  }))

  const languageLabel = resolveLanguageDisplay(input.settings.language)
  const productVisionParts = hasProductPhotos
    ? await loadAdProductVisionParts(referenceAssets, 2)
    : []

  const creativeDirective = buildConceptCreativeDirective(
    input.recipe,
    languageLabel,
  )

  const prompt = [
    `You are a senior commercial creative director crafting an original, filmable AD CONCEPT in ${languageLabel}.`,
    "",
    creativeDirective,
    "",
    "CRAFT PRINCIPLES (CLEAN, POSITIVE, SPECIFIC):",
    `1. OUTPUT LANGUAGE: Write EVERY text field (title, creativeAngle, fullVoiceover, overview, closingSlogan, closingSpokenLine, decor/character names & descriptions, scene titles/summaries, shot beats & spokenLine) naturally in ${languageLabel}. Invent fresh narrative scene titles in ${languageLabel}.`,
    productVisionParts.length > 0
      ? "2. REAL PRODUCT INSPECTION: Study the attached product photo(s) first. Match the exact physical container (e.g., matte aluminum can with pull-tab vs. glass bottle vs. box), exact colors, real liquid appearance (e.g., clear/pale citrus sparkling water, not dark amber), and opening mechanism across every shot."
      : hasProductPhotos
        ? "2. PRODUCT PRESENCE: Set includeProductPhoto=true only on shots where showing the product advances the story."
        : "2. NO PRODUCT PHOTOS: Set includeProductPhoto=false on every shot and build the story purely through concrete setting, human action, and service outcome without inventing packaging.",
    `3. STORY DURATION & VARIETY: Output ONLY the story scenes (do NOT include a logo/end-card scene in scenes — the system appends the branding end-card automatically from closingSlogan). Size the story shots (each ${AD_SHOT_MIN_SEC}-${AD_SHOT_CONCEPT_MAX_SEC}s) so their total lands between ${minStorySec}s and ${maxStorySec}s. Allow AT MOST ONE poised tabletop product shot in the whole ad; every other shot must stage a distinct physical action (hands gripping cold container, cracking pull-tab with mist burst, pouring over ice, lifting a glass to sip, candid human reaction, macro textures).`,
    "4. ONE CONNECTED COMMERCIAL VOICEOVER: Write fullVoiceover FIRST as 3 to 5 connected, rhythmic, human sentences weaving 1 to 2 specific verified differentiators from brandBrief.keyBenefits seamlessly into natural speech (not disconnected bullet labels). Then slice that exact voiceover cleanly across the shots' spokenLine fields (~2 words/sec; leave spokenLine=\"\" on 1-2 shots where tactile foley carries the moment). Save the brand name sign-off exclusively for closingSpokenLine.",
    "5. DECORS & CHARACTERS: Design 1 to 2 concrete physical decors belonging strictly to this brand's world (specific surfaces, architecture, lighting, 3-5 domain props) and reuse the same decorKey across scenes in that space. " +
      (input.settings.hasPresenter
        ? `Define the presenter (${input.settings.presenterDescription || "relatable adult matching audience"}) in characters and assign their key to the scenes where they appear.`
        : "Define a character in characters only if a recurring visible person strengthens the story; assign them only to scenes where they appear."),
    `6. CLOSING SLOGAN (FOR THE FINAL 4s BRAND END-CARD): Write closingSlogan as ONE crisp, memorable 3-6 word slogan in ${languageLabel} with NO brand name and NO URL. Write closingSpokenLine as "${input.brandBrief.brandName || "Brand"}. [closingSlogan]" (4-8 words; keep brand name untranslated).`,
    "7. STAY FACTUAL: Use only facts from brandBrief and offerText. For first_last shots, keep Start and End on the exact same surface/decor with a smooth physically reachable transition.",
    "",
    "BRAND BRIEF:",
    JSON.stringify(input.brandBrief, null, 2),
    "",
    "SETTINGS:",
    JSON.stringify({
      aspectRatio: input.settings.aspectRatio,
      targetTotalSec: input.settings.targetDurationSec,
      storyTargetSec: approxStorySec,
      language: input.settings.language,
      offerText: input.settings.offerText,
      ctaText: input.settings.ctaText,
      hasPresenter: input.settings.hasPresenter,
      enableEndCard: input.settings.enableEndCard,
      creativeNotes: input.settings.creativeNotes,
      hasProductPhotos,
    }),
    "",
    "AVAILABLE PRODUCT ASSETS:",
    JSON.stringify(assetCatalog),
    "",
    "Return valid JSON ONLY matching the response schema.",
  ].join("\n")

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_CONCEPT_MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [...productVisionParts, { text: prompt }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: CONCEPT_RESPONSE_SCHEMA,
          temperature: 0.75,
          maxOutputTokens: 32768,
        },
      }),
      signal: AbortSignal.timeout(110_000),
    },
  )

  if (!response.ok) {
    const errText = await response.text().catch(() => "")
    throw new Error(
      `Concept generation failed (${response.status}): ${errText.slice(0, 200)}`,
    )
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      finishReason?: string
      content?: { parts?: Array<{ text?: string; thought?: boolean }> }
    }>
  }
  const candidate = data.candidates?.[0]
  const rawText = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("")
    .trim()
  if (!rawText) {
    throw new Error("Gemini returned an empty concept.")
  }
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new Error("Concept output was truncated. Please try regenerating.")
  }

  const parsed = rawConceptOutputSchema.parse(parseConceptJson(rawText))

  const decorKeyToId = new Map<string, string>()
  const decors: AdConceptDecor[] = parsed.decors.map((d, idx) => {
    const id = randomUUID()
    const key = d.key.trim().toLowerCase() || `decor_${idx + 1}`
    decorKeyToId.set(key, id)
    decorKeyToId.set(d.name.trim().toLowerCase(), id)
    return {
      id,
      name: d.name || `Decor ${idx + 1}`,
      description: d.description,
    }
  })

  if (decors.length === 0) {
    decors.push({
      id: randomUUID(),
      name: "Decor principal",
      description: parsed.overview || "Decor principal al reclamei.",
    })
  }

  const characterKeyToId = new Map<string, string>()
  const characters: AdConceptCharacter[] = parsed.characters.map((c, idx) => {
    const id = randomUUID()
    const key = c.key.trim().toLowerCase() || `char_${idx + 1}`
    characterKeyToId.set(key, id)
    characterKeyToId.set(c.name.trim().toLowerCase(), id)
    return {
      id,
      name: c.name || `Personaj ${idx + 1}`,
      description: c.description,
    }
  })

  const defaultPackshotIds = referenceAssets
    .slice(0, Math.min(3, referenceAssets.length))
    .map((a) => a.id)

  const storyScenes: AdConcept["scenes"] = parsed.scenes.map((scene) => {
    const resolvedDecorId =
      decorKeyToId.get(scene.decorKey.trim().toLowerCase()) ??
      decors[0]?.id ??
      null
    const resolvedCharacterIds = Array.from(
      new Set(
        scene.characterKeys
          .map((k) => characterKeyToId.get(k.trim().toLowerCase()))
          .filter((id): id is string => Boolean(id)),
      ),
    ).slice(0, 4)

    return {
      id: randomUUID(),
      title: scene.title,
      role: scene.role,
      pacing: scene.pacing,
      summary: scene.summary,
      decorId: resolvedDecorId,
      characterIds: resolvedCharacterIds,
      shots: scene.shots.map((shot) => {
        // Align includeProductPhoto deterministically when beat explicitly shows the container
        const mentionsContainer = PACKAGING_MENTION_RE.test(shot.beat)
        const includeProductPhoto = hasProductPhotos
          ? shot.includeProductPhoto || mentionsContainer
          : false

        const mappedIds = hasProductPhotos
          ? shot.refAssetIndexes
              .map((idx) => referenceAssets[idx]?.id)
              .filter((id): id is string => Boolean(id))
          : []
        const refAssetIds = !hasProductPhotos
          ? []
          : shot.omniMode === "reference" || includeProductPhoto
            ? mappedIds.length > 0
              ? mappedIds
              : defaultPackshotIds
            : []
        const omniMode: AdConceptOmniMode =
          !hasProductPhotos && shot.omniMode === "reference"
            ? "first_frame"
            : shot.omniMode

        return {
          id: randomUUID(),
          beat: shot.beat,
          spokenLine: shot.spokenLine,
          durationSec: shot.durationSec,
          omniMode,
          includeProductPhoto,
          refAssetIds: Array.from(new Set(refAssetIds)).slice(
            0,
            AD_OMNI_MAX_REF_IMAGES,
          ),
        }
      }),
    }
  })

  // Clean closing slogan stripped of accidental brand-name prefix
  const brandName = input.brandBrief.brandName.trim()
  let cleanSlogan =
    parsed.closingSlogan.trim() ||
    input.settings.ctaText.trim() ||
    "Gustul care rămâne."
  if (
    brandName &&
    cleanSlogan.toLowerCase().startsWith(brandName.toLowerCase())
  ) {
    cleanSlogan = cleanSlogan
      .slice(brandName.length)
      .replace(/^[\s\-–—.:,]+/, "")
      .trim()
    if (!cleanSlogan) cleanSlogan = "Gustul care rămâne."
  }

  const closingSpoken =
    parsed.closingSpokenLine.trim() ||
    (brandName ? `${brandName}. ${cleanSlogan}` : cleanSlogan)

  const finalScenes: AdConcept["scenes"] = [...storyScenes]
  if (input.settings.enableEndCard) {
    finalScenes.push({
      id: randomUUID(),
      title: "Brand End-Card",
      role: "branding",
      pacing: "slow",
      summary: "Scena finală de branding cu logo central și mesaj scurt.",
      decorId: null,
      characterIds: [],
      shots: [
        {
          id: randomUUID(),
          beat: cleanSlogan,
          spokenLine: closingSpoken,
          durationSec: AD_END_CARD_DURATION_SEC,
          omniMode: "first_frame",
          includeProductPhoto: false,
          refAssetIds: [],
        },
      ],
    })
  }

  return adConceptSchema.parse({
    title: parsed.title,
    creativeAngle: parsed.creativeAngle,
    closingSlogan: cleanSlogan,
    overview: parsed.overview,
    structureSummary: "",
    decors,
    characters,
    scenes: finalScenes,
  })
}
