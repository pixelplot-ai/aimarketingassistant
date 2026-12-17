import { after, NextResponse } from "next/server"

import {
  adConceptSchema,
  adCreativeRecipeSchema,
  adSettingsSchema,
  brandBriefSchema,
} from "@/lib/ads/schemas"
import type { AdAssetRow } from "@/lib/ads/types"
import { requireAdminUser } from "@/lib/organizer/auth"
import { compileCreativeRecipe } from "@/services/ads/creative-compiler"
import { generateAdDirectorPlan } from "@/services/ads/director"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 300

const SCRIPTING_STALE_MS = 5.5 * 60_000

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const auth = await requireAdminUser()
    if ("error" in auth) return auth.error

    const { id: projectId } = await context.params
    const admin = createAdminClient()

    const { data: project, error: projectErr } = await admin
      .from("ad_projects")
      .select(
        "id, user_id, status, updated_at, brand_brief, settings, concept, creative_recipe",
      )
      .eq("id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (projectErr) {
      return NextResponse.json({ error: projectErr.message }, { status: 500 })
    }
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
    }

    // Idempotency: if script generation is already in-flight and fresh, return 202 with current state
    if (project.status === "scripting") {
      const updatedMs = Date.parse(project.updated_at ?? "")
      if (Number.isFinite(updatedMs) && Date.now() - updatedMs < SCRIPTING_STALE_MS) {
        const detail = await loadAdProjectDetail({
          projectId,
          userId: auth.user.id,
        })
        return NextResponse.json(detail, { status: 202 })
      }
    }

    const { data: assets } = await admin
      .from("ad_assets")
      .select("*")
      .eq("project_id", projectId)
      .eq("is_selected", true)
      .order("sort_order", { ascending: true })

    const selectedAssets = (assets ?? []) as AdAssetRow[]
    const hasProductPhotos = selectedAssets.some(
      (a) => a.kind !== "brand_logo" && a.kind !== "character_sheet",
    )

    const brandBrief = brandBriefSchema.parse(project.brand_brief ?? {})
    const settings = adSettingsSchema.parse(project.settings ?? {})
    const parsedConcept = project.concept
      ? adConceptSchema.safeParse(project.concept)
      : null
    const parsedRecipe = project.creative_recipe
      ? adCreativeRecipeSchema.safeParse(project.creative_recipe)
      : null

    const validConceptScenes = parsedConcept?.success
      ? parsedConcept.data.scenes.filter((scene) => scene.shots.length > 0)
      : []
    if (validConceptScenes.length === 0) {
      return NextResponse.json(
        { error: "Generate and approve an Ad Concept before writing the Script." },
        { status: 400 },
      )
    }

    const { error: markErr } = await admin
      .from("ad_projects")
      .update({
        status: "scripting",
        error: null,
      })
      .eq("id", projectId)
      .eq("user_id", auth.user.id)

    if (markErr) {
      return NextResponse.json({ error: markErr.message }, { status: 500 })
    }

    const userId = auth.user.id
    const conceptData = parsedConcept?.success ? parsedConcept.data : null
    const existingRecipe = parsedRecipe?.success ? parsedRecipe.data : null

    after(async () => {
      const bgAdmin = createAdminClient()
      try {
        const recipe =
          existingRecipe ??
          (await compileCreativeRecipe({
            userId,
            projectId,
            brandBrief,
            settings,
            hasProductPhotos,
          }))

        const {
          plan,
          sceneDecors,
          sceneCharacters,
          resolvedShotAssetIds,
          resolvedShotIncludeProduct,
          resolvedShotImagePrompts,
        } = await generateAdDirectorPlan({
          brandBrief,
          settings,
          selectedAssets,
          concept: conceptData,
          recipe,
        })

        // Replace existing scenes/shots cleanly
        await bgAdmin.from("ad_scenes").delete().eq("project_id", projectId)

        let globalShotIndex = 0
        for (let sIdx = 0; sIdx < plan.scenes.length; sIdx++) {
          const scene = plan.scenes[sIdx]
          const { data: insertedScene, error: sceneErr } = await bgAdmin
            .from("ad_scenes")
            .insert({
              project_id: projectId,
              user_id: userId,
              order_index: sIdx,
              title: scene.title,
              role: scene.role,
              pacing: scene.pacing,
              narration_goal: scene.narrationGoal,
              decor_id: scene.decorId ?? null,
              character_ids: scene.characterIds ?? [],
            })
            .select("id")
            .single()

          if (sceneErr || !insertedScene) {
            throw new Error(sceneErr?.message ?? "Failed to save generated scene.")
          }

          const shotRows = scene.shots.map((shot) => {
            const refIds = resolvedShotAssetIds[globalShotIndex] ?? []
            const includeProductPhoto =
              resolvedShotIncludeProduct[globalShotIndex] ?? true
            const imagePrompts = resolvedShotImagePrompts[globalShotIndex] ?? [
              shot.imagePrompt,
            ]
            const orderIndex = globalShotIndex
            globalShotIndex += 1
            return {
              scene_id: insertedScene.id,
              project_id: projectId,
              user_id: userId,
              order_index: orderIndex,
              duration_sec: shot.durationSec,
              omni_mode: shot.omniMode,
              include_product_photo: includeProductPhoto,
              camera_movement: shot.cameraMovement,
              image_prompt: imagePrompts[0] ?? shot.imagePrompt,
              end_image_prompt: null,
              image_prompts: imagePrompts,
              video_prompt: shot.videoPrompt,
              audio_direction: shot.audioDirection,
              voiceover_text: shot.voiceoverText ?? "",
              voiceover_status: (shot.voiceoverText ?? "").trim()
                ? "pending"
                : "ready",
              overlay_text: shot.overlayText,
              audio_volume: 1.0,
              transition_style: shot.transitionStyle ?? "fade",
              transition_duration_sec: shot.transitionDurationSec ?? 0.35,
              ref_asset_ids: refIds,
              image_status: "pending",
              video_status: "pending",
            }
          })

          const { error: shotErr } = await bgAdmin
            .from("ad_shots")
            .insert(shotRows)
          if (shotErr) {
            throw new Error(shotErr.message)
          }
        }

        const { error: finishErr } = await bgAdmin
          .from("ad_projects")
          .update({
            title: plan.title || brandBrief.productName || "New Ad",
            creative_recipe: recipe,
            scene_decors: sceneDecors,
            scene_characters: sceneCharacters,
            visual_bible: plan.visualBible,
            sound_bible: plan.soundBible,
            status: "scripted",
            error: null,
          })
          .eq("id", projectId)
          .eq("user_id", userId)

        if (finishErr) {
          throw new Error(finishErr.message)
        }
      } catch (err) {
        console.error("[ads] background plan generation error:", err)
        const message =
          err instanceof Error ? err.message : "Script generation failed"
        await bgAdmin
          .from("ad_projects")
          .update({
            status: "failed",
            error: message,
          })
          .eq("id", projectId)
          .eq("user_id", userId)
      }
    })

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail, { status: 202 })
  } catch (err) {
    console.error("[ads] plan generation error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Plan generation failed" },
      { status: 500 },
    )
  }
}
