import { randomBytes } from "node:crypto"

import {
  AD_END_CARD_DURATION_SEC,
  AD_JSON2VIDEO_TRANSITION_STYLES,
  AD_SOUNDTRACK_VOLUME_PERCENT,
  type AdAspectRatio,
  type AdLogoPosition,
} from "@/lib/ads/constants"
import type { AdSettings, BrandBrief } from "@/lib/ads/schemas"
import type { AdRenderJobRow, AdShotRow } from "@/lib/ads/types"
import { signAdPath, uploadAdFile } from "@/services/ads/storage"
import { createAdminClient } from "@/services/supabase/admin"

const JSON2VIDEO_MOVIES_URL = "https://api.json2video.com/v2/movies"
const MAX_RENDERED_MP4_BYTES = 100 * 1024 * 1024

export function getJson2VideoApiKey(): string {
  const key = process.env.JSON2VIDEO_API_KEY?.trim()
  if (!key) {
    throw new Error(
      "JSON2VIDEO_API_KEY is not configured. Add it to your environment variables to render final ads.",
    )
  }
  return key
}

export function generateRenderWebhookToken(): string {
  return randomBytes(24).toString("hex")
}

function getRenderWebhookUrl(jobId: string, token: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "")
  if (!base) {
    throw new Error(
      "NEXT_PUBLIC_APP_URL is not configured. Required for JSON2Video render webhooks.",
    )
  }
  return `${base}/api/webhooks/ads-render?jobId=${encodeURIComponent(jobId)}&token=${encodeURIComponent(token)}`
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function dimensionsForAspect(aspect: AdAspectRatio): {
  width: number
  height: number
} {
  return aspect === "16:9"
    ? { width: 1920, height: 1080 }
    : { width: 1080, height: 1920 }
}

function logoOverlayCoords(
  position: AdLogoPosition,
  aspect: AdAspectRatio,
): { x: number; y: number; width: number } | null {
  if (position === "none") return null
  const { width, height } = dimensionsForAspect(aspect)
  const logoWidth = aspect === "9:16" ? 160 : 180
  const marginX = aspect === "9:16" ? 56 : 72
  const topY = aspect === "9:16" ? 150 : 56
  const bottomY = aspect === "9:16" ? height - 340 : height - 150

  if (position === "top-left") return { x: marginX, y: topY, width: logoWidth }
  if (position === "bottom-right") {
    return { x: width - logoWidth - marginX, y: bottomY, width: logoWidth }
  }
  return { x: width - logoWidth - marginX, y: topY, width: logoWidth }
}

function buildEndCardHtml(input: {
  brandBrief: BrandBrief
  settings: AdSettings
  logoUrl: string | null
  aspectRatio: AdAspectRatio
}): string {
  const bg = input.brandBrief.primaryColor || "#111827"
  const accent = input.brandBrief.accentColor || "#f59e0b"
  const brandName = escapeHtml(input.brandBrief.brandName || "Brand")
  const productName = escapeHtml(input.brandBrief.productName || "")
  const offer = escapeHtml(
    input.settings.offerText.trim() || input.brandBrief.priceText.trim(),
  )
  const cta = escapeHtml(input.settings.ctaText.trim() || "Discover now")
  const website = escapeHtml(input.brandBrief.websiteDisplay.trim())
  const isVertical = input.aspectRatio === "9:16"

  const logoMarkup = input.logoUrl
    ? `<img src="${escapeHtml(input.logoUrl)}" alt="${brandName}" style="max-height:${isVertical ? "140px" : "110px"};max-width:65%;object-fit:contain;margin-bottom:32px;" />`
    : `<div style="font-size:${isVertical ? "64px" : "56px"};font-weight:800;letter-spacing:-0.03em;margin-bottom:24px;">${brandName}</div>`

  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;width:100vw;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${escapeHtml(bg)};color:#ffffff;font-family:Inter,system-ui,-apple-system,sans-serif;text-align:center;box-sizing:border-box;padding:${isVertical ? "120px 80px" : "72px 140px"};">
    ${logoMarkup}
    ${productName ? `<div style="font-size:${isVertical ? "52px" : "48px"};font-weight:700;line-height:1.15;max-width:920px;margin-bottom:24px;">${productName}</div>` : ""}
    ${offer ? `<div style="font-size:${isVertical ? "40px" : "36px"};font-weight:600;color:${escapeHtml(accent)};margin-bottom:36px;">${offer}</div>` : ""}
    <div style="display:inline-block;background:${escapeHtml(accent)};color:#111827;font-size:${isVertical ? "36px" : "32px"};font-weight:800;padding:${isVertical ? "24px 56px" : "20px 48px"};border-radius:999px;letter-spacing:-0.01em;">
      ${cta}
    </div>
    ${website ? `<div style="margin-top:32px;font-size:${isVertical ? "28px" : "24px"};opacity:0.8;">${website}</div>` : ""}
  </body>
</html>`
}

export async function buildJson2VideoManifest(input: {
  renderJobId: string
  webhookToken: string
  brandBrief: BrandBrief
  settings: AdSettings
  shots: AdShotRow[]
  brandingSceneIds?: Set<string>
  logoPath: string | null
  soundtrackPath?: string | null
  soundtrackDurationSec?: number | null
  soundtrackStartSec?: number | null
  soundtrackVolume?: number | null
}): Promise<Record<string, unknown>> {
  const { width, height } = dimensionsForAspect(input.settings.aspectRatio)
  const logoUrl = input.logoPath
    ? await signAdPath(input.logoPath, 60 * 60 * 6)
    : null
  const logoPos = logoOverlayCoords(
    input.settings.logoPosition,
    input.settings.aspectRatio,
  )
  const brandingSceneIds = input.brandingSceneIds ?? new Set<string>()
  const hasBrandingVideoScene = input.shots.some((shot) =>
    brandingSceneIds.has(shot.scene_id),
  )

  const scenes: Array<Record<string, unknown>> = []

  const voiceVolume = Number.isFinite(Number(input.settings.voiceVolume))
    ? Math.min(1, Math.max(0, Number(input.settings.voiceVolume) / 100))
    : 1

  for (let idx = 0; idx < input.shots.length; idx++) {
    const shot = input.shots[idx]
    if (!shot.video_path) {
      throw new Error(`Shot ${shot.id} does not have a generated video yet.`)
    }
    const [videoUrl, voiceoverUrl] = await Promise.all([
      signAdPath(shot.video_path, 60 * 60 * 6),
      shot.voiceover_path
        ? signAdPath(shot.voiceover_path, 60 * 60 * 6)
        : Promise.resolve(null),
    ])
    if (!videoUrl) {
      throw new Error(`Could not sign video URL for shot ${shot.id}.`)
    }
    const isBrandingShot = brandingSceneIds.has(shot.scene_id)

    const elements: Array<Record<string, unknown>> = [
      {
        type: "video",
        src: videoUrl,
        resize: "cover",
        volume: Number.isFinite(Number(shot.audio_volume))
          ? Math.max(0, Math.min(10, Number(shot.audio_volume)))
          : 1,
      },
    ]

    if (voiceoverUrl) {
      elements.push({
        type: "audio",
        src: voiceoverUrl,
        start: 0.2,
        volume: voiceVolume,
      })
    }

    if (logoUrl && logoPos && !isBrandingShot) {
      elements.push({
        type: "image",
        src: logoUrl,
        position: "custom",
        x: logoPos.x,
        y: logoPos.y,
        width: logoPos.width,
        height: -1,
        duration: -2,
      })
    }

    if (shot.overlay_text.trim() && !isBrandingShot) {
      const isVertical = input.settings.aspectRatio === "9:16"
      elements.push({
        type: "text",
        text: shot.overlay_text.trim(),
        style: "001",
        position: "custom",
        x: isVertical ? 80 : 120,
        y: isVertical ? 320 : height - 240,
        width: isVertical ? width - 160 : width - 240,
        "fade-in": 0.25,
        "fade-out": 0.25,
        settings: {
          "font-family": "Inter",
          "font-weight": "700",
          "font-size": isVertical ? "56px" : "48px",
          "font-color": "#FFFFFF",
          "text-align": "center",
          shadow: 3,
        },
      })
    }

    const rawTransition = String(shot.transition_style || "fade")
      .trim()
      .toLowerCase()
    const validXfadeStyle =
      rawTransition !== "cut" &&
      (AD_JSON2VIDEO_TRANSITION_STYLES as readonly string[]).includes(
        rawTransition,
      )
        ? rawTransition
        : null
    const rawTransDur = Number(shot.transition_duration_sec ?? 0.35)
    const transitionDuration = Number.isFinite(rawTransDur)
      ? Math.round(Math.min(0.8, Math.max(0.2, rawTransDur)) * 100) / 100
      : 0.35

    scenes.push({
      comment: isBrandingShot
        ? `Branding End Card (${shot.duration_sec}s)`
        : `Shot ${shot.order_index + 1} (${shot.duration_sec}s)`,
      ...(idx > 0 && validXfadeStyle
        ? {
            transition: {
              type: "xfade",
              style: validXfadeStyle,
              duration: transitionDuration,
            },
          }
        : {}),
      elements,
    })
  }

  // Fallback HTML end-card only for legacy projects without a generated branding video scene
  if (input.settings.enableEndCard && !hasBrandingVideoScene) {
    scenes.push({
      comment: "Brand End Card",
      duration: AD_END_CARD_DURATION_SEC,
      "background-color": input.brandBrief.primaryColor || "#111827",
      ...(scenes.length > 0
        ? { transition: { type: "xfade", style: "fade", duration: 0.35 } }
        : {}),
      elements: [
        {
          type: "html",
          html: buildEndCardHtml({
            brandBrief: input.brandBrief,
            settings: input.settings,
            logoUrl,
            aspectRatio: input.settings.aspectRatio,
          }),
          duration: AD_END_CARD_DURATION_SEC,
          "fade-in": 0.25,
        },
      ],
    })
  }

  const movieElements: Array<Record<string, unknown>> = []

  if (input.soundtrackPath) {
    const soundtrackUrl = await signAdPath(input.soundtrackPath, 60 * 60 * 6)
    if (soundtrackUrl) {
      const playDuration = Number(input.soundtrackDurationSec)
      const startSec = Number(input.soundtrackStartSec)
      const volumePercent = Number(input.soundtrackVolume)
      const volume = Number.isFinite(volumePercent)
        ? Math.min(1, Math.max(0, volumePercent / 100))
        : AD_SOUNDTRACK_VOLUME_PERCENT / 100
      const duration =
        Number.isFinite(playDuration) && playDuration > 0
          ? Math.round(playDuration * 10) / 10
          : -2
      const seek =
        Number.isFinite(startSec) && startSec > 0
          ? Math.round(startSec * 10) / 10
          : 0
      const fadeOut =
        duration > 0 ? Math.min(1.2, Math.max(0.3, duration / 4)) : 1.2
      movieElements.push({
        type: "audio",
        src: soundtrackUrl,
        volume,
        duration,
        ...(seek > 0 ? { seek } : {}),
        "fade-in": Math.min(0.4, fadeOut),
        "fade-out": fadeOut,
      })
    }
  }

  if (input.settings.enableSubtitles) {
    const isVertical = input.settings.aspectRatio === "9:16"
    movieElements.push({
      type: "subtitles",
      model: "default",
      language: input.settings.language || "auto",
      settings: {
        style: "classic",
        "font-family": "Inter",
        "font-size": isVertical ? 48 : 42,
        "word-color": input.brandBrief.accentColor || "#f59e0b",
        "line-color": "#FFFFFF",
        "outline-color": "#000000",
        "outline-width": 4,
        position: isVertical ? "bottom-center" : "bottom-center",
        "max-words-per-line": 4,
      },
    })
  }

  const webhookUrl = getRenderWebhookUrl(input.renderJobId, input.webhookToken)

  return {
    resolution: "custom",
    width,
    height,
    quality: "high",
    draft: false,
    scenes,
    ...(movieElements.length > 0 ? { elements: movieElements } : {}),
    exports: [
      {
        destinations: [
          {
            type: "webhook",
            endpoint: webhookUrl,
            "content-type": "application/json",
          },
        ],
      },
    ],
  }
}

export async function startJson2VideoRender(
  manifest: Record<string, unknown>,
): Promise<{ providerProjectId: string }> {
  const response = await fetch(JSON2VIDEO_MOVIES_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": getJson2VideoApiKey(),
    },
    body: JSON.stringify(manifest),
    signal: AbortSignal.timeout(30_000),
  })

  const data = (await response.json()) as {
    success?: boolean
    project?: string
    message?: string
    error?: string
  }

  if (!response.ok || !data.project) {
    throw new Error(
      data.message ||
        data.error ||
        `JSON2Video rejected the render (${response.status}).`,
    )
  }

  return { providerProjectId: data.project }
}

export interface Json2VideoStatusResult {
  status: "processing" | "succeeded" | "failed"
  movieUrl: string | null
  error: string | null
}

export async function getJson2VideoStatus(
  providerProjectId: string,
): Promise<Json2VideoStatusResult> {
  const response = await fetch(
    `${JSON2VIDEO_MOVIES_URL}?project=${encodeURIComponent(providerProjectId)}`,
    {
      headers: { "x-api-key": getJson2VideoApiKey() },
      signal: AbortSignal.timeout(20_000),
    },
  )

  const data = (await response.json()) as {
    success?: boolean
    movie?: {
      status?: string
      url?: string | null
      message?: string | null
    }
    message?: string
  }

  if (!response.ok) {
    throw new Error(
      data.message || `JSON2Video status check failed (${response.status}).`,
    )
  }

  const rawStatus = (data.movie?.status || "").toLowerCase()
  if (rawStatus === "done" || rawStatus === "completed") {
    const url = data.movie?.url?.trim() || null
    if (!url) {
      return {
        status: "failed",
        movieUrl: null,
        error: "JSON2Video finished without returning a video URL.",
      }
    }
    return { status: "succeeded", movieUrl: url, error: null }
  }
  if (rawStatus === "error" || rawStatus === "failed") {
    return {
      status: "failed",
      movieUrl: null,
      error: data.movie?.message || "JSON2Video render failed.",
    }
  }
  return { status: "processing", movieUrl: null, error: null }
}

export async function reconcileAndPersistJson2VideoJob(
  renderJob: Pick<
    AdRenderJobRow,
    "id" | "project_id" | "user_id" | "provider_project_id" | "status"
  >,
): Promise<"processing" | "succeeded" | "failed" | "ignored"> {
  if (renderJob.status === "succeeded" || renderJob.status === "failed") {
    return "ignored"
  }
  if (!renderJob.provider_project_id) {
    return "processing"
  }

  const remote = await getJson2VideoStatus(renderJob.provider_project_id)
  if (remote.status === "processing") {
    return "processing"
  }

  const admin = createAdminClient()

  if (remote.status === "succeeded" && remote.movieUrl) {
    const outputPathCandidate = `${renderJob.user_id}/${renderJob.project_id}/renders/${renderJob.id}.mp4`
    let finalOutputPath = outputPathCandidate

    const mp4Res = await fetch(remote.movieUrl, {
      signal: AbortSignal.timeout(90_000),
    })
    if (!mp4Res.ok) {
      throw new Error(
        `Could not download JSON2Video MP4 (${mp4Res.status}).`,
      )
    }
    const bytes = Buffer.from(await mp4Res.arrayBuffer())
    if (!bytes.length || bytes.length > MAX_RENDERED_MP4_BYTES) {
      finalOutputPath = remote.movieUrl
    } else {
      try {
        await uploadAdFile({
          path: outputPathCandidate,
          bytes,
          contentType: "video/mp4",
        })
      } catch (uploadErr) {
        const msg = uploadErr instanceof Error ? uploadErr.message : ""
        if (/maximum allowed size|payload too large|413/i.test(msg)) {
          finalOutputPath = remote.movieUrl
        } else {
          throw uploadErr
        }
      }
    }

    const { data: updated, error: jobErr } = await admin
      .from("ad_render_jobs")
      .update({
        status: "succeeded",
        output_path: finalOutputPath,
        error: null,
      })
      .eq("id", renderJob.id)
      .in("status", ["queued", "processing"])
      .select("id")

    if (jobErr) throw new Error(jobErr.message)
    if (!updated?.length) return "ignored"

    await admin
      .from("ad_projects")
      .update({
        status: "completed",
        final_video_path: finalOutputPath,
        error: null,
      })
      .eq("id", renderJob.project_id)

    return "succeeded"
  }

  const errText = remote.error || "Final render failed."
  await admin
    .from("ad_render_jobs")
    .update({ status: "failed", error: errText })
    .eq("id", renderJob.id)
    .in("status", ["queued", "processing"])

  await admin
    .from("ad_projects")
    .update({ status: "failed", error: errText })
    .eq("id", renderJob.project_id)

  return "failed"
}
