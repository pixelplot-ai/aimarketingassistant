import { randomUUID } from "node:crypto"
import { z } from "zod"

import {
  AD_CREATIVE_APPROACH_META,
  AD_CREATIVE_STYLE_META,
  AD_JSON2VIDEO_TRANSITION_STYLES,
  AD_LANGUAGES,
  AD_OMNI_MAX_REF_IMAGES,
  AD_SHOT_CONCEPT_MAX_SEC,
  AD_SHOT_MIN_SEC,
  type AdOmniMode,
  type AdTransitionStyle,
} from "@/lib/ads/constants"
import {
  getElevenLabsAudioTagLaw,
  hasElevenLabsAudioTag,
  normalizeEnergeticVoiceoverText,
} from "@/lib/ads/elevenlabs"
import {
  adCharacterPlateSchema,
  adDecorPlateSchema,
  soundBibleSchema,
  visualBibleSchema,
  type AdCharacterPlate,
  type AdConcept,
  type AdCreativeRecipe,
  type AdDecorPlate,
  type AdSettings,
  type BrandBrief,
  type DirectorPlanOutput,
  type SoundBible,
  type VisualBible,
} from "@/lib/ads/schemas"
import type { AdAssetRow } from "@/lib/ads/types"
import { buildDirectorCreativeDirective } from "@/services/ads/creative-compiler"
import { brandLogoInk } from "@/services/ads/logo-reference"
import {
  downloadAdFileBytes,
  loadAdProductVisionParts,
} from "@/services/ads/storage"
import { getGeminiApiKey } from "@/services/gemini/apiKey"
import {
  fallbackMusicBrief,
  musicBedIsPlaceholder,
} from "@/services/ads/soundtrack"

const GEMINI_PLATES_MODEL = "gemini-3.8-flash"
const GEMINI_STORY_SHOTS_MODEL = "gemini-3.1-pro-preview"
const GEMINI_BRANDING_MODEL = "gemini-3.8-flash"

type VisionPart = { inlineData: { mimeType: string; data: string } }

function stripHexCodes(text: string): string {
  return text
    .replace(/\s*\(\s*#[0-9a-fA-F]{3,8}\s*\)/g, "")
    .replace(/\s+#[0-9a-fA-F]{3,8}\b/g, "")
    .replace(/#[0-9a-fA-F]{3,8}\b/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

function parseGeminiJson(rawText: string): unknown {
  let cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim()

  const firstBrace = cleaned.indexOf("{")
  const lastBrace = cleaned.lastIndexOf("}")
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1)
  }

  try {
    return JSON.parse(cleaned)
  } catch {
    return JSON.parse(cleaned.replace(/,\s*([}\]])/g, "$1"))
  }
}

async function callGeminiStructured(input: {
  model: string
  prompt: string
  responseSchema: Record<string, unknown>
  visionParts?: VisionPart[]
  temperature?: number
  maxOutputTokens?: number
  timeoutMs?: number
  thinkingLevel?: "low" | "medium" | "high"
}): Promise<unknown> {
  const apiKey = getGeminiApiKey()
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${input.model}:generateContent`,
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
            parts: [...(input.visionParts ?? []), { text: input.prompt }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: input.responseSchema,
          temperature: input.temperature ?? 0.65,
          maxOutputTokens: input.maxOutputTokens ?? 12288,
          ...(input.thinkingLevel
            ? { thinkingConfig: { thinkingLevel: input.thinkingLevel } }
            : {}),
        },
      }),
      signal: AbortSignal.timeout(input.timeoutMs ?? 80_000),
    },
  )

  if (!response.ok) {
    const errText = await response.text().catch(() => "")
    throw new Error(
      `Gemini ${input.model} failed (${response.status}): ${errText.slice(0, 220)}`,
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
    throw new Error(`Gemini ${input.model} returned an empty response.`)
  }
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new Error(
      "Script output was truncated. Try reducing the number of shots or regenerating.",
    )
  }

  return parseGeminiJson(rawText)
}

function clampShotSec(seconds: number): number {
  const rounded = Math.round(seconds)
  if (!Number.isFinite(rounded)) return 4
  return Math.min(AD_SHOT_CONCEPT_MAX_SEC, Math.max(AD_SHOT_MIN_SEC, rounded))
}

function resolveLanguageDisplay(code: string): string {
  const match = AD_LANGUAGES.find((lang) => lang.code === code)
  return match ? `${match.label} (${match.code})` : code
}

// =========================================================================
// CALL 1: PRODUCTION PLATES (Decors + Characters + Visual/Sound Bibles)
// Focused ~450-word prompt — ZERO Omni shot rules, ZERO branding rules.
// =========================================================================
const PLATES_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    visualBible: {
      type: "OBJECT",
      properties: {
        worldDescription: { type: "STRING" },
        lightingStyle: { type: "STRING" },
        colorPalette: { type: "STRING" },
        cameraLensStyle: { type: "STRING" },
        wardrobeAndProps: { type: "STRING" },
        productFidelityRules: { type: "STRING" },
      },
      required: [
        "worldDescription",
        "lightingStyle",
        "colorPalette",
        "cameraLensStyle",
        "wardrobeAndProps",
        "productFidelityRules",
      ],
    },
    soundBible: {
      type: "OBJECT",
      properties: {
        voiceProfile: { type: "STRING" },
        spokenLanguage: { type: "STRING" },
        musicBedStyle: { type: "STRING" },
        ambientSfxStyle: { type: "STRING" },
        pacingGuidance: { type: "STRING" },
      },
      required: [
        "voiceProfile",
        "spokenLanguage",
        "musicBedStyle",
        "ambientSfxStyle",
        "pacingGuidance",
      ],
    },
    decorPrompts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          decorId: { type: "STRING" },
          name: { type: "STRING" },
          imagePrompt: { type: "STRING" },
        },
        required: ["decorId", "name", "imagePrompt"],
      },
    },
    characterPrompts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          characterId: { type: "STRING" },
          name: { type: "STRING" },
          imagePrompt: { type: "STRING" },
        },
        required: ["characterId", "name", "imagePrompt"],
      },
    },
  },
  required: ["visualBible", "soundBible", "decorPrompts", "characterPrompts"],
}

const platesOutputSchema = z.object({
  visualBible: visualBibleSchema,
  soundBible: soundBibleSchema,
  decorPrompts: z
    .array(
      z.object({
        decorId: z.string().default(""),
        name: z.string().default("Decor"),
        imagePrompt: z.string().default(""),
      }),
    )
    .default([]),
  characterPrompts: z
    .array(
      z.object({
        characterId: z.string().default(""),
        name: z.string().default("Character"),
        imagePrompt: z.string().default(""),
      }),
    )
    .default([]),
})

async function generateProductionPlates(input: {
  brandBrief: BrandBrief
  settings: AdSettings
  languageLabel: string
  decors: Array<{ id: string; name: string; description: string }>
  characters: Array<{ id: string; name: string; description: string }>
  recipe: AdCreativeRecipe | null
  visionParts: VisionPart[]
  storySpine: string
  hasUploadedAvatar: boolean
}): Promise<{
  visualBible: VisualBible
  soundBible: SoundBible
  decorPrompts: Map<string, string>
  characterPrompts: Map<string, string>
}> {
  const isViralSpectacle = input.settings.creativeStyle === "viral_spectacle"
  const setRules =
    input.recipe?.playbook.setDressingRules ||
    (isViralSpectacle
      ? "High-impact photorealistic architectural spaces with dramatic vertical scale, clean 360-degree sightlines around the central stage, bold sculptural geometry, real directional light, and strategic 60-30-10 brand color accents."
      : "Grounded real-world architecture with domain-authentic props, tactile surfaces, real directional light, and 60-30-10 color balance.")

  const musicSeed =
    input.recipe?.audioStyle.musicDirection ||
    "Warm sparse instrumental underscore that stays under the voice."
  const audioRules = input.recipe
    ? `Voice (in ${input.languageLabel}): ${input.recipe.audioStyle.voiceDirection} | Diegetic foley (in ${input.languageLabel}): ${input.recipe.audioStyle.foleyDirection} | Pacing: ${input.recipe.audioStyle.pacingRule} | Soundtrack seed, rewrite in English as musicBedStyle: ${musicSeed}`
    : `Natural commercial voice and realistic diegetic action foley, written in ${input.languageLabel}. Soundtrack seed, rewrite in English as musicBedStyle: ${musicSeed}`

  const prompt = [
    `You are a senior commercial Production Designer and Casting Director writing Nano Banana 3 master reference prompts in ${input.languageLabel}.`,
    "",
    `STRICT LANGUAGE: Write EVERY output field entirely in ${input.languageLabel}, EXCEPT soundBible.musicBedStyle, which MUST be English. That field is sent to a music model, not to the video clips.`,
    "",
    "DECOR PLATE LAW (110 to 150 words per decorPrompt — empty location only, NO people, NO action, NO logos, NO text, NO product):",
    `- Style set-dressing aesthetic: ${setRules}`,
    `- Expand each decor into 5 concrete physical layers: (1) architecture & 3-plane spatial depth (foreground/midground/background), (2) 4 to 6 authentic physical props belonging strictly to THIS brand's category (${input.brandBrief.category || input.brandBrief.productName}), (3) tactile materials and lived-in imperfections (zero CGI sheen), (4) exact primary light source, angle, shadows, and color temperature, and (5) 60-30-10 color balance translating the brand primary (${input.brandBrief.primaryColor}) and accent (${input.brandBrief.accentColor}) into natural color words ONLY — NEVER write #HEX codes inside any imagePrompt.`,
    "",
    "CHARACTER PORTRAIT LAW (90 to 130 words per characterPrompt — only for listed characters):",
    input.hasUploadedAvatar
      ? "- The user uploaded a real avatar photo. That photo is the locked face. Describe the person already defined in the concept and do not invent a different face, age, or hairstyle. The uploaded file is used as the portrait; this prompt only keeps wardrobe and lighting consistent."
      : `- One original non-celebrity adult: approximate age, facial structure, natural skin texture, hairstyle, calm natural expression, and full wardrobe (garments, cut, fabric weave, natural color words harmonized with primary ${input.brandBrief.primaryColor} / accent ${input.brandBrief.accentColor} — NEVER write #HEX codes inside imagePrompt) in clean front three-quarter studio portrait lighting. No logos, no text, no split borders.`,
    "",
    `SOUND BIBLE DIRECTION: ${audioRules}`,
    "soundBible.musicBedStyle is the brief for ONE instrumental MP3 mixed under the finished ad. Write 2 to 4 English sentences: instruments, tempo feel, and how energy moves from the opening to the final brand card. Instrumental only. No vocals, no lyrics, no sung brand name. Use purely benign musical terminology — NEVER include brand names, artist names, or harsh/violent jargon like \"stabs\", \"hits\", \"drone\", \"fractures\", \"crash\", \"punch\", \"attack\", or \"explosive\" (prefer \"chords\", \"accents\", \"sustained pad\", \"shifts\", \"swells\", \"crisp\"). It must sit under spoken voice and tactile foley. Do not write \"no music\". voiceProfile, ambientSfxStyle, and pacingGuidance stay in the selected language and describe voice plus physical action sounds only — no instruments in those fields.",
    "",
    input.storySpine
      ? `AD STORY THE MUSIC MUST FOLLOW:\n${input.storySpine}`
      : "",
    "",
    "BRAND BRIEF:",
    JSON.stringify({
      brandName: input.brandBrief.brandName,
      productName: input.brandBrief.productName,
      category: input.brandBrief.category,
      brandTone: input.brandBrief.brandTone,
      primaryColor: input.brandBrief.primaryColor,
      accentColor: input.brandBrief.accentColor,
    }),
    "",
    "DECORS TO EXPAND (preserve exact decorId):",
    JSON.stringify(input.decors, null, 2),
    "",
    "CHARACTERS TO EXPAND (preserve exact characterId):",
    JSON.stringify(input.characters, null, 2),
    "",
    "Return valid JSON ONLY.",
  ].join("\n")

  const raw = await callGeminiStructured({
    model: GEMINI_PLATES_MODEL,
    prompt,
    responseSchema: PLATES_RESPONSE_SCHEMA,
    visionParts: input.visionParts,
    temperature: 0.65,
    maxOutputTokens: 16384,
    timeoutMs: 60_000,
    thinkingLevel: "low",
  })

  const parsed = platesOutputSchema.parse(raw)
  if (musicBedIsPlaceholder(parsed.soundBible.musicBedStyle)) {
    parsed.soundBible.musicBedStyle = fallbackMusicBrief({
      musicDirection: musicSeed,
      brandName: input.brandBrief.brandName,
      productName: input.brandBrief.productName,
      brandTone: input.brandBrief.brandTone,
    })
  }
  const decorMap = new Map<string, string>()
  for (const dp of parsed.decorPrompts) {
    const cleanPrompt = stripHexCodes(dp.imagePrompt)
    if (dp.decorId) decorMap.set(dp.decorId, cleanPrompt)
    if (dp.name) decorMap.set(dp.name.trim().toLowerCase(), cleanPrompt)
  }
  const charMap = new Map<string, string>()
  for (const cp of parsed.characterPrompts) {
    const cleanPrompt = stripHexCodes(cp.imagePrompt)
    if (cp.characterId) charMap.set(cp.characterId, cleanPrompt)
    if (cp.name) charMap.set(cp.name.trim().toLowerCase(), cleanPrompt)
  }

  return {
    visualBible: parsed.visualBible,
    soundBible: parsed.soundBible,
    decorPrompts: decorMap,
    characterPrompts: charMap,
  }
}

// =========================================================================
// CALL 2: STORY SHOTS (Cinematographer + Omni Motion — gemini-2.5-pro)
// Receives ALREADY-EXPANDED decors & characters. ZERO branding rules!
// =========================================================================
const STORY_SHOTS_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    scenes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          sceneIndex: { type: "INTEGER" },
          shots: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                staticFraming: { type: "STRING" },
                startState: { type: "STRING" },
                cameraMovement: { type: "STRING" },
                imagePrompts: {
                  type: "ARRAY",
                  items: { type: "STRING" },
                },
                videoPrompt: { type: "STRING" },
                audioDirection: { type: "STRING" },
                voiceoverText: { type: "STRING" },
                overlayText: { type: "STRING" },
                transitionStyle: {
                  type: "STRING",
                  enum: [...AD_JSON2VIDEO_TRANSITION_STYLES],
                },
                transitionDurationSec: { type: "NUMBER" },
              },
              required: [
                "staticFraming",
                "startState",
                "cameraMovement",
                "imagePrompts",
                "videoPrompt",
                "audioDirection",
                "voiceoverText",
                "transitionStyle",
                "transitionDurationSec",
              ],
            },
          },
        },
        required: ["sceneIndex", "shots"],
      },
    },
  },
  required: ["scenes"],
}

const storyShotsOutputSchema = z.object({
  scenes: z.array(
    z.object({
      sceneIndex: z.number().int().default(0),
      shots: z.array(
        z.object({
          staticFraming: z.string().default(""),
          startState: z.string().default(""),
          cameraMovement: z.string().default(""),
          imagePrompts: z.array(z.string()).default([]),
          videoPrompt: z.string().default(""),
          audioDirection: z.string().default(""),
          voiceoverText: z.string().default(""),
          overlayText: z.string().optional().default(""),
          transitionStyle: z.string().optional().default("fade"),
          transitionDurationSec: z.number().optional().default(0.35),
        }),
      ),
    }),
  ),
})

function buildActiveModeGuide(
  modesInUse: Set<AdOmniMode>,
  languageLabel: string,
): string {
  const parts: string[] = []
  if (modesInUse.has("first_frame")) {
    parts.push(
      '- omniMode="first_frame": Output EXACTLY 1 imagePrompt (80-120 words) capturing ONLY t=0.0s (staticFraming + startState): sharp, zero motion blur, BEFORE the main action finishes, with physical space in frame for the upcoming movement. Do NOT put camera motion verbs or #HEX codes in imagePrompt. videoPrompt starts seamlessly from that exact Frame 0 and animates forward to completion.',
    )
  }
  if (modesInUse.has("reference")) {
    parts.push(
      `- omniMode="reference": The video model ALREADY receives the scene's Master Decor Plate, Character Portrait(s), and Real Product Photo(s) (if includeProductPhoto=true). Output imagePrompts=[] when those plates already cover the shot; output EXACTLY 1 static detail/prop plate prompt ONLY if the shot relies on a distinct key prop or detail not visible in the empty decor or upper-body portrait (e.g. specific gloves, boots, close-up tool/leaf — never 2-3 action stills, never #HEX codes). videoPrompt stages the full shot from t=0s to t=Xs in ${languageLabel} referring naturally to setting, person, and product (never "Picture 1").`,
    )
  }
  return parts.join("\n")
}

async function generateStoryShotPrompts(input: {
  brandBrief: BrandBrief
  settings: AdSettings
  languageLabel: string
  storyScenes: AdConcept["scenes"]
  decors: AdDecorPlate[]
  characters: AdCharacterPlate[]
  soundBible: SoundBible
  recipe: AdCreativeRecipe | null
  visionParts: VisionPart[]
  hasProductPhotos: boolean
  creativeAngle: string
  overview: string
  fullVoiceover: string
}) {
  const decorById = new Map(input.decors.map((d) => [d.id, d]))
  const charById = new Map(input.characters.map((c) => [c.id, c]))

  const modesInUse = new Set<AdOmniMode>()
  for (const scene of input.storyScenes) {
    for (const shot of scene.shots) {
      modesInUse.add(shot.omniMode)
    }
  }

  const isViralSpectacle = input.settings.creativeStyle === "viral_spectacle"
  const compiledDirective = input.recipe
    ? buildDirectorCreativeDirective(input.recipe, input.languageLabel)
    : `Style: ${AD_CREATIVE_STYLE_META[input.settings.creativeStyle].label} | Approach: ${AD_CREATIVE_APPROACH_META[input.settings.creativeApproach].label}`

  const scenesPayload = input.storyScenes.map((scene, sIdx) => {
    const decor = scene.decorId ? decorById.get(scene.decorId) : null
    const chars = scene.characterIds
      .map((cid) => charById.get(cid))
      .filter((c): c is AdCharacterPlate => Boolean(c))

    return {
      sceneIndex: sIdx,
      title: scene.title,
      role: scene.role,
      pacing: scene.pacing,
      summary: scene.summary,
      decorAnchor: decor
        ? { name: decor.name, expandedMasterPrompt: decor.imagePrompt }
        : null,
      characterAnchors: chars.map((c) => ({
        name: c.name,
        expandedPortraitPrompt: c.imagePrompt,
      })),
      shots: scene.shots.map((shot, shIdx) => ({
        shotIndex: shIdx,
        durationSec: clampShotSec(shot.durationSec),
        omniMode: shot.omniMode,
        includeProductPhoto: input.hasProductPhotos
          ? shot.includeProductPhoto
          : false,
        beat: shot.beat,
        spokenLine: shot.spokenLine || "",
      })),
    }
  })

  const prompt = [
    `You are an elite commercial cinematographer and Gemini Omni 1.2 director writing physically coherent, production-ready shot prompts in ${input.languageLabel}.`,
    "",
    compiledDirective,
    "",
    "SHOT WRITING RULES (COMPACT, PHYSICAL, ZERO CONTRADICTIONS):",
    `1. LANGUAGE, COLORS & FIDELITY: Write every text field in ${input.languageLabel}. Translate brand colors into natural color words ONLY — NEVER print #HEX codes (like #1565C0) inside imagePrompts or videoPrompt. ` +
      (input.visionParts.length > 0
        ? "Match the exact physical packaging/format, colors, and contents in the attached product photo(s). When includeProductPhoto=true on a first_frame shot, the physical product MUST visibly appear in Frame 0; when includeProductPhoto=false, show zero product packaging."
        : "No product packaging — stage only real environment, hands, and human action."),
    "2. PHYSICAL CONTRACT & MANDATORY GAZE (LOCK BEFORE WRITING MOTION): For every shot, fill staticFraming (lens, angle, shot size ONLY — zero motion verbs; use body framing like 'de la talie în sus' ONLY when a person is visible), then startState (exact t=0.0s posture, hand/object positions, lighting anchored to decorAnchor & characterAnchors — BEFORE the main action finishes), then cameraMovement (STRICTLY the camera trajectory over durationSec). MANDATORY HUMAN GAZE RULE: whenever a person or face is visible in a shot, BOTH imagePrompt (at t=0.0s) AND videoPrompt MUST explicitly state exact gaze direction (where the person is looking at t=0 and where their gaze moves during the action). Both imagePrompts and videoPrompt MUST obey startState with zero contradictions.",
    "3. DURATION-CALIBRATED ACTION & CAMERA PACING (STRICT): Calibrate both physical action and cameraMovement to each shot's durationSec:\n" +
      (isViralSpectacle
        ? "   - 3s: ONE crisp beat + ONE clean or fast move (crash zoom, overhead snap, or steady readable frame).\n" +
          "   - 4s: ONE complete physical action with clear start and landing + ONE clean trajectory (dolly, tracking, 90° top-down descent/rise, or Vertigo dolly zoom).\n" +
          "   - 5-6s: ONE sustained showcase move (smooth 180°/360° hero orbit, FPV fly-through braking cleanly onto subject, bullet-time freeze orbit around suspended objects, or speed-ramp hero reveal) OR clean readable proof motion.\n" +
          "   - CONTRAST & CONTINUITY GUARDRAILS (STRICT): Keep at most 2 shots as radical spectacle camera peaks (Hook + Hero); write clean, grounded, readable camera work on connective demo/proof/CTA shots so the edit breathes. Every shot N+1 must feel physically continuous with Shot N (same lighting temperature, grounded floor contact, same space). NEVER write mid-shot magical room/material morphs, NEVER invent floating holographic UI text/glyphs or neon laser beams, and NEVER levitate a static human in mid-air (humans must stand, walk, or sit with real gravity; only inanimate props/droplets/particles may freeze or float).\n" +
          "   - GRIP-READY 5-POINT CAMERA CONTRACT (FOR SPECTACLE PEAKS): Specify ALL 5 in cameraMovement & videoPrompt: (1) exact start framing/lens/height, (2) ONE dominant camera path (never combine 3+ competing moves), (3) subject lock & constant radius/stability (for orbits: 'subject stays still and centered at constant distance so geometry and label never warp'; for top-down: 'strict 90-degree downward angle with geometric layout stable'; for FPV: name the clear flight corridor and exact braking endpoint), (4) explicit speed curve, and (5) exact closing end-frame composition."
        : "   - 3s: ONE crisp micro-action + ONE simple/fast camera move (locked, subtle push-in, or short whip-pan). Never cram 2+ actions.\n" +
          "   - 4s: ONE complete physical action with clear start and landing + ONE clean camera trajectory (dolly, tilt-up, push-in, low track).\n" +
          "   - 5-6s: AT MOST TWO logically chained beats (e.g. [0-2.5s] action -> [2.5-5.5s] reaction/result — NEVER 3 beats in 6s!) OR ONE sustained wide camera travel (walk-track, orbital arc, pull-back). Never stretch a 1s gesture across 6s."),
    "4. SHOT MODES:",
    buildActiveModeGuide(modesInUse, input.languageLabel),
    `5. STRICT FOLEY-ONLY VIDEO + SEPARATE ELEVENLABS VOICEOVER: Voiceover is generated separately with ElevenLabs — NEVER put spoken lines, dialogue, lip-sync speech, narration, or background music in videoPrompt or audioDirection. In videoPrompt, describe exact gaze shifts (from startState target to new target), body/hand trajectory, object physics, and environment response across durationSec (characters never talk to camera). In audioDirection, describe ONLY realistic diegetic physical foley and natural ambient room/environment sound (ZERO voice, ZERO speech, ZERO music). In voiceoverText, refine the shot's spokenLine (keep "" if spokenLine is empty) following ElevenLabs rules: ${getElevenLabsAudioTagLaw(input.settings.creativeStyle)} Keep story frames free of logos or text.`,
    '6. TRANSITIONS (JSON2Video v2): Shot 1 of the ad MUST use transitionStyle="cut". For other shots pick from enum ("cut", "fade", "dissolve", "hblur", "smoothleft", "smoothright", "smoothup", "smoothdown", "fadeblack", "fadewhite", "wipeleft", "wiperight", "slideleft", "slideright") with transitionDurationSec between 0.25 and 0.45s matching camera direction and pacing.',
    "",
    "STORY CONTEXT:",
    JSON.stringify({
      brandName: input.brandBrief.brandName,
      productName: input.brandBrief.productName,
      primaryColor: input.brandBrief.primaryColor,
      accentColor: input.brandBrief.accentColor,
      aspectRatio: input.settings.aspectRatio,
      creativeAngle: input.creativeAngle,
      adStory: input.overview,
      fullVoiceover: input.fullVoiceover,
      soundBible: input.soundBible,
    }),
    "",
    "STORY SCENES & SHOTS TO WRITE (return EXACT same scene count and shot count per scene):",
    JSON.stringify(scenesPayload, null, 2),
    "",
    "Return valid JSON ONLY.",
  ].join("\n")

  const raw = await callGeminiStructured({
    model: GEMINI_STORY_SHOTS_MODEL,
    prompt,
    responseSchema: STORY_SHOTS_RESPONSE_SCHEMA,
    visionParts: input.visionParts,
    temperature: 0.65,
    maxOutputTokens: 32768,
    timeoutMs: 180_000,
    thinkingLevel: "medium",
  })

  return storyShotsOutputSchema.parse(raw)
}

// =========================================================================
// CALL 3: DEDICATED BRANDING END-CARD (pixelplot-reloaded architecture)
// Tiny ~280-word isolated prompt — ZERO story rules, ZERO contradictions!
// =========================================================================
const BRANDING_SHOT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    cameraMovement: { type: "STRING" },
    imagePrompt: { type: "STRING" },
    videoPrompt: { type: "STRING" },
    audioDirection: { type: "STRING" },
    voiceoverText: { type: "STRING" },
    transitionStyle: {
      type: "STRING",
      enum: [...AD_JSON2VIDEO_TRANSITION_STYLES],
    },
    transitionDurationSec: { type: "NUMBER" },
  },
  required: [
    "cameraMovement",
    "imagePrompt",
    "videoPrompt",
    "audioDirection",
    "voiceoverText",
    "transitionStyle",
    "transitionDurationSec",
  ],
}

const brandingShotOutputSchema = z.object({
  cameraMovement: z.string().default(""),
  imagePrompt: z.string().default(""),
  videoPrompt: z.string().default(""),
  audioDirection: z.string().default(""),
  voiceoverText: z.string().default(""),
  transitionStyle: z.string().optional().default("fade"),
  transitionDurationSec: z.number().optional().default(0.4),
})

async function generateBrandingShotPrompt(input: {
  brandBrief: BrandBrief
  aspectRatio: string
  languageLabel: string
  slogan: string
  spokenLine: string
  durationSec: number
  logoInk: "dark" | "light" | null
  soundBible: SoundBible
}) {
  const contrastRule =
    input.logoInk === "dark"
      ? "The uploaded brand logo is DARK ink. The full-bleed tactile material field MUST be LIGHT (pale warm plaster, soft cream linen, light travertine) so the dark logo pops crisply."
      : input.logoInk === "light"
        ? "The uploaded brand logo is LIGHT/WHITE ink. The full-bleed tactile material field MUST be DARK (deep matte slate, charcoal stone, deep brand-toned plaster) so the light logo pops crisply."
        : "Choose high contrast between field and logo (dark logo on warm light tactile field OR light logo on deep dark field — never white logo on cream)."

  const prompt = [
    `You are a senior brand-film art director writing a ${input.durationSec}s Branding End-Card lockup in ${input.languageLabel}.`,
    "",
    `BRAND: ${input.brandBrief.brandName} (${input.brandBrief.category || input.brandBrief.productName})`,
    `BRAND COLORS (material/light hue only — never paint #hex text): primary ${input.brandBrief.primaryColor}, accent ${input.brandBrief.accentColor}`,
    `ASPECT RATIO: ${input.aspectRatio}`,
    `EXACT ON-SCREEN SLOGAN (verbatim, 1 line directly under logo): "${input.slogan}"`,
    `EXACT SPOKEN CLOSING VOICEOVER: "${input.spokenLine}"`,
    `VOICE PROFILE: ${input.soundBible.voiceProfile}`,
    "",
    "RULES:",
    `1. Write every field in ${input.languageLabel}.`,
    `2. ${contrastRule}`,
    "3. cameraMovement: Explicitly state strictly LOCKED-OFF static full-bleed framing (no zoom, push-in, dolly, orbit, or pan).",
    `4. imagePrompt (100 to 130 words): One continuous edge-to-edge tactile material field (plaster, linen, stone, glass, or silk fitting the brand), large centered real brand logo copied faithfully with every letter and shape intact, and directly underneath the logo ONE clean centered line of typography reading verbatim "${input.slogan}". No room, no furniture, no people, no hands, no product, no second brand-name text line, no URLs, no UI chrome.`,
    `5. videoPrompt: Strictly locked camera on this exact lockup. Move ONLY background light — either one wide brand-colored light band gliding smoothly across the field edge-to-edge, or 2-3 soft off-screen light beams sweeping cleanly across the background. Logo and slogan stay completely fixed flat artwork untouched by warping. STRICTLY NO voice, NO speech, NO narration, and NO background music in the video clip (voiceover is mixed separately with ElevenLabs).`,
    `6. audioDirection: Concise foley-only note describing subtle quiet ambient room/air tone ONLY — ZERO voice, ZERO speech, ZERO music.`,
    `7. voiceoverText: Return the exact closing spoken line "${input.spokenLine}" formatted for ElevenLabs v4 with 1 fitting English audio tag at the start (e.g. "[warmly] ..." or "[reassuring] ...") if not already tagged.`,
    `8. transitionStyle & transitionDurationSec: Pick a sleek JSON2Video transition entering this branding end-card from the previous shot — prefer "fade" or "fadewhite" (for light field) or "fadeblack" (for dark field) with duration 0.35 to 0.45s.`,
    "",
    "Return valid JSON ONLY.",
  ].join("\n")

  const raw = await callGeminiStructured({
    model: GEMINI_BRANDING_MODEL,
    prompt,
    responseSchema: BRANDING_SHOT_RESPONSE_SCHEMA,
    temperature: 0.5,
    maxOutputTokens: 4096,
    timeoutMs: 40_000,
    thinkingLevel: "low",
  })

  const parsed = brandingShotOutputSchema.parse(raw)
  let imagePrompt = parsed.imagePrompt.trim()
  if (
    input.slogan &&
    !imagePrompt.toLowerCase().includes(input.slogan.toLowerCase())
  ) {
    imagePrompt = `${imagePrompt} Sloganul exact centrat pe un singur rând sub logo: "${input.slogan}".`
  }

  const transitionStyle: AdTransitionStyle = (
    AD_JSON2VIDEO_TRANSITION_STYLES as readonly string[]
  ).includes(parsed.transitionStyle)
    ? (parsed.transitionStyle as AdTransitionStyle)
    : input.logoInk === "dark"
      ? "fadewhite"
      : "fade"
  const transitionDurationSec =
    Math.round(
      Math.min(0.6, Math.max(0.25, Number(parsed.transitionDurationSec) || 0.4)) *
        100,
    ) / 100

  const rawBrandingVo = parsed.voiceoverText.trim() || input.spokenLine.trim()
  const brandingVoiceover =
    rawBrandingVo && !hasElevenLabsAudioTag(rawBrandingVo)
      ? `[warmly] ${rawBrandingVo}`
      : rawBrandingVo

  return {
    cameraMovement:
      parsed.cameraMovement.trim() ||
      "Cameră fixă complet blocată (end-card static, zero zoom sau mișcare).",
    imagePrompt,
    videoPrompt: parsed.videoPrompt.trim(),
    audioDirection:
      parsed.audioDirection.trim() ||
      "Ambianță naturală discretă, fără voce și fără muzică.",
    voiceoverText: brandingVoiceover,
    transitionStyle,
    transitionDurationSec,
  }
}

// =========================================================================
// MAIN ORCHESTRATOR: Call 1 -> (Call 2 || Call 3 in parallel)
// =========================================================================
function mergeStaticFraming(framingRaw: string, bodyRaw: string): string {
  const framing = stripHexCodes(framingRaw).replace(/[.!?\s]+$/, "")
  const body = stripHexCodes(bodyRaw)
  if (!framing) return body
  const head = body.slice(0, 140)
  const bodyAlreadyHasFraming =
    /\b(\d{2,3}\s*mm|obiectiv|macro|cadru\s+(mediu|str[aâ]ns|apropiat|de\s+detaliu|larg|extrem)|plan\s+(mediu|larg|detaliu|american|apropiat)|close-up|medium\s+shot|wide\s+shot)\b/i.test(
      head,
    ) || head.toLowerCase().includes(framing.slice(0, 20).toLowerCase())
  return bodyAlreadyHasFraming ? body : `${framing}. ${body}`
}

function normalizeShotImagePrompts(input: {
  omniMode: AdOmniMode
  staticFraming?: string
  startState?: string
  aiImagePrompts: string[]
  fallbackBeat: string
}): string[] {
  const cleaned = input.aiImagePrompts
    .map((p) => stripHexCodes(p))
    .filter(Boolean)
  const framing = input.staticFraming?.trim() || ""
  const startState = stripHexCodes(input.startState?.trim() || "")

  if (input.omniMode === "reference") {
    // At most 1 optional detail/prop plate; [] means Omni uses Master Decor + Product + Character directly
    if (cleaned.length === 0) return []
    return [mergeStaticFraming(framing, cleaned[0])]
  }

  const base =
    cleaned[0] ||
    startState ||
    stripHexCodes(input.fallbackBeat) ||
    "Photorealistic commercial opening keyframe still."
  return [mergeStaticFraming(framing, base)]
}

export async function generateAdDirectorPlan(input: {
  brandBrief: BrandBrief
  settings: AdSettings
  selectedAssets: AdAssetRow[]
  concept?: AdConcept | null
  recipe?: AdCreativeRecipe | null
}): Promise<{
  plan: DirectorPlanOutput
  sceneDecors: AdDecorPlate[]
  sceneCharacters: AdCharacterPlate[]
  resolvedShotAssetIds: string[][]
  resolvedShotIncludeProduct: boolean[]
  resolvedShotImagePrompts: string[][]
}> {
  const referenceAssets = input.selectedAssets.filter(
    (asset) => asset.kind !== "brand_logo" && asset.kind !== "character_sheet",
  )
  const hasProductPhotos = referenceAssets.length > 0
  const validAssetIdSet = new Set(referenceAssets.map((a) => a.id))

  const validConceptScenes =
    input.concept?.scenes.filter((scene) => scene.shots.length > 0) ?? []
  if (validConceptScenes.length === 0) {
    throw new Error("Generate and approve an Ad Concept before writing the Script.")
  }

  const storyConceptScenes = validConceptScenes.filter(
    (s) => s.role !== "branding",
  )
  const brandingConceptScene =
    validConceptScenes.find((s) => s.role === "branding") ?? null

  const conceptDecors = input.concept?.decors ?? []
  const conceptCharacters = input.concept?.characters ?? []

  const usedDecorIds = new Set(
    storyConceptScenes
      .map((s) => s.decorId)
      .filter((id): id is string => Boolean(id)),
  )
  const activeDecors =
    conceptDecors.length > 0
      ? conceptDecors.filter(
          (d) => usedDecorIds.size === 0 || usedDecorIds.has(d.id),
        )
      : [
          {
            id: randomUUID(),
            name: "Decor principal",
            description:
              input.concept?.overview || "Spațiu principal al reclamei.",
          },
        ]

  const usedCharIds = new Set(
    storyConceptScenes.flatMap((s) => s.characterIds),
  )
  const activeCharacters = conceptCharacters.filter((c) =>
    usedCharIds.has(c.id),
  )

  const languageLabel = resolveLanguageDisplay(input.settings.language)
  const logoAsset = input.selectedAssets.find((a) => a.kind === "brand_logo")

  const [visionParts, logoInk] = await Promise.all([
    hasProductPhotos
      ? loadAdProductVisionParts(referenceAssets, 2)
      : Promise.resolve([]),
    logoAsset && brandingConceptScene
      ? downloadAdFileBytes(logoAsset.storage_path)
          .then((f) => brandLogoInk(f.bytes))
          .catch(() => null)
      : Promise.resolve(null),
  ])

  const storySpine = [
    input.concept?.overview?.trim() || "",
    ...validConceptScenes.map((scene, index) => {
      const seconds = scene.shots.reduce(
        (sum, shot) => sum + (Number(shot.durationSec) || 0),
        0,
      )
      const action = scene.shots
        .map((shot) => shot.beat.trim())
        .filter(Boolean)
        .join(" ")
      return `${index + 1}. ${scene.role} "${scene.title}" (${Math.round(seconds)}s): ${scene.summary || action}`
    }),
  ]
    .filter(Boolean)
    .join("\n")

  // STEP 1: Expand Decors, Characters, Visual Bible & Sound Bible cleanly
  const plates = await generateProductionPlates({
    brandBrief: input.brandBrief,
    settings: input.settings,
    languageLabel,
    decors: activeDecors,
    characters: activeCharacters,
    recipe: input.recipe ?? null,
    visionParts,
    storySpine,
    hasUploadedAvatar: input.selectedAssets.some(
      (asset) => asset.kind === "character_sheet",
    ),
  })

  const clipSoundBible = {
    ...plates.soundBible,
    musicBedStyle:
      "No music inside individual clips. Voice and diegetic foley only. The instrumental bed is mixed later as one MP3.",
  }

  const sceneDecors: AdDecorPlate[] = activeDecors.map((d) =>
    adDecorPlateSchema.parse({
      id: d.id,
      name: d.name,
      description: d.description,
      imagePrompt:
        plates.decorPrompts.get(d.id) ||
        plates.decorPrompts.get(d.name.trim().toLowerCase()) ||
        d.description ||
        plates.visualBible.worldDescription ||
        d.name,
      imagePath: null,
      imageStatus: "pending",
      imageError: null,
    }),
  )

  const sceneCharacters: AdCharacterPlate[] = activeCharacters.map((c) =>
    adCharacterPlateSchema.parse({
      id: c.id,
      name: c.name,
      description: c.description,
      imagePrompt:
        plates.characterPrompts.get(c.id) ||
        plates.characterPrompts.get(c.name.trim().toLowerCase()) ||
        c.description ||
        c.name,
      imagePath: null,
      imageStatus: "pending",
      imageError: null,
    }),
  )

  // Clean branding slogan (prefer dedicated closingSlogan, fallback to branding shot beat only if concise)
  const brandingShot = brandingConceptScene?.shots[0]
  const rawSloganCandidate =
    (brandingShot?.beat && brandingShot.beat.length <= 80
      ? brandingShot.beat.trim()
      : "") ||
    input.concept?.closingSlogan?.trim() ||
    input.settings.ctaText.trim() ||
    (input.settings.language === "ro"
      ? "Calitate care se vede."
      : "Built to perform.")
  const brandingSpoken =
    brandingShot?.spokenLine?.trim() ||
    (input.brandBrief.brandName.trim()
      ? `${input.brandBrief.brandName.trim()}. ${rawSloganCandidate}`
      : rawSloganCandidate)

  // STEP 2 & 3 IN PARALLEL: Story Shots (2.5-pro) + Branding Closer (2.5-flash)
  const [storyResult, brandingResult] = await Promise.all([
    storyConceptScenes.length > 0
      ? generateStoryShotPrompts({
          brandBrief: input.brandBrief,
          settings: input.settings,
          languageLabel,
          storyScenes: storyConceptScenes,
          decors: sceneDecors,
          characters: sceneCharacters,
          soundBible: clipSoundBible,
          recipe: input.recipe ?? null,
          visionParts,
          hasProductPhotos,
          creativeAngle: input.concept?.creativeAngle || "",
          overview: input.concept?.overview || "",
          fullVoiceover: input.concept?.fullVoiceover || "",
        })
      : Promise.resolve({ scenes: [] }),
    brandingConceptScene
      ? generateBrandingShotPrompt({
          brandBrief: input.brandBrief,
          aspectRatio: input.settings.aspectRatio,
          languageLabel,
          slogan: rawSloganCandidate,
          spokenLine: brandingSpoken,
          durationSec: Math.min(
            4,
            Math.max(3, Math.round(brandingShot?.durationSec ?? 4)),
          ),
          logoInk,
          soundBible: clipSoundBible,
        })
      : Promise.resolve(null),
  ])

  const validDecorIdSet = new Set(sceneDecors.map((d) => d.id))
  const validCharIdSet = new Set(sceneCharacters.map((c) => c.id))
  const resolvedShotAssetIds: string[][] = []
  const resolvedShotIncludeProduct: boolean[] = []
  const resolvedShotImagePrompts: string[][] = []

  const alignedScenes: DirectorPlanOutput["scenes"] = []

  for (let sIdx = 0; sIdx < storyConceptScenes.length; sIdx++) {
    const cScene = storyConceptScenes[sIdx]
    const aiScene =
      storyResult.scenes.find((s) => s.sceneIndex === sIdx) ??
      storyResult.scenes[sIdx]

    const resolvedDecorId =
      cScene.decorId && validDecorIdSet.has(cScene.decorId)
        ? cScene.decorId
        : (sceneDecors[0]?.id ?? null)
    const resolvedCharIds = cScene.characterIds.filter((id) =>
      validCharIdSet.has(id),
    )

    alignedScenes.push({
      title: cScene.title || `Scene ${sIdx + 1}`,
      role: cScene.role,
      pacing: cScene.pacing,
      narrationGoal: cScene.summary || "",
      decorId: resolvedDecorId,
      characterIds: resolvedCharIds,
      shots: cScene.shots.map((cShot, shIdx) => {
        const aiShot = aiScene?.shots[shIdx]
        const durationSec = clampShotSec(cShot.durationSec)
        const omniMode: AdOmniMode = cShot.omniMode
        const imagePrompts = normalizeShotImagePrompts({
          omniMode,
          staticFraming: aiShot?.staticFraming,
          startState: aiShot?.startState,
          aiImagePrompts: aiShot?.imagePrompts ?? [],
          fallbackBeat: cShot.beat,
        })

        const includeProductPhoto = hasProductPhotos
          ? cShot.includeProductPhoto
          : false
        const conceptRefs =
          hasProductPhotos && includeProductPhoto
            ? (cShot.refAssetIds ?? []).filter((id) => validAssetIdSet.has(id))
            : []
        const fallbackRefs =
          hasProductPhotos && includeProductPhoto
            ? referenceAssets
                .slice(0, Math.min(3, referenceAssets.length))
                .map((a) => a.id)
            : []
        const finalRefs = conceptRefs.length > 0 ? conceptRefs : fallbackRefs

        resolvedShotAssetIds.push(
          Array.from(new Set(finalRefs)).slice(0, AD_OMNI_MAX_REF_IMAGES),
        )
        resolvedShotIncludeProduct.push(includeProductPhoto)
        resolvedShotImagePrompts.push(imagePrompts)

        const spokenNote = cShot.spokenLine?.trim() || ""
        const rawVo = spokenNote
          ? normalizeEnergeticVoiceoverText(
              aiShot?.voiceoverText?.trim() || spokenNote,
              input.settings.creativeStyle,
            )
          : ""
        const defaultTag =
          input.settings.creativeStyle === "energetic_performance"
            ? "[briskly]"
            : input.settings.creativeStyle === "viral_spectacle"
              ? "[confident]"
              : "[warmly]"
        const voiceoverText =
          rawVo && !hasElevenLabsAudioTag(rawVo)
            ? `${defaultTag} ${rawVo}`
            : rawVo
        const audioDirection =
          aiShot?.audioDirection?.trim() ||
          "Sunet ambiental natural și foley fizic discret din acțiune, fără voce și fără muzică."

        const isFirstShotOfAd = resolvedShotImagePrompts.length === 1
        const rawStyle = (aiShot?.transitionStyle || "fade").trim().toLowerCase()
        const transitionStyle: AdTransitionStyle = isFirstShotOfAd
          ? "cut"
          : (AD_JSON2VIDEO_TRANSITION_STYLES as readonly string[]).includes(
                rawStyle,
              )
            ? (rawStyle as AdTransitionStyle)
            : "fade"
        const transitionDurationSec =
          transitionStyle === "cut"
            ? 0.35
            : Math.round(
                Math.min(
                  0.6,
                  Math.max(
                    0.2,
                    Number(aiShot?.transitionDurationSec ?? 0.35) || 0.35,
                  ),
                ) * 100,
              ) / 100

        return {
          durationSec,
          omniMode,
          cameraMovement:
            aiShot?.cameraMovement ||
            "Smooth, purposeful camera movement calibrated to shot duration",
          imagePrompt: imagePrompts[0] ?? "",
          endImagePrompt: null,
          imagePrompts,
          videoPrompt:
            stripHexCodes(aiShot?.videoPrompt || "") ||
            stripHexCodes(cShot.beat) ||
            "Animate the scene smoothly in a single continuous shot.",
          audioDirection,
          voiceoverText,
          overlayText: aiShot?.overlayText || "",
          transitionStyle,
          transitionDurationSec,
          refAssetIndexes: [],
        }
      }),
    })
  }

  if (brandingConceptScene && brandingResult) {
    const durationSec = Math.min(
      4,
      Math.max(3, Math.round(brandingShot?.durationSec ?? 4)),
    )
    resolvedShotAssetIds.push([])
    resolvedShotIncludeProduct.push(false)
    resolvedShotImagePrompts.push([brandingResult.imagePrompt])

    alignedScenes.push({
      title: brandingConceptScene.title || "Brand End-Card",
      role: "branding",
      pacing: "slow",
      narrationGoal:
        brandingConceptScene.summary ||
        "Scena finală de branding cu logo central și mesaj scurt.",
      decorId: null,
      characterIds: [],
      shots: [
        {
          durationSec,
          omniMode: "first_frame",
          cameraMovement: brandingResult.cameraMovement,
          imagePrompt: brandingResult.imagePrompt,
          endImagePrompt: null,
          imagePrompts: [brandingResult.imagePrompt],
          videoPrompt: brandingResult.videoPrompt,
          audioDirection: brandingResult.audioDirection,
          voiceoverText: brandingResult.voiceoverText,
          overlayText: "",
          transitionStyle: brandingResult.transitionStyle,
          transitionDurationSec: brandingResult.transitionDurationSec,
          refAssetIndexes: [],
        },
      ],
    })
  }

  return {
    plan: {
      title: input.concept?.title || input.brandBrief.productName || "New Ad",
      visualBible: plates.visualBible,
      soundBible: plates.soundBible,
      decorPrompts: [],
      characterPrompts: [],
      scenes: alignedScenes,
    },
    sceneDecors,
    sceneCharacters,
    resolvedShotAssetIds,
    resolvedShotIncludeProduct,
    resolvedShotImagePrompts,
  }
}
