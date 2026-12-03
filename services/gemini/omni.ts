/**
 * Gemini Omni 1.2 Flash image-to-video via the Interactions API.
 * `background` plus `webhook_config` returns immediately; the clip arrives on
 * `/api/webhooks/gemini`. Status reads the same interaction if that POST is lost.
 */

import {
  GEMINI_OMNI_INTERPOLATION_MAX_SECONDS,
  GEMINI_OMNI_MAX_REFERENCE_IMAGES,
  type GeminiImageMode,
} from "@/lib/seedance/constants"
import { getGeminiApiKey } from "@/services/gemini/apiKey"

export const GEMINI_OMNI_MODEL = "gemini-omni-1.2-flash"
export const GEMINI_OMNI_MIN_SECONDS = 3
export const GEMINI_OMNI_MAX_SECONDS = 15
const MAX_REFERENCE_IMAGE_BYTES = 8 * 1024 * 1024

const INTERACTIONS_URL =
  "https://generativelanguage.googleapis.com/v1beta/interactions"
const MAX_CLIP_BYTES = 50 * 1024 * 1024

export type GeminiClipStatus = "processing" | "succeeded" | "failed" | "canceled"

export interface GeminiClipState {
  status: GeminiClipStatus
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

export function clampGeminiOmniSeconds(seconds: number): number {
  const ceiled = Math.ceil(seconds)
  if (!Number.isFinite(ceiled)) return 5
  return Math.min(
    GEMINI_OMNI_MAX_SECONDS,
    Math.max(GEMINI_OMNI_MIN_SECONDS, ceiled),
  )
}

export function getGeminiWebhookUrl(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "")
  if (!base) {
    throw new Error(
      "NEXT_PUBLIC_APP_URL is not configured. Set it to your public origin so Google can call the webhook.",
    )
  }
  return `${base}/api/webhooks/gemini`
}

function toOmniAspect(ratio: string): "9:16" | "16:9" {
  if (ratio === "9:16" || ratio === "16:9") return ratio
  throw new Error("Gemini Omni only renders 9:16 and 16:9 video.")
}

function toStatus(raw: string | undefined): GeminiClipStatus {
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

function buildGeminiPrompt(
  prompt: string,
  imageMode: GeminiImageMode,
  imageCount: number,
): string {
  const text = prompt.trim()
  if (imageMode === "first_frame") {
    return [
      text,
      "The attached image is the locked opening frame. Start the video on that exact image and animate forward from it.",
    ].join("\n\n")
  }
  if (imageMode === "first_last") {
    return [
      text,
      "The first attached image is the locked opening frame. The second attached image is the locked ending frame. Animate a continuous transition from the opening frame to the ending frame.",
    ].join("\n\n")
  }

  let rewritten = text
  if (imageCount > 0) {
    rewritten = rewritten.replace(/@Image(\d+)/gi, (_, raw: string) => {
      const index = Number(raw)
      if (!Number.isInteger(index) || index < 1 || index > imageCount) {
        return "the reference image"
      }
      return `reference image ${index}`
    })
  }
  if (imageCount === 0) return rewritten

  const labels = Array.from(
    { length: imageCount },
    (_, index) => `reference image ${index + 1}`,
  ).join(", ")
  return [
    rewritten,
    `The attached images, in order, are ${labels}. Use them as identity and product references. Match people, products, and branding. Invent the camera and motion around them.`,
  ].join("\n\n")
}

function sniffImageMime(bytes: Buffer, header: string): string {
  const type = header.toLowerCase()
  const isPng =
    type.includes("png") ||
    (bytes.length >= 4 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47)
  if (isPng) return "image/png"

  const isWebp =
    type.includes("webp") ||
    (bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP")
  if (isWebp) return "image/webp"

  const isJpeg =
    type.includes("jpeg") ||
    type.includes("jpg") ||
    (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
  if (isJpeg) return "image/jpeg"

  throw new Error("Gemini Omni accepts JPEG, PNG, or WebP reference images.")
}

async function fetchReferenceImage(
  url: string,
): Promise<{ bytes: Buffer; mimeType: string }> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) {
    throw new Error(`Could not download a reference image (${response.status}).`)
  }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length || bytes.length > MAX_REFERENCE_IMAGE_BYTES) {
    throw new Error(
      `A reference image is ${bytes.length} bytes. Gemini Omni accepts images up to 8 MB.`,
    )
  }
  return {
    bytes,
    mimeType: sniffImageMime(bytes, response.headers.get("content-type") || ""),
  }
}

function stateFromInteraction(data: InteractionResponse): GeminiClipState {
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
      error: "Gemini Omni completed without a video.",
    }
  }
  return {
    status: "succeeded",
    outputUrl: video.uri,
    outputBase64: video.data,
    error: null,
  }
}

export async function startGeminiOmniTask(request: {
  prompt: string
  imageUrls: string[]
  imageMode: GeminiImageMode
  aspectRatio: "9:16" | "16:9"
  durationSeconds: number
}): Promise<{ providerTaskId: string }> {
  const imageUrls = request.imageUrls.map((url) => url.trim()).filter(Boolean)
  if (request.imageMode === "first_frame" && imageUrls.length !== 1) {
    throw new Error("Gemini Omni first frame needs exactly one image.")
  }
  if (request.imageMode === "first_last" && imageUrls.length !== 2) {
    throw new Error("Gemini Omni needs both a first frame and a last frame.")
  }
  if (
    request.imageMode === "reference" &&
    imageUrls.length > GEMINI_OMNI_MAX_REFERENCE_IMAGES
  ) {
    throw new Error(
      `Gemini Omni accepts at most ${GEMINI_OMNI_MAX_REFERENCE_IMAGES} reference images.`,
    )
  }

  const webhookUrl = getGeminiWebhookUrl()
  const images = await Promise.all(imageUrls.map(fetchReferenceImage))
  const maxSeconds =
    request.imageMode === "first_last"
      ? GEMINI_OMNI_INTERPOLATION_MAX_SECONDS
      : GEMINI_OMNI_MAX_SECONDS
  const seconds = Math.min(maxSeconds, clampGeminiOmniSeconds(request.durationSeconds))
  const imageParts = images.map((image) => ({
    type: "image",
    data: image.bytes.toString("base64"),
    mime_type: image.mimeType,
  }))
  const textPart = {
    type: "text",
    text: buildGeminiPrompt(request.prompt, request.imageMode, images.length),
  }
  const task =
    request.imageMode === "first_frame"
      ? "image_to_video"
      : request.imageMode === "reference" && images.length > 0
        ? "reference_to_video"
        : request.imageMode === "reference"
          ? "text_to_video"
          : null
  const body = {
    model: GEMINI_OMNI_MODEL,
    background: true,
    input:
      request.imageMode === "reference"
        ? [textPart, ...imageParts]
        : [...imageParts, textPart],
    ...(task
      ? { generation_config: { video_config: { task } } }
      : {}),
    response_format: {
      type: "video",
      aspect_ratio: toOmniAspect(request.aspectRatio),
      resolution: "720p",
      duration: `${seconds}s`,
      delivery: "uri",
    },
    webhook_config: { uris: [webhookUrl] },
  }

  let response: Response
  try {
    response = await fetch(INTERACTIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": getGeminiApiKey(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    })
  } catch (err) {
    throw new Error("Could not reach Gemini to start video generation.", {
      cause: err,
    })
  }

  const data = (await response.json()) as InteractionResponse
  if (!response.ok || !data.id) {
    throw new Error(
      data.error?.message ||
        `Gemini Omni did not accept the video (${response.status}).`,
    )
  }

  return { providerTaskId: data.id }
}

export async function getGeminiOmniTask(
  providerTaskId: string,
): Promise<GeminiClipState> {
  const response = await fetch(
    `${INTERACTIONS_URL}/${encodeURIComponent(providerTaskId)}`,
    { headers: { "x-goog-api-key": getGeminiApiKey() } },
  )
  const data = (await response.json()) as InteractionResponse
  if (!response.ok) {
    throw new Error(
      data.error?.message ||
        `Gemini Omni status failed with status ${response.status}`,
    )
  }
  return stateFromInteraction(data)
}

function isGeminiFileUrl(url: string): boolean {
  try {
    return new URL(url).hostname === "generativelanguage.googleapis.com"
  } catch {
    return false
  }
}

export async function downloadGeminiClip(source: {
  outputUrl: string | null
  outputBase64: string | null
}): Promise<{ bytes: Buffer; mimeType: string }> {
  const inline = source.outputBase64?.trim() || ""
  if (inline) {
    const bytes = Buffer.from(inline, "base64")
    if (!bytes.length || bytes.length > MAX_CLIP_BYTES) {
      throw new Error(`Gemini clip is ${bytes.length} bytes.`)
    }
    return { bytes, mimeType: "video/mp4" }
  }

  const url = source.outputUrl?.trim() || ""
  if (!url) {
    throw new Error("Gemini Omni finished without a video.")
  }

  const headers: Record<string, string> = {}
  if (isGeminiFileUrl(url)) {
    headers["x-goog-api-key"] = getGeminiApiKey()
  }
  const response = await fetch(url, { headers })
  if (!response.ok) {
    throw new Error(`Could not download the Gemini clip (${response.status}).`)
  }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length || bytes.length > MAX_CLIP_BYTES) {
    throw new Error(`Gemini clip is ${bytes.length} bytes.`)
  }
  const mime = response.headers.get("content-type")?.split(";")[0]?.trim()
  return {
    bytes,
    mimeType: mime?.startsWith("video/") ? mime : "video/mp4",
  }
}
