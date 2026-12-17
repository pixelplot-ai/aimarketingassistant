import { NextResponse } from "next/server"

import {
  adCharacterPlateSchema,
  adDecorPlateSchema,
  adSettingsSchema,
  generateVideosRequestSchema,
  soundBibleSchema,
  type AdCharacterPlate,
  type AdDecorPlate,
} from "@/lib/ads/schemas"
import type { AdAssetRow, AdSceneRow, AdShotRow } from "@/lib/ads/types"
import { requireAdminUser } from "@/lib/organizer/auth"
import { startAdGeminiOmniTask } from "@/services/ads/gemini-omni"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 120

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id: projectId } = await context.params
    const bodyRaw = await request.json().catch(() => ({}))
    const parsed = generateVideosRequestSchema.safeParse(bodyRaw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
        { status: 400 },
      )
    }

    const admin = createAdminClient()
    const { data: project, error: projErr } = await admin
      .from("ad_projects")
      .select("id, user_id, settings, sound_bible, scene_decors, scene_characters")
      .eq("id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (projErr) {
      return NextResponse.json({ error: projErr.message }, { status: 500 })
    }
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
    }

    const settings = adSettingsSchema.parse(project.settings ?? {})
    const soundBible = soundBibleSchema.parse(project.sound_bible ?? {})
    const sceneDecors: AdDecorPlate[] = Array.isArray(project.scene_decors)
      ? project.scene_decors
          .map((item) => adDecorPlateSchema.safeParse(item))
          .filter((r) => r.success)
          .map((r) => r.data)
      : []
    const decorById = new Map(sceneDecors.map((d) => [d.id, d]))
    const sceneCharacters: AdCharacterPlate[] = Array.isArray(
      project.scene_characters,
    )
      ? project.scene_characters
          .map((item) => adCharacterPlateSchema.safeParse(item))
          .filter((r) => r.success)
          .map((r) => r.data)
      : []
    const characterById = new Map(sceneCharacters.map((c) => [c.id, c]))
    const resolution = parsed.data.resolution ?? settings.resolution

    const [{ data: assetsRaw }, { data: scenesRaw }, { data: shotsRaw }] =
      await Promise.all([
        admin
          .from("ad_assets")
          .select("*")
          .eq("project_id", projectId)
          .eq("is_selected", true)
          .order("sort_order", { ascending: true }),
        admin
          .from("ad_scenes")
          .select("*")
          .eq("project_id", projectId)
          .order("order_index", { ascending: true }),
        admin
          .from("ad_shots")
          .select("*")
          .eq("project_id", projectId)
          .order("order_index", { ascending: true }),
      ])

    const assets = (assetsRaw ?? []) as AdAssetRow[]
    const scenes = (scenesRaw ?? []) as AdSceneRow[]
    const sceneById = new Map(scenes.map((s) => [s.id, s]))
    const allShots = (shotsRaw ?? []) as AdShotRow[]
    const targetShots = parsed.data.shotId
      ? allShots.filter((s) => s.id === parsed.data.shotId)
      : allShots

    if (targetShots.length === 0) {
      return NextResponse.json(
        { error: "No shots found to animate." },
        { status: 400 },
      )
    }

    const missingFrames = targetShots.filter((s) => {
      if (s.omni_mode !== "reference") {
        return !s.start_frame_path
      }
      return false
    })

    if (missingFrames.length > 0) {
      return NextResponse.json(
        {
          error:
            "Generate and approve all required storyboard frames before animating videos.",
        },
        { status: 400 },
      )
    }

    const assetById = new Map(assets.map((a) => [a.id, a]))
    const fallbackProductAssets = assets.filter(
      (a) =>
        a.kind === "product_packshot" ||
        a.kind === "product_angle" ||
        a.kind === "product_lifestyle",
    )

    await admin
      .from("ad_projects")
      .update({ status: "animating", error: null })
      .eq("id", projectId)

    await Promise.all(
      targetShots.map(async (shot) => {
        const nextVersion = (shot.version ?? 1) + (shot.video_path ? 1 : 0)
        const scene = sceneById.get(shot.scene_id)
        const isBrandingScene = scene?.role === "branding"
        const includeProduct = !isBrandingScene && (shot.include_product_photo ?? true)
        const sceneCharEntries = isBrandingScene
          ? []
          : (Array.isArray(scene?.character_ids) ? scene.character_ids : [])
              .map((cid) => characterById.get(cid))
              .filter((c): c is AdCharacterPlate => Boolean(c && c.imagePath))
              .map((c) => ({
                path: c.imagePath as string,
                label: `character identity reference (${c.name})`,
              }))
        const selectedShotAssets = (shot.ref_asset_ids ?? [])
          .map((id) => assetById.get(id))
          .filter(
            (a): a is AdAssetRow =>
              a !== undefined &&
              a.kind !== "brand_logo" &&
              a.kind !== "character_sheet",
          )
        const generatedRefs = Array.isArray(shot.generated_frame_paths)
          ? shot.generated_frame_paths.filter(
              (p): p is string => typeof p === "string" && p.length > 0,
            )
          : []
        const productAssetsForShot = includeProduct
          ? selectedShotAssets.length > 0
            ? selectedShotAssets
            : fallbackProductAssets
          : []

        const sceneDecor =
          !isBrandingScene && scene?.decor_id
            ? (decorById.get(scene.decor_id) ?? null)
            : null
        const decorEntry =
          sceneDecor && sceneDecor.imagePath
            ? [
                {
                  path: sceneDecor.imagePath,
                  label: `environment & lighting reference (Decor: "${sceneDecor.name}")`,
                },
              ]
            : []

        const labeledEntries: Array<{ path: string; label: string }> =
          shot.omni_mode === "reference"
            ? [
                ...decorEntry,
                ...productAssetsForShot.map((asset) => ({
                  path: asset.storage_path,
                  label: `real product appearance reference (${asset.label || asset.kind.replace(/_/g, " ")})`,
                })),
                ...sceneCharEntries,
                ...generatedRefs.slice(0, 1).map((path) => ({
                  path,
                  label: "scene prop / detail reference plate",
                })),
              ]
            : []

        const extraRefPaths = labeledEntries.map((entry) => entry.path)
        const referenceLabels = labeledEntries.map((entry) => entry.label)

        try {
          await admin
            .from("ad_shots")
            .update({
              video_status: "queued",
              video_error: null,
              version: nextVersion,
            })
            .eq("id", shot.id)

          const started = await startAdGeminiOmniTask({
            mode:
              isBrandingScene || shot.omni_mode !== "reference"
                ? "first_frame"
                : "reference",
            isBrandingScene,
            includeProduct,
            videoPrompt: shot.video_prompt,
            cameraMovement: shot.camera_movement,
            audioDirection: shot.audio_direction,
            soundBible,
            startFramePath: shot.start_frame_path,
            endFramePath: isBrandingScene ? null : shot.end_frame_path,
            extraRefPaths: isBrandingScene ? [] : extraRefPaths,
            referenceLabels: isBrandingScene ? undefined : referenceLabels,
            aspectRatio: settings.aspectRatio,
            resolution,
            durationSec: shot.duration_sec,
            seed: shot.seed,
          })

          await admin
            .from("ad_shots")
            .update({
              provider_task_id: started.providerTaskId,
              video_status: "processing",
            })
            .eq("id", shot.id)
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Failed to start Omni video"
          await admin
            .from("ad_shots")
            .update({
              video_status: "failed",
              video_error: msg,
            })
            .eq("id", shot.id)
        }
      }),
    )

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    console.error("[ads] generate videos error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Video generation failed" },
      { status: 500 },
    )
  }
}
