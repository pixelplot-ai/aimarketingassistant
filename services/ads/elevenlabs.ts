/**
 * Server-only ElevenLabs client for Ad Studio.
 * Voices list (v2), v4 Text-to-Dialogue with neighbor prosody continuity,
 * concurrency semaphore (max 3), 429 retry, and shot-level voiceover persistence.
 */

import {
  ELEVENLABS_DIALOGUE_MODEL,
  ELEVENLABS_TARGET_MODEL,
  isHighTempoCreativeStyle,
  normalizeEnergeticVoiceoverText,
  stripElevenLabsAudioTags,
  type ElevenLabsVoice,
} from "@/lib/ads/elevenlabs"
import type { AdShotRow } from "@/lib/ads/types"
import {
  probeAudioDurationSeconds,
  shotDurationFromVoiceover,
} from "@/services/ads/probe-audio-duration"
import { uploadAdFile } from "@/services/ads/storage"
import { createAdminClient } from "@/services/supabase/admin"

const DIALOGUE_CONTEXT_CHARS = 100
const MAX_RETRIES = 3
const RETRY_DELAYS_MS = [5000, 10000, 20000]

class Semaphore {
  private running = 0
  private queue: Array<() => void> = []

  constructor(private max: number) {}

  async acquire(): Promise<void> {
    if (this.running < this.max) {
      this.running += 1
      return
    }
    await new Promise<void>((resolve) => this.queue.push(resolve))
    this.running += 1
  }

  release(): void {
    this.running -= 1
    this.queue.shift()?.()
  }
}

/** Match ElevenLabs concurrent request limit per API key. */
const ttsSemaphore = new Semaphore(3)

function getApiKey(): string {
  const apiKey =
    process.env.ELEVEN_LABS_API_KEY?.trim() ||
    process.env.ELEVENLABS_API_KEY?.trim()
  if (!apiKey) {
    throw new Error(
      "ELEVEN_LABS_API_KEY is not configured. Add it to your .env file to use ElevenLabs voices.",
    )
  }
  return apiKey
}

function getVoicesBaseUrl(): string {
  return process.env.ELEVEN_LABS_API_URL?.trim() || "https://api.elevenlabs.io/v2"
}

function getTtsBaseUrl(): string {
  const configured = process.env.ELEVEN_LABS_API_URL?.trim()
  if (configured?.includes("/v2")) {
    return configured.replace("/v2", "/v1")
  }
  if (configured?.includes("/v1")) {
    return configured
  }
  return "https://api.elevenlabs.io/v1"
}

interface VoicesPageResponse {
  voices?: ElevenLabsVoice[]
  has_more?: boolean
  next_page_token?: string | null
}

export async function fetchElevenLabsVoices(): Promise<ElevenLabsVoice[]> {
  const apiKey = getApiKey()
  const baseUrl = getVoicesBaseUrl()

  const allVoices: ElevenLabsVoice[] = []
  let nextPageToken: string | null = null
  let page = 0

  do {
    const params = new URLSearchParams({ page_size: "100" })
    if (nextPageToken) {
      params.set("next_page_token", nextPageToken)
    }

    const response = await fetch(`${baseUrl}/voices?${params.toString()}`, {
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(30_000),
    })

    if (!response.ok) {
      const errorText = await response.text().catch(() => "")
      throw new Error(
        `ElevenLabs voices error (${response.status}): ${errorText.slice(0, 200)}`,
      )
    }

    const data = (await response.json()) as VoicesPageResponse
    allVoices.push(...(data.voices ?? []))
    page += 1
    nextPageToken =
      data.has_more && data.next_page_token ? data.next_page_token : null
  } while (nextPageToken && page < 20)

  return allVoices
}

function normalizeLanguageCode(language?: string | null): string | undefined {
  const code = (language ?? "").trim().toLowerCase().split(/[-_]/)[0]
  return code && code !== "all" ? code : undefined
}

/**
 * Spoken neighbor text for dialogue continuity. Tags are dropped so a slice
 * cannot land inside a bracket cue. At most 100 characters, on a word boundary.
 */
export function dialogueNeighborText(
  text: string | null | undefined,
  edge: "previous" | "future",
): string | undefined {
  const spoken = stripElevenLabsAudioTags(text ?? "")
  if (!spoken) return undefined
  if (spoken.length <= DIALOGUE_CONTEXT_CHARS) return spoken

  if (edge === "previous") {
    const slice = spoken.slice(-DIALOGUE_CONTEXT_CHARS)
    const space = slice.indexOf(" ")
    const trimmed = space > 0 ? slice.slice(space + 1).trim() : slice
    return trimmed || slice
  }

  const slice = spoken.slice(0, DIALOGUE_CONTEXT_CHARS)
  const space = slice.lastIndexOf(" ")
  const trimmed = space > 0 ? slice.slice(0, space).trim() : slice
  return trimmed || slice
}

export interface DialogueBufferInput {
  voiceId: string
  text: string
  language?: string
  creativeStyle?: string
  previousText?: string | null
  futureText?: string | null
}

export async function generateDialogueBuffer(
  input: DialogueBufferInput,
): Promise<Buffer> {
  const apiKey = getApiKey()
  const baseUrl = getTtsBaseUrl()
  const languageCode = normalizeLanguageCode(input.language ?? "ro")
  const previousText = input.previousText?.trim() || undefined
  const futureText = input.futureText?.trim() || undefined
  const stability = isHighTempoCreativeStyle(input.creativeStyle) ? 0.38 : 0.5
  const text = normalizeEnergeticVoiceoverText(input.text, input.creativeStyle)

  await ttsSemaphore.acquire()
  try {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
      const response = await fetch(`${baseUrl}/text-to-dialogue`, {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model_id: ELEVENLABS_DIALOGUE_MODEL,
          inputs: [{ text, voice_id: input.voiceId }],
          settings: { stability, similarity: 0.75 },
          language_code: languageCode,
          previous_text: previousText,
          future_text: futureText,
        }),
        signal: AbortSignal.timeout(45_000),
      })

      if (response.status === 429) {
        const retryAfterMs = RETRY_DELAYS_MS[attempt - 1] ?? 20_000
        if (attempt < MAX_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, retryAfterMs))
          continue
        }
        throw new Error("ElevenLabs rate limit exceeded after retries.")
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => "")
        throw new Error(
          `ElevenLabs dialogue error (${response.status}): ${errorText.slice(0, 220)}`,
        )
      }

      return Buffer.from(await response.arrayBuffer())
    }

    throw new Error("ElevenLabs dialogue failed unexpectedly.")
  } finally {
    ttsSemaphore.release()
  }
}

export async function generateAudioBuffer(
  voiceId: string,
  text: string,
  language = "ro",
): Promise<Buffer> {
  const apiKey = getApiKey()
  const baseUrl = getTtsBaseUrl()
  const languageCode = normalizeLanguageCode(language)

  await ttsSemaphore.acquire()
  try {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
      const response = await fetch(`${baseUrl}/text-to-speech/${voiceId}`, {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: ELEVENLABS_TARGET_MODEL,
          language_code: languageCode && languageCode !== "en" ? languageCode : undefined,
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
            style: 0.1,
            use_speaker_boost: true,
          },
        }),
        signal: AbortSignal.timeout(45_000),
      })

      if (response.status === 429) {
        const retryAfterMs = RETRY_DELAYS_MS[attempt - 1] ?? 20_000
        if (attempt < MAX_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, retryAfterMs))
          continue
        }
        throw new Error("ElevenLabs rate limit exceeded after retries.")
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => "")
        throw new Error(
          `ElevenLabs TTS error (${response.status}): ${errorText.slice(0, 220)}`,
        )
      }

      return Buffer.from(await response.arrayBuffer())
    }

    throw new Error("ElevenLabs TTS failed unexpectedly.")
  } finally {
    ttsSemaphore.release()
  }
}

/**
 * Generate ElevenLabs v4 voiceover MP3s for one or more shots in order-context,
 * upload to ad-studio storage, probe exact MP3 duration, and update shot duration_sec
 * to roundHalfUp(mp3DurationSec + 1s).
 */
export async function generateShotVoiceovers(input: {
  allShotsOrdered: AdShotRow[]
  targetShotIds: Set<string>
  voiceId: string
  language: string
  creativeStyle?: string
  userId: string
  projectId: string
}): Promise<void> {
  const admin = createAdminClient()

  const targets = input.allShotsOrdered.filter((s) =>
    input.targetShotIds.has(s.id),
  )
  if (targets.length === 0) return

  // Build neighbor context map across ALL ordered shots that have non-empty spoken text
  const spokenIndexById = new Map<string, number>()
  const spokenShots: AdShotRow[] = []
  for (const shot of input.allShotsOrdered) {
    if (stripElevenLabsAudioTags(shot.voiceover_text || "").length > 0) {
      spokenIndexById.set(shot.id, spokenShots.length)
      spokenShots.push(shot)
    }
  }

  await Promise.all(
    targets.map(async (shot) => {
      const rawText = (shot.voiceover_text || "").trim()
      const spokenClean = stripElevenLabsAudioTags(rawText)

      if (!spokenClean) {
        await admin
          .from("ad_shots")
          .update({
            voiceover_path: null,
            voiceover_status: "ready",
            voiceover_error: null,
            voiceover_duration_sec: null,
          })
          .eq("id", shot.id)
        return
      }

      await admin
        .from("ad_shots")
        .update({
          voiceover_status: "generating",
          voiceover_error: null,
        })
        .eq("id", shot.id)

      try {
        const spokenIdx = spokenIndexById.get(shot.id)
        const prevShot =
          spokenIdx != null && spokenIdx > 0
            ? spokenShots[spokenIdx - 1]
            : undefined
        const nextShot =
          spokenIdx != null && spokenIdx < spokenShots.length - 1
            ? spokenShots[spokenIdx + 1]
            : undefined

        const mp3Buffer = await generateDialogueBuffer({
          voiceId: input.voiceId,
          text: rawText,
          language: input.language,
          creativeStyle: input.creativeStyle,
          previousText: dialogueNeighborText(
            prevShot?.voiceover_text,
            "previous",
          ),
          futureText: dialogueNeighborText(nextShot?.voiceover_text, "future"),
        })

        const version = (shot.version ?? 1) + (shot.voiceover_path ? 1 : 0)
        const storagePath = `${input.userId}/${input.projectId}/voiceovers/${shot.id}-v${version}.mp3`
        await uploadAdFile({
          path: storagePath,
          bytes: mp3Buffer,
          contentType: "audio/mpeg",
        })

        const probedSec = probeAudioDurationSeconds(mp3Buffer)
        const nextDurationSec =
          probedSec && probedSec > 0
            ? shotDurationFromVoiceover(probedSec)
            : shot.duration_sec

        await admin
          .from("ad_shots")
          .update({
            voiceover_path: storagePath,
            voiceover_status: "ready",
            voiceover_error: null,
            voiceover_duration_sec: probedSec,
            duration_sec: nextDurationSec,
          })
          .eq("id", shot.id)
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Voiceover generation failed"
        await admin
          .from("ad_shots")
          .update({
            voiceover_status: "failed",
            voiceover_error: msg,
          })
          .eq("id", shot.id)
      }
    }),
  )
}
