import {
  AD_OMNI_MAX_REF_IMAGES,
  AD_SHOT_MAX_SEC,
  AD_SHOT_MIN_SEC,
  type AdAspectRatio,
  type AdOmniMode,
  type AdResolution,
} from "@/lib/ads/constants"
import type { SoundBible } from "@/lib/ads/schemas"
import { downloadAdFileBytes, uploadAdFile } from "@/services/ads/storage"
import { getGeminiApiKey } from "@/services/gemini/apiKey"
import { createAdminClient } from "@/services/supabase/admin"

export const AD_GEMINI_OMNI_MODEL = "gemini-omni-1.2-flash"
const INTERACTIONS_URL =
  "https://generativelanguage.googleapis.com/v1beta/interactions"
const MAX_REFERENCE_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_CLIP_BYTES = 80 * 1024 * 1024

export type AdOmniClipStatus = "processing" | "succeeded" | "failed" | "canceled"

export interface AdOmniClipState {
  status: AdOmniClipStatus
  outputUrl: string | null
  outputBase64: string | null
  error: string | null
}

interface InteractionFailure {
  message?: string
  code?: string | number
}

interface InteractionResponse {
  id?: string
  status?: string
  error?: InteractionFailure
  errors?: InteractionFailure[]
  steps?: Array<{
    content?: Array<{
      type?: string
      uri?: string
      data?: string
    }>
  }>
}

export function getAdGeminiWebhookUrl(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "")
  if (!base) {
    throw new Error(
      "NEXT_PUBLIC_APP_URL is not configured. Set it to your public origin so Google can call /api/webhooks/ads-gemini.",
    )
  }
  return `${base}/api/webhooks/ads-gemini`
}

function clampDuration(seconds: number, _mode: AdOmniMode): number {
  const max = AD_SHOT_MAX_SEC
  const rounded = Math.round(seconds)
  if (!Number.isFinite(rounded)) return 5
  return Math.min(max, Math.max(AD_SHOT_MIN_SEC, rounded))
}

function toStatus(raw: string | undefined): AdOmniClipStatus {
  const status = (raw || "").toLowerCase()
  if (status === "completed" || status === "succeeded") return "succeeded"
  if (status === "failed") return "failed"
  if (status === "cancelled" || status === "canceled") return "canceled"
  return "processing"
}

function readFailure(data: InteractionResponse): string | null {
  const items = data.errors?.length ? data.errors : data.error ? [data.error] : []
  for (const item of items) {
    const message = item.message?.trim() || ""
    const code = item.code == null ? "" : String(item.code).trim()
    if (message && code && !message.includes(code)) return `${code}: ${message}`
    if (message || code) return message || code
  }
  return null
}

function readVideo(data: InteractionResponse): {
  uri: string | null
  data: string | null
} {
  for (const step of data.steps ?? []) {
    for (const part of step.content ?? []) {
      if (part.type !== "video") continue
      const uri = part.uri?.trim() || null
      const inline = part.data?.trim() || null
      if (uri || inline) return { uri, data: inline }
    }
  }
  return { uri: null, data: null }
}

function buildAudioBlock(input: {
  audioDirection: string
  soundBible: SoundBible
  durationSec: number
}): string {
  const lines = [
    "NATIVE AUDIO (STRICT FOLEY-ONLY — ZERO VOICE & ZERO MUSIC):",
    "- ABSOLUTELY NO VOICE, NO VOICEOVER, NO NARRATOR, NO SPEECH, NO DIALOGUE, NO TALKING, NO VOCALS, NO WHISPERING, NO SINGING, NO HUMMING — voiceover is generated separately with ElevenLabs and mixed later. Characters on screen must NOT speak or move lips as if talking.",
    "- ABSOLUTELY NO BACKGROUND MUSIC, NO MELODY, NO BEAT, NO INSTRUMENTS, NO SOUNDTRACK, NO JINGLE — music is mixed separately later.",
    "- Generate ONLY realistic diegetic physical foley strictly caused by on-screen motion plus subtle natural room/environment tone.",
    input.soundBible.ambientSfxStyle
      ? `- Foley style: ${input.soundBible.ambientSfxStyle}.`
      : "",
    input.audioDirection.trim()
      ? `- Physical action foley for this ${input.durationSec}s clip: ${input.audioDirection.trim()}`
      : `- Pure diegetic physical foley and subtle ambient tone ONLY for this ${input.durationSec}s clip.`,
  ]
  return lines.filter(Boolean).join("\n")
}

function buildOmniPrompt(input: {
  videoPrompt: string
  cameraMovement: string
  audioDirection: string
  soundBible: SoundBible
  mode: AdOmniMode
  isBrandingScene?: boolean
  includeProduct?: boolean
  imageCount: number
  referenceLabels?: string[]
  durationSec: number
}): string {
  if (input.isBrandingScene) {
    return [
      input.videoPrompt.trim(),
      "BRANDING END-CARD LOCKUP LAWS (STRICT):",
      "- The attached image is the locked opening frame. Camera is strictly LOCKED OFF: do NOT zoom, push in, orbit, dolly, pan, or scale anything.",
      "- Move ONLY the background light already described (a wide subtle brand-colored light band crossing the material field, or 2-3 soft off-screen light beams sweeping smoothly across the background so the closing frame reads subtly different from Frame 0).",
      "- Keep the centered brand logo and short slogan strictly FIXED flat artwork identical to Frame 0: same position, size, shapes, colors, and letterforms. No light beam washes over or warps them. No people, no hands, no visible lamps, no cuts.",
      buildAudioBlock({
        audioDirection: input.audioDirection,
        soundBible: input.soundBible,
        durationSec: input.durationSec,
      }),
    ]
      .filter(Boolean)
      .join("\n\n")
  }

  const baseMotion = [
    input.videoPrompt.trim(),
    input.cameraMovement.trim()
      ? `Camera trajectory (${input.durationSec}s): ${input.cameraMovement.trim()}`
      : "",
  ]
    .filter(Boolean)
    .join("\n")

  const hasTimecodes = /\[\s*\d+\s*[-–]\s*\d+\s*s\s*\]/i.test(baseMotion)
  const hasKineticSpeedFX =
    /\b(bullet[- ]?time|time[- ]?freeze|frozen\s+mid|speed[- ]?ramp|slow[- ]?mo(?:tion)?|ralenti|îngheață|ingheata|fpv|360[\s°-]*degree|360°|dolly[- ]?zoom|vertigo|crash[- ]?zoom|top[- ]?down\s+(?:descent|rise|dive)|god'?s[- ]?eye)\b/i.test(
      baseMotion,
    )
  const pacingClause = hasTimecodes
    ? `Follow the exact timecode beats across the full ${input.durationSec}s clip smoothly with natural physical speed.`
    : hasKineticSpeedFX
      ? `Execute this as one continuous unbroken ${input.durationSec}s shot, honoring the exact camera trajectory, speed ramp, time-freeze, orbit, or aerial velocity described while keeping subject geometry, faces, and product label rock-solid with zero unexpected cuts.`
      : `Execute this as one unbroken ${input.durationSec}s shot at natural real-world speed (no rush, no artificial slow-motion drift, no unexpected cuts).`

  let imageRoleClause = ""
  if (input.mode === "first_frame") {
    imageRoleClause = input.includeProduct
      ? "The attached image is the locked Frame 0. Start on that exact image and animate forward continuously while keeping the exact product shape, colors, and label intact."
      : "The attached image is the locked Frame 0. Start on that exact image and animate forward continuously while preserving the exact environment, lighting, and subject identity."
  } else if (input.imageCount > 0) {
    const labeledRoles = Array.from({ length: input.imageCount }, (_, idx) => {
      const desc = input.referenceLabels?.[idx]?.trim()
      return desc ? `Picture ${idx + 1}: ${desc}` : `Picture ${idx + 1}`
    }).join("; ")
    imageRoleClause = `Visual references (identity, decor, and product ingredients — NOT frozen starting frames): ${labeledRoles}. Compose and film the action from scratch inside this exact setting while keeping faces, wardrobe, environment, and product faithful.`
  }

  return [
    baseMotion,
    pacingClause,
    imageRoleClause,
    "Do not invent extra logos, watermarks, or garbled on-screen text.",
    buildAudioBlock({
      audioDirection: input.audioDirection,
      soundBible: input.soundBible,
      durationSec: input.durationSec,
    }),
  ]
    .filter(Boolean)
    .join("\n\n")
}

export async function startAdGeminiOmniTask(request: {
  mode: AdOmniMode
  isBrandingScene?: boolean
  includeProduct?: boolean
  videoPrompt: string
  cameraMovement: string
  audioDirection: string
  soundBible: SoundBible
  startFramePath: string | null
  endFramePath: string | null
  extraRefPaths: string[]
  referenceLabels?: string[]
  aspectRatio: AdAspectRatio
  resolution: AdResolution
  durationSec: number
  seed?: number | null
}): Promise<{ providerTaskId: string }> {
  const durationSec = clampDuration(request.durationSec, request.mode)

  let orderedPaths: string[] = []
  let orderedLabels: string[] | undefined
  if (request.mode === "first_frame") {
    if (!request.startFramePath) {
      throw new Error("Start frame image is required for first_frame mode.")
    }
    orderedPaths = [request.startFramePath]
  } else {
    const seen = new Set<string>()
    const pairs: Array<{ path: string; label: string }> = []
    request.extraRefPaths.forEach((p, idx) => {
      if (!p || seen.has(p)) return
      seen.add(p)
      pairs.push({
        path: p,
        label: request.referenceLabels?.[idx] || `visual reference ${idx + 1}`,
      })
    })
    const capped = pairs.slice(0, AD_OMNI_MAX_REF_IMAGES)
    orderedPaths = capped.map((item) => item.path)
    orderedLabels = capped.map((item) => item.label)
  }

  const images = await Promise.all(
    orderedPaths.map(async (path) => {
      const file = await downloadAdFileBytes(path)
      if (!file.bytes.length || file.bytes.length > MAX_REFERENCE_IMAGE_BYTES) {
        throw new Error(
          `Reference image ${path} exceeds Gemini Omni 8 MB limit.`,
        )
      }
      return file
    }),
  )

  const imageParts = images.map((img) => ({
    type: "image",
    data: img.bytes.toString("base64"),
    mime_type: img.mimeType,
  }))

  const textPart = {
    type: "text",
    text: buildOmniPrompt({
      videoPrompt: request.videoPrompt,
      cameraMovement: request.cameraMovement,
      audioDirection: request.audioDirection,
      soundBible: request.soundBible,
      mode: request.mode,
      isBrandingScene: request.isBrandingScene,
      includeProduct: request.includeProduct,
      imageCount: images.length,
      referenceLabels: orderedLabels,
      durationSec,
    }),
  }

  const explicitTask =
    request.mode === "first_frame"
      ? "image_to_video"
      : images.length > 0
        ? "reference_to_video"
        : "text_to_video"

  const generationConfig: Record<string, unknown> = {}
  if (explicitTask) {
    generationConfig.video_config = { task: explicitTask }
  }
  if (typeof request.seed === "number" && Number.isInteger(request.seed)) {
    generationConfig.seed = request.seed
  }

  const webhookUrl = getAdGeminiWebhookUrl()

  const body = {
    model: AD_GEMINI_OMNI_MODEL,
    background: true,
    input:
      request.mode === "reference"
        ? [textPart, ...imageParts]
        : [...imageParts, textPart],
    ...(Object.keys(generationConfig).length > 0
      ? { generation_config: generationConfig }
      : {}),
    response_format: {
      type: "video",
      aspect_ratio: request.aspectRatio,
      resolution: request.resolution,
      duration: `${durationSec}s`,
      delivery: "uri",
    },
    webhook_config: { uris: [webhookUrl] },
  }

  const response = await fetch(INTERACTIONS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": getGeminiApiKey(),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })

  const data = (await response.json()) as InteractionResponse
  if (!response.ok || !data.id) {
    throw new Error(
      readFailure(data) ||
        `Gemini Omni 1.2 rejected the shot (${response.status}).`,
    )
  }

  return { providerTaskId: data.id }
}

export async function getAdGeminiOmniTask(
  providerTaskId: string,
): Promise<AdOmniClipState> {
  const response = await fetch(
    `${INTERACTIONS_URL}/${encodeURIComponent(providerTaskId)}`,
    {
      headers: { "x-goog-api-key": getGeminiApiKey() },
      signal: AbortSignal.timeout(20_000),
    },
  )
  const data = (await response.json()) as InteractionResponse
  if (!response.ok) {
    throw new Error(
      readFailure(data) ||
        `Gemini Omni status check failed (${response.status}).`,
    )
  }

  const status = toStatus(data.status)
  const error = readFailure(data)
  if (status !== "succeeded") {
    return { status, outputUrl: null, outputBase64: null, error }
  }
  const video = readVideo(data)
  if (!video.uri && !video.data) {
    return {
      status: "failed",
      outputUrl: null,
      outputBase64: null,
      error: "Gemini Omni completed without returning video output.",
    }
  }
  return {
    status: "succeeded",
    outputUrl: video.uri,
    outputBase64: video.data,
    error: null,
  }
}

async function downloadOmniVideoBytes(source: {
  outputUrl: string | null
  outputBase64: string | null
}): Promise<{ bytes: Buffer; mimeType: string }> {
  if (source.outputBase64?.trim()) {
    const bytes = Buffer.from(source.outputBase64.trim(), "base64")
    if (!bytes.length || bytes.length > MAX_CLIP_BYTES) {
      throw new Error(`Downloaded Omni clip has invalid size (${bytes.length}).`)
    }
    return { bytes, mimeType: "video/mp4" }
  }

  const url = source.outputUrl?.trim()
  if (!url) {
    throw new Error("Gemini Omni succeeded without a video URL.")
  }

  const headers: Record<string, string> = {}
  try {
    if (new URL(url).hostname === "generativelanguage.googleapis.com") {
      headers["x-goog-api-key"] = getGeminiApiKey()
    }
  } catch {
    // ignore URL parse error
  }

  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) {
    throw new Error(`Could not download Omni clip (${res.status}).`)
  }
  const bytes = Buffer.from(await res.arrayBuffer())
  if (!bytes.length || bytes.length > MAX_CLIP_BYTES) {
    throw new Error(`Downloaded Omni clip has invalid size (${bytes.length}).`)
  }
  const mime = res.headers.get("content-type")?.split(";")[0]?.trim()
  return {
    bytes,
    mimeType: mime?.startsWith("video/") ? mime : "video/mp4",
  }
}

export async function applyAdOmniOutcome(input: {
  shotId: string
  projectId: string
  userId: string
  version: number
  state: AdOmniClipState
}): Promise<"succeeded" | "failed" | "processing" | "ignored"> {
  if (input.state.status === "processing") {
    return "processing"
  }

  const admin = createAdminClient()

  if (input.state.status === "succeeded") {
    const clip = await downloadOmniVideoBytes({
      outputUrl: input.state.outputUrl,
      outputBase64: input.state.outputBase64,
    })

    const videoPath = `${input.userId}/${input.projectId}/clips/${input.shotId}-v${input.version}.mp4`
    await uploadAdFile({
      path: videoPath,
      bytes: clip.bytes,
      contentType: clip.mimeType,
    })

    const { data: updated, error } = await admin
      .from("ad_shots")
      .update({
        video_status: "succeeded",
        video_path: videoPath,
        video_error: null,
      })
      .eq("id", input.shotId)
      .in("video_status", ["queued", "processing"])
      .select("id")

    if (error) throw new Error(error.message)
    return updated && updated.length > 0 ? "succeeded" : "ignored"
  }

  const { data: updated, error } = await admin
    .from("ad_shots")
    .update({
      video_status: "failed",
      video_error: input.state.error?.trim() || "Gemini Omni generation failed",
    })
    .eq("id", input.shotId)
    .in("video_status", ["queued", "processing"])
    .select("id")

  if (error) throw new Error(error.message)
  return updated && updated.length > 0 ? "failed" : "ignored"
}
