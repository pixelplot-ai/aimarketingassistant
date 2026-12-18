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
  getElevenLabsAudioTagLaw,
  normalizeEnergeticVoiceoverText,
} from "@/lib/ads/elevenlabs"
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
import {
  loadAdAvatarVisionParts,
  loadAdProductVisionParts,
} from "@/services/ads/storage"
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
    overview: {
      type: "STRING",
      description:
        "Chronological start-to-finish narrative walkthrough of the actual filmable action across locations, beats, and ending — no abstract marketing summary.",
    },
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
  if (/last|interp|start_end|before_after/.test(raw)) return "first_frame"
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
          .max(8),
      }),
    )
    .min(1)
    .max(10),
})

function resolveLanguageDisplay(code: string): string {
  const match = AD_LANGUAGES.find((lang) => lang.code === code)
  return match ? `${match.label} (${match.code})` : code
}

const FALLBACK_COPY_BY_LANG: Record<
  string,
  { slogan: string; endCardSummary: string; mainDecor: string; decorDesc: string }
> = {
  ro: {
    slogan: "Calitate care se vede.",
    endCardSummary: "Scena finală de branding cu logo central și mesaj scurt.",
    mainDecor: "Decor principal",
    decorDesc: "Decor principal al reclamei.",
  },
  en: {
    slogan: "Built to perform.",
    endCardSummary: "Final branding end-card with centered logo and short message.",
    mainDecor: "Main Set",
    decorDesc: "Primary physical setting of the commercial.",
  },
  es: {
    slogan: "Resultados que se notan.",
    endCardSummary: "Escena final de marca con logotipo central y mensaje breve.",
    mainDecor: "Escenario principal",
    decorDesc: "Escenario principal del anuncio.",
  },
  fr: {
    slogan: "L'efficacité qui se voit.",
    endCardSummary: "Plan final de marque avec logo centré et message court.",
    mainDecor: "Décor principal",
    decorDesc: "Décor principal du spot.",
  },
  de: {
    slogan: "Qualität, die überzeugt.",
    endCardSummary: "Abschließende Marken-Endcard mit zentriertem Logo und kurzem Slogan.",
    mainDecor: "Hauptschauplatz",
    decorDesc: "Hauptschauplatz des Werbespots.",
  },
  it: {
    slogan: "Qualità che si vede.",
    endCardSummary: "Scena finale di branding con logo centrale e messaggio breve.",
    mainDecor: "Ambientazione principale",
    decorDesc: "Ambientazione principale dello spot.",
  },
}

function getFallbackCopy(langCode: string) {
  return FALLBACK_COPY_BY_LANG[langCode.toLowerCase()] ?? FALLBACK_COPY_BY_LANG.en
}

const PACKAGING_MENTION_RE =
  /\b(doz[aăe]|sticl[aăe]|cuti[ae]|ambalaj|etichet[aăe]|flacon|borcan|recipient|tub|pachet|sac(?:ul|i)?|pung[aă]|can|bottle|box|jar|pouch|bag|packaging|label)\b/i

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
  const avatarAssets = input.selectedAssets.filter(
    (asset) => asset.kind === "character_sheet",
  )
  const [productVisionParts, avatarVisionParts] = await Promise.all([
    hasProductPhotos
      ? loadAdProductVisionParts(referenceAssets, 2)
      : Promise.resolve([]),
    avatarAssets.length > 0
      ? loadAdAvatarVisionParts(avatarAssets, 2)
      : Promise.resolve([]),
  ])

  const fallbackCopy = getFallbackCopy(input.settings.language)
  const isSingleRoomNarrative =
    input.recipe.narrativeDevice.slug === "same_room_polarity"
  const isViralSpectacle = input.settings.creativeStyle === "viral_spectacle"

  const creativeDirective = buildConceptCreativeDirective(
    input.recipe,
    languageLabel,
  )

  const viralSpectacleProtocol = isViralSpectacle
    ? [
        "",
        "HIGH-CONCEPT VIRAL SPECTACLE & CONVERSION PROTOCOL (THE 1-1-2 RULE — COHESIVE STORY, ZERO OVERLOAD):",
        "- ANTI-OBVIOUS GATE (1 CLEVER TWIST, NOT 5 GIMMICKS): Silently reject the first two predictable literal ad plots (e.g. ordinary person annoyed at desk -> uses product -> smiles). Invent EXACTLY ONE unexpected, filmable, high-concept premise (e.g. ONE monumental FOOH scale contrast, ONE concrete physical metaphor that visibly resolves, ONE optical twist-and-reveal, or ONE bullet-time frozen split-second) and carry ONLY that premise cleanly from start to finish. NEVER pile multiple unrelated VFX stunts into the same ad.",
        "- ONE COHESIVE WORLD + CONTINUITY BATON (REAL STORY, NOT DISCONNECTED CLIPS): Anchor the entire ad in ONE single grounded real-world architectural/public/interior space (or at most 2 physically adjacent zones of the exact same building/street with matching light — NEVER teleport from an outdoor concrete maze to an indoor neon sci-fi showroom). Every shot N+1 MUST visibly continue from Shot N in a cause-and-effect chain (same space/lighting, same subject or prop baton, clear progression: Setup/Twist -> Cause & Product Proof -> Payoff/CTA). Never ask a shot to magically morph one room into a completely different world mid-clip.",
        "- ZERO AI SCI-FI SLOP (STRICT): NEVER invent glowing floating holographic UI/text in mid-air (creates unreadable garbled symbols), unexplained neon laser beams, energy portals, or static levitating humans with dangling feet. Keep every visible person physically grounded with real weight on the floor (walking, standing, interacting naturally) — if breaking gravity, suspend ONLY physical objects, droplets, or props.",
        "- MAX 2 SPECTACLE CAMERA PEAKS FOR CONTRAST: Reserve dramatic TikTok camera moves (90° God's-Eye top-down, FPV dive/fly-through, 180°/360° orbit, bullet-time freeze, Vertigo dolly zoom, or speed-ramp) for AT MOST 2 peak moments (Opening Hook + Hero Payoff). Keep the middle demo/proof and final CTA shots clean, purposeful, and easy to read so the viewer breathes, follows the story, and remembers the product. Use 5-6s for orbits/FPV/bullet-time; 3-4s for snappy hooks/CTA. Prefer omniMode='reference' for 360° multi-angle product orbits and omniMode='first_frame' for 180° arcs, top-down descents, dolly zooms, and bullet-time freezes.",
        "- CONVERSION-FIRST BRIDGE (<3s) & CONCRETE FACT LOCK: Surprise earns the thumb-stop, but 1:1 product proof earns the purchase. Bridge the visual twist directly to a real verified benefit from brandBrief.keyBenefits by Scene 2, and show the visible OUTCOME (not just abstract superhero posing). If brandBrief.priceText or settings.offerText is present, weave that exact concrete price/offer naturally into fullVoiceover — ban vague hype clichés ('puterea absolută', 'eroul propriului...', 'descoperă magia').",
      ].join("\n")
    : ""

  const prompt = [
    `You are a senior commercial creative director crafting an original, filmable AD CONCEPT in ${languageLabel}.`,
    avatarVisionParts.length > 0
      ? `AVATAR LOCK: The first ${avatarVisionParts.length} attached image(s) are the real person who must appear on screen. Describe that exact face, age, hair, and clothing. Do not invent a different person. Any later attached images are the real product.`
      : "",
    "",
    creativeDirective,
    viralSpectacleProtocol,
    "",
    "CRAFT PRINCIPLES (CLEAN, POSITIVE, SPECIFIC):",
    `1. OUTPUT LANGUAGE & BRAND TONE: Write EVERY text field (including title, creativeAngle, overview, fullVoiceover, scenes, and shots) naturally in ${languageLabel}. Strictly match brandBrief.brandTone and targetAudience — ` +
      (isViralSpectacle
        ? "keep the photography hyper-real and commercially premium (zero cheesy cartoon jokes or forced slang), even when staging bold scale twists, physics-defying visuals, or surreal metaphors."
        : "if the brand is technical, professional, B2B, medical, or luxury, keep the voiceover and situations credible and grounded (zero forced jokes or awkward slang)."),
    productVisionParts.length > 0
      ? "2. REAL PRODUCT INSPECTION: Study the attached product photo(s) first. Match the exact physical packaging/format, materials, colors, contents, and opening or application mechanism across every shot where the product appears. Set includeProductPhoto=true ONLY on shots where the physical product itself is visible in frame; set includeProductPhoto=false and refAssetIndexes=[] on pure environment, texture, result, or reaction shots."
      : hasProductPhotos
        ? "2. PRODUCT PRESENCE: Set includeProductPhoto=true only on shots where showing the physical product advances the story; set refAssetIndexes=[] when includeProductPhoto=false."
        : "2. NO PRODUCT PHOTOS: Set includeProductPhoto=false and refAssetIndexes=[] on every shot and build the story purely through concrete setting, human action, and outcome without inventing packaging.",
    `3. NARRATIVE-DRIVEN STRUCTURE, DURATION & MODE: Let the creative story and message decide how many scenes and shots are needed (fewer longer shots for calm/sustained stories, more shorter shots when multiple spaces or dynamic beats serve the message) — do NOT force a fixed shot count. Output ONLY story scenes (the 4s branding end-card is appended automatically from closingSlogan; the final story scene lands the payoff/CTA cleanly before it). Only keep two hard bounds: each shot is ${AD_SHOT_MIN_SEC}-${AD_SHOT_CONCEPT_MAX_SEC}s and total story duration lands between ${minStorySec}s and ${maxStorySec}s. Pick each shot's durationSec from the real physical time its action needs: 3s = ONE crisp micro-action; 4s = ONE complete action with clear landing; 5-6s = AT MOST TWO linked beats (action -> reaction/result, never 3 beats in 6s) or ONE wider camera travel. Choose omniMode purposefully: "first_frame" for precise gestures, product/object reveals, macros, or smooth glides from one clear opening frame; "reference" for full-body walking/turning, complex person+product motion, or multi-beat sequences. Allow AT MOST ONE static tabletop product shot.`,
    `4. ONE CONNECTED COMMERCIAL VOICEOVER (ELEVENLABS v4 + AUDIO TAGS): Write fullVoiceover FIRST as 3 to 5 connected, rhythmic, human sentences weaving 1 to 2 specific verified differentiators from brandBrief.keyBenefits` +
      (input.brandBrief.priceText || input.settings.offerText
        ? ` plus the exact verified price/offer (${[input.brandBrief.priceText, input.settings.offerText].filter(Boolean).join(" / ")})`
        : "") +
      ` seamlessly into natural speech (not disconnected bullet labels and zero generic empty hype). Then slice that exact voiceover cleanly across the shots' spokenLine fields (~2 spoken words/sec; leave spokenLine="" on 1-2 shots where tactile foley carries the moment). Save the brand name sign-off exclusively for closingSpokenLine. ${getElevenLabsAudioTagLaw(input.settings.creativeStyle)}`,
    (isSingleRoomNarrative
      ? "5. DECORS & CHARACTERS: Keep the entire ad in ONE single concrete physical decor belonging strictly to this brand's real world (specific surfaces, architecture, lighting, 3-5 domain props) and reuse its decorKey in every scene. "
      : isViralSpectacle
        ? "5. DECORS & CHARACTERS: Prefer ONE cohesive, photorealistic, camera-friendly real-world decor (urban plaza, sunlit architectural loft, real street, sculptural minimalist hall) with strong vertical height and clean 360-degree sightlines — reuse that exact decorKey across the story so every cut feels like ONE continuous commercial film rather than unrelated worlds (use a 2nd decor ONLY if it is a physically adjacent zone of the exact same place with matching lighting). "
        : "5. DECORS & CHARACTERS: Define as many concrete physical decors as the story genuinely needs (specific surfaces, architecture, lighting, 3-5 domain props belonging to this brand's real world), reusing the same decorKey whenever consecutive beats share the same space. ") +
      (avatarVisionParts.length > 0
        ? "The uploaded avatar is the only on-screen person. Define that exact person in characters and assign their key to every scene where a person is visible."
        : input.settings.hasPresenter
          ? `Define the presenter (${input.settings.presenterDescription || "relatable adult matching audience"}) in characters and assign their key to the scenes where they appear.`
          : "Define a character in characters ONLY if a recurring visible person genuinely strengthens this story (prefer hands-only or product/environment storytelling when no actor is needed); assign them only to scenes where they visibly appear."),
    `6. CLOSING SLOGAN (FOR THE FINAL 4s BRAND END-CARD): Write closingSlogan as ONE crisp, memorable 3-6 word slogan in ${languageLabel} with NO brand name, NO URL, and NO audio tags. Write closingSpokenLine with 1 fitting English ElevenLabs audio tag at the start, e.g. "[warmly] ${input.brandBrief.brandName || "Brand"}. [closingSlogan]" (4-8 spoken words; keep brand name untranslated).`,
    "7. AD STORY (overview) & FACTUAL ALIGNMENT: Write overview as a clear, chronological start-to-finish walkthrough of the actual visual action (4 to 6 natural sentences in " +
      `${languageLabel}): state where the ad opens (exact location/decor) and what visibly happens first, how the action progresses step by step through each location/scene and how the product enters, and how it closes into the final payoff and brand sign-off. Never write abstract pitch blurbs like 'A dynamic spot about...' — narrate the concrete sequence matching your exact decors, characters, and scenes. Use only facts from brandBrief and offerText, ensure creativeAngle matches what visibly happens, and use only first_frame or reference modes.`,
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
            parts: [
              ...avatarVisionParts,
              ...productVisionParts,
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: CONCEPT_RESPONSE_SCHEMA,
          temperature: isViralSpectacle ? 0.82 : 0.75,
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
      name: fallbackCopy.mainDecor,
      description: parsed.overview || fallbackCopy.decorDesc,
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

        const mappedIds =
          hasProductPhotos && includeProductPhoto
            ? shot.refAssetIndexes
                .map((idx) => referenceAssets[idx]?.id)
                .filter((id): id is string => Boolean(id))
            : []
        const refAssetIds =
          !hasProductPhotos || !includeProductPhoto
            ? []
            : mappedIds.length > 0
              ? mappedIds
              : defaultPackshotIds
        const omniMode: AdConceptOmniMode =
          !hasProductPhotos && shot.omniMode === "reference"
            ? "first_frame"
            : shot.omniMode

        return {
          id: randomUUID(),
          beat: shot.beat,
          spokenLine: normalizeEnergeticVoiceoverText(
            shot.spokenLine,
            input.settings.creativeStyle,
          ),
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
    fallbackCopy.slogan
  if (
    brandName &&
    cleanSlogan.toLowerCase().startsWith(brandName.toLowerCase())
  ) {
    cleanSlogan = cleanSlogan
      .slice(brandName.length)
      .replace(/^[\s\-–—.:,]+/, "")
      .trim()
    if (!cleanSlogan) cleanSlogan = fallbackCopy.slogan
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
      summary: fallbackCopy.endCardSummary,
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
    fullVoiceover: parsed.fullVoiceover,
    closingSlogan: cleanSlogan,
    overview: parsed.overview,
    structureSummary: "",
    decors,
    characters,
    scenes: finalScenes,
  })
}
