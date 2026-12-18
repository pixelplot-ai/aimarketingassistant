import { NextResponse } from "next/server"

import {
  adCreativeRecipeSchema,
  brandBriefSchema,
  soundBibleSchema,
} from "@/lib/ads/schemas"
import type { AdSceneRow, AdShotRow } from "@/lib/ads/types"
import { requireAdminUser } from "@/lib/organizer/auth"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import {
  assembledMovieDurationSec,
  buildSoundtrackPrompt,
  fallbackMusicBrief,
  generateSoundtrackAudio,
  musicBedIsPlaceholder,
  soundtrackFileExt,
} from "@/services/ads/soundtrack"
import { uploadAdFile } from "@/services/ads/storage"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 180

type RouteContext = {
  params: Promise<{ id: string }>
}

function readSeconds(
  value: unknown,
  min: number,
  max: number,
): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return null
  return Math.round(Math.min(max, Math.max(min, parsed)) * 10) / 10
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  const admin = createAdminClient()
  let projectId = ""

  try {
    const { id } = await context.params
    projectId = id
    const json = (await request.json().catch(() => ({}))) as {
      musicBedStyle?: unknown
      durationSec?: unknown
      startSec?: unknown
      volume?: unknown
    }
    const briefOverride =
      typeof json.musicBedStyle === "string"
        ? json.musicBedStyle.trim().slice(0, 2000)
        : ""
    const requestedDuration = readSeconds(json.durationSec, 1, 180)
    const requestedStart = readSeconds(json.startSec, 0, 600)
    const requestedVolume = readSeconds(json.volume, 0, 100)

    const { data: project, error: projErr } = await admin
      .from("ad_projects")
      .select(
        "id, user_id, brand_brief, sound_bible, creative_recipe",
      )
      .eq("id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (projErr) {
      return NextResponse.json({ error: projErr.message }, { status: 500 })
    }
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
    }
    const [{ data: scenesRaw }, { data: shotsRaw }] = await Promise.all([
      admin
        .from("ad_scenes")
        .select("id, role, title, narration_goal, order_index")
        .eq("project_id", projectId)
        .order("order_index", { ascending: true }),
      admin
        .from("ad_shots")
        .select(
          "id, scene_id, order_index, duration_sec, transition_style, transition_duration_sec",
        )
        .eq("project_id", projectId)
        .order("order_index", { ascending: true }),
    ])

    const scenes = (scenesRaw ?? []) as Array<
      Pick<
        AdSceneRow,
        "id" | "role" | "title" | "narration_goal" | "order_index"
      >
    >
    const shots = (shotsRaw ?? []) as Array<
      Pick<
        AdShotRow,
        | "id"
        | "scene_id"
        | "order_index"
        | "duration_sec"
        | "transition_style"
        | "transition_duration_sec"
      >
    >
    if (shots.length === 0) {
      return NextResponse.json(
        { error: "Write the script before generating a soundtrack." },
        { status: 400 },
      )
    }

    const brandBrief = brandBriefSchema.parse(project.brand_brief ?? {})
    const soundBible = soundBibleSchema.parse(project.sound_bible ?? {})
    const recipeParsed = adCreativeRecipeSchema.safeParse(
      project.creative_recipe,
    )
    const musicDirection = recipeParsed.success
      ? recipeParsed.data.audioStyle.musicDirection
      : ""

    const writtenBrief = briefOverride || soundBible.musicBedStyle
    const brief = musicBedIsPlaceholder(writtenBrief)
      ? fallbackMusicBrief({
          musicDirection,
          brandName: brandBrief.brandName,
          productName: brandBrief.productName,
          brandTone: brandBrief.brandTone,
        })
      : writtenBrief.trim()

    const sceneById = new Map(scenes.map((scene) => [scene.id, scene]))
    const seenScene = new Set<string>()
    const beats = shots.map((shot) => {
      const scene = sceneById.get(shot.scene_id)
      const firstInScene = !seenScene.has(shot.scene_id)
      seenScene.add(shot.scene_id)
      return {
        role: scene?.role ?? "hero",
        title: scene?.title?.trim() || "Shot",
        summary: firstInScene
          ? (scene?.narration_goal ?? "").trim().slice(0, 180)
          : "",
        durationSec: Number(shot.duration_sec) || 0,
        transitionStyle: String(shot.transition_style || "cut"),
        transitionDurationSec: Number(shot.transition_duration_sec) || 0.35,
      }
    })
    const durationSec = requestedDuration ?? assembledMovieDurationSec(beats)
    const { prompt, fallbackPrompt, model } = buildSoundtrackPrompt({
      brief,
      durationSec,
      beats,
    })

    const nextSoundBible = soundBibleSchema.parse({
      ...soundBible,
      musicBedStyle: brief,
    })

    await admin
      .from("ad_projects")
      .update({
        sound_bible: nextSoundBible,
        soundtrack_error: null,
        soundtrack_duration_sec: durationSec,
        soundtrack_start_sec: requestedStart ?? 0,
        ...(requestedVolume !== null
          ? { soundtrack_volume: requestedVolume }
          : {}),
      })
      .eq("id", projectId)

    let audio: { bytes: Buffer; mimeType: string }
    try {
      audio = await generateSoundtrackAudio({ model, prompt, fallbackPrompt })
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Soundtrack generation failed"
      await admin
        .from("ad_projects")
        .update({
          soundtrack_status: "failed",
          soundtrack_error: message.slice(0, 500),
        })
        .eq("id", projectId)
      return NextResponse.json({ error: message }, { status: 502 })
    }

    if (audio.bytes.length < 1000) {
      const message = "Lyria returned an empty audio file."
      await admin
        .from("ad_projects")
        .update({
          soundtrack_status: "failed",
          soundtrack_error: message,
        })
        .eq("id", projectId)
      return NextResponse.json({ error: message }, { status: 502 })
    }

    const ext = soundtrackFileExt(audio.mimeType)
    const storagePath = `${auth.user.id}/${projectId}/soundtrack.${ext}`
    await uploadAdFile({
      path: storagePath,
      bytes: audio.bytes,
      contentType: audio.mimeType.includes("wav") ? "audio/wav" : "audio/mpeg",
    })

    await admin
      .from("ad_projects")
      .update({
        soundtrack_path: storagePath,
        soundtrack_status: "ready",
        soundtrack_error: null,
        soundtrack_duration_sec: durationSec,
        soundtrack_start_sec: requestedStart ?? 0,
        ...(requestedVolume !== null
          ? { soundtrack_volume: requestedVolume }
          : {}),
        soundtrack_prompt: brief,
      })
      .eq("id", projectId)

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    console.error("[ads] soundtrack error:", err)
    if (projectId) {
      await admin
        .from("ad_projects")
        .update({
          soundtrack_status: "failed",
          soundtrack_error:
            err instanceof Error
              ? err.message.slice(0, 500)
              : "Soundtrack generation failed",
        })
        .eq("id", projectId)
    }
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Soundtrack generation failed",
      },
      { status: 500 },
    )
  }
}
