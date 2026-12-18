import { AD_JSON2VIDEO_TRANSITION_STYLES } from "@/lib/ads/constants"
import type { AdSceneRole } from "@/lib/ads/constants"
import { getGeminiApiKey } from "@/services/gemini/apiKey"

/** Full songs whose length follows the prompt. Clip is locked at 30s. */
const LYRIA_PRO_MODEL = "lyria-3-pro-preview"
const LYRIA_CLIP_MODEL = "lyria-3-clip-preview"

const ROLE_ENERGY: Record<AdSceneRole, string> = {
  hook: "sparse and immediate, just enough motion to catch the ear",
  problem: "slightly tighter, a subtle sense of suspense, still quiet",
  benefit: "opens up, warmer and a little fuller",
  demo: "tactile and present, following the rhythm smoothly without a heavy climax",
  proof: "clear and confident, the fullest point under the voice",
  hero: "open and luminous, held back so the visual leads",
  cta: "lifts once, then settles smoothly",
  branding: "resolves gently and ends clean, no sting and no loud final chord",
}

const LYRIA_TRIGGER_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bsynth\s+stabs\b/gi, "synth chords"],
  [/\bstabs\b/gi, "accents"],
  [/\bstab\b/gi, "accent"],
  [/\bfractures\b/gi, "transitions"],
  [/\bfractured\b/gi, "layered"],
  [/\bfracture\b/gi, "transition"],
  [/\bshatters\b/gi, "opens"],
  [/\bshatter\b/gi, "open"],
  [/\bexplosive\b/gi, "energetic"],
  [/\bexplodes\b/gi, "blooms"],
  [/\blow[- ]end\s+drone\b/gi, "deep sustained bass pad"],
  [/\bdrones\b/gi, "sustained pads"],
  [/\bdrone\b/gi, "sustained bass pad"],
  [/\bpercussive\s+snaps\b/gi, "crisp percussive clicks"],
  [/\bsnaps\b/gi, "clicks"],
  [/\bsnap\b/gi, "click"],
  [/\bcrashes\b/gi, "swells"],
  [/\bcrash\b/gi, "swell"],
  [/\bhits\s+hard\b/gi, "lifts cleanly"],
  [/\bhit\s+hard\b/gi, "lift cleanly"],
  [/\bhits\b/gi, "accents"],
  [/\bhit\b/gi, "accent"],
  [/\bstrikes\b/gi, "accents"],
  [/\bstrike\b/gi, "accent"],
  [/\battacks\b/gi, "onsets"],
  [/\battack\b/gi, "onset"],
  [/\bpunchy\b/gi, "crisp"],
  [/\bpunches\b/gi, "accents"],
  [/\bpunch\b/gi, "accent"],
  [/\bsharp\b/gi, "crisp"],
  [/\bdark\b/gi, "deep"],
  [/\bcuts\b/gi, "shifts"],
  [/\bcut\b/gi, "shift"],
  [/\bkills\b/gi, "fades"],
  [/\bkill\b/gi, "fade"],
  [/\bbullet[- ]?time\b/gi, "suspended slow-motion"],
  [/\bweapon\w*\b/gi, "instrument"],
]

export function sanitizeMusicBriefForLyria(text: string): string {
  let cleaned = text.trim()
  for (const [pattern, replacement] of LYRIA_TRIGGER_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement)
  }
  return cleaned.replace(/\s{2,}/g, " ").trim()
}

export interface SoundtrackArcBeat {
  role: string
  title: string
  summary: string
  durationSec: number
  transitionStyle: string
  transitionDurationSec: number
}

export function assembledMovieDurationSec(
  shots: Array<{
    durationSec: number
    transitionStyle: string
    transitionDurationSec: number
  }>,
): number {
  let total = 0
  shots.forEach((shot, index) => {
    const length = Number(shot.durationSec)
    total += Number.isFinite(length) ? length : 0
    if (index === 0) return
    const style = String(shot.transitionStyle || "cut").trim().toLowerCase()
    if (style === "cut") return
    if (
      !(AD_JSON2VIDEO_TRANSITION_STYLES as readonly string[]).includes(style)
    ) {
      return
    }
    const overlap = Number(shot.transitionDurationSec)
    const clamped = Number.isFinite(overlap)
      ? Math.min(0.8, Math.max(0.2, overlap))
      : 0.35
    total -= clamped
  })
  return Math.max(8, Math.round(total))
}

export function musicBedIsPlaceholder(text: string): boolean {
  const value = text.trim().toLowerCase()
  if (!value) return true
  return (
    value.includes("fără muzică") ||
    value.includes("fara muzica") ||
    value.includes("no music") ||
    value.includes("zero music") ||
    value.includes("doar voce")
  )
}

export function fallbackMusicBrief(input: {
  musicDirection: string
  brandName: string
  productName: string
  brandTone: string
}): string {
  const direction = sanitizeMusicBriefForLyria(
    input.musicDirection.trim() ||
      "Warm sparse instrumental underscore that stays under the voice.",
  )
  const tone = sanitizeMusicBriefForLyria(input.brandTone.trim())
  return [
    direction,
    tone ? `Mood: ${tone}.` : "",
    "One continuous instrumental bed. No vocals, no lyrics. It sits under spoken voice and natural foley, opens quietly, lifts through the middle, and resolves gently at the end.",
  ]
    .filter(Boolean)
    .join(" ")
}

function clock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

function energyForRole(role: string): string {
  if (role in ROLE_ENERGY) return ROLE_ENERGY[role as AdSceneRole]
  return "follows the pacing smoothly, never louder than the voice"
}

export function buildSoundtrackPrompt(input: {
  brief: string
  durationSec: number
  beats: SoundtrackArcBeat[]
}): { prompt: string; fallbackPrompt: string; model: string } {
  const durationSec = Math.max(8, Math.round(input.durationSec))
  const model = durationSec <= 30 ? LYRIA_CLIP_MODEL : LYRIA_PRO_MODEL
  let cursor = 0
  const arc = input.beats
    .filter((beat) => beat.durationSec > 0)
    .map((beat, index) => {
      const style = beat.transitionStyle.trim().toLowerCase()
      const overlap =
        cursor > 0 &&
        style !== "cut" &&
        (AD_JSON2VIDEO_TRANSITION_STYLES as readonly string[]).includes(style)
          ? Math.min(0.8, Math.max(0.2, beat.transitionDurationSec || 0.35))
          : 0
      const start = Math.max(0, cursor - overlap)
      cursor = start + beat.durationSec
      return `[${clock(start)}] Section ${index + 1} (${beat.role}): ${energyForRole(beat.role)}.`
    })

  const lengthLine =
    model === LYRIA_CLIP_MODEL
      ? `The usable piece is ${durationSec} seconds inside a 30-second clip. Complete the entire musical arc inside the first ${durationSec} seconds, then hold a soft tail. Do not save the resolve for the end of the 30 seconds.`
      : `The piece lasts ${durationSec} seconds and ends there. Do not continue into another verse, chorus, or outro.`

  const safeBrief = sanitizeMusicBriefForLyria(input.brief)

  const prompt = [
    "Instrumental commercial underscore only.",
    "No vocals, no lyrics, no humming, no choir, no spoken words, no jingle sting.",
    "One continuous bed that sits under voiceover and natural sound effects. No EDM climax, no pop song structure.",
    lengthLine,
    "",
    "Music direction:",
    safeBrief,
    "",
    arc.length > 0 ? "Energy arc, timed to the edit:" : "",
    ...arc,
  ]
    .filter((line) => line !== "")
    .join("\n")

  const bpmMatch = safeBrief.match(/\b(\d{2,3}\s*bpm)\b/i)
  const bpmNote = bpmMatch ? ` at ${bpmMatch[1].toUpperCase()}` : ""
  const fallbackPrompt = [
    `Clean, contemporary instrumental commercial underscore${bpmNote}.`,
    "Warm analog bass pulse, subtle atmospheric synth pads, soft modern electronic percussion, and a gentle resonant final resolve.",
    "No vocals, no lyrics, no spoken words. Sits smoothly underneath narration.",
    lengthLine,
    ...arc,
  ]
    .filter((line) => line !== "")
    .join("\n")

  return { prompt, fallbackPrompt, model }
}

interface LyriaPart {
  text?: string
  inlineData?: { mimeType?: string; data?: string }
}

async function requestLyria(input: {
  model: string
  prompt: string
  requestMp3: boolean
}): Promise<{ bytes: Buffer; mimeType: string }> {
  const apiKey = getGeminiApiKey()
  const generationConfig: Record<string, unknown> = {
    responseModalities: ["AUDIO"],
  }
  if (input.requestMp3) {
    generationConfig.responseFormat = {
      audio: { mimeType: "audio/mpeg" },
    }
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${input.model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: input.prompt }] }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(150_000),
    },
  )

  if (!response.ok) {
    const errText = await response.text().catch(() => "")
    const error = new Error(
      `Lyria ${input.model} failed (${response.status}): ${errText.slice(0, 280)}`,
    )
    ;(error as Error & { status?: number; body?: string }).status =
      response.status
    ;(error as Error & { body?: string }).body = errText
    throw error
  }

  const data = (await response.json()) as {
    promptFeedback?: { blockReason?: string }
    candidates?: Array<{
      finishReason?: string
      content?: { parts?: LyriaPart[] }
    }>
  }

  if (data.promptFeedback?.blockReason) {
    const error = new Error(
      `Soundtrack prompt was blocked (${data.promptFeedback.blockReason}). Soften the music brief and try again.`,
    )
    ;(error as Error & { blocked?: boolean }).blocked = true
    throw error
  }

  const parts = data.candidates?.[0]?.content?.parts ?? []
  const audio = parts.find((part) => part.inlineData?.data)
  if (!audio?.inlineData?.data) {
    const reason = data.candidates?.[0]?.finishReason
    throw new Error(
      reason
        ? `Lyria returned no audio (${reason}).`
        : "Lyria returned no audio.",
    )
  }

  const mimeType = audio.inlineData.mimeType || "audio/mpeg"
  return {
    bytes: Buffer.from(audio.inlineData.data, "base64"),
    mimeType,
  }
}

async function requestLyriaWithFormatFallback(input: {
  model: string
  prompt: string
}): Promise<{ bytes: Buffer; mimeType: string }> {
  try {
    return await requestLyria({ ...input, requestMp3: true })
  } catch (err) {
    const status = (err as { status?: number }).status
    const body = (err as { body?: string }).body ?? ""
    const formatRejected =
      status === 400 && /responseFormat|response_format|mimeType/i.test(body)
    if (!formatRejected) throw err
    return requestLyria({ ...input, requestMp3: false })
  }
}

export async function generateSoundtrackAudio(input: {
  model: string
  prompt: string
  fallbackPrompt?: string
}): Promise<{ bytes: Buffer; mimeType: string }> {
  try {
    return await requestLyriaWithFormatFallback({
      model: input.model,
      prompt: input.prompt,
    })
  } catch (err) {
    const blocked = Boolean((err as { blocked?: boolean }).blocked)
    if (!blocked || !input.fallbackPrompt) throw err
    return requestLyriaWithFormatFallback({
      model: input.model,
      prompt: input.fallbackPrompt,
    })
  }
}

export function soundtrackFileExt(mimeType: string): string {
  const mime = mimeType.toLowerCase()
  if (mime.includes("wav")) return "wav"
  return "mp3"
}
