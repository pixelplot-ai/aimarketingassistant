import { NextResponse } from "next/server"

import {
  adCharacterPlateSchema,
  adDecorPlateSchema,
  adSettingsSchema,
  brandBriefSchema,
  generateFramesRequestSchema,
  visualBibleSchema,
  type AdCharacterPlate,
  type AdDecorPlate,
} from "@/lib/ads/schemas"
import type { AdAssetRow, AdSceneRow, AdShotRow } from "@/lib/ads/types"
import { requireAdminUser } from "@/lib/organizer/auth"
import { generateShotVoiceovers } from "@/services/ads/elevenlabs"
import {
  generateBrandingEndCardFrame,
  generateCharacterPlate,
  generateDecorPlate,
  generatePresenterCharacterSheet,
  generateStoryboardFrame,
} from "@/services/ads/nano-banana"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 300

type RouteContext = {
  params: Promise<{ id: string }>
}

function parseDecors(raw: unknown): AdDecorPlate[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => adDecorPlateSchema.safeParse(item))
    .filter((r) => r.success)
    .map((r) => r.data)
}

function parseCharacters(raw: unknown): AdCharacterPlate[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => adCharacterPlateSchema.safeParse(item))
    .filter((r) => r.success)
    .map((r) => r.data)
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id: projectId } = await context.params
    const bodyRaw = await request.json().catch(() => ({}))
    const parsed = generateFramesRequestSchema.safeParse(bodyRaw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
        { status: 400 },
      )
    }

    const admin = createAdminClient()
    const { data: project, error: projErr } = await admin
      .from("ad_projects")
      .select(
        "id, user_id, brand_brief, settings, visual_bible, scene_decors, scene_characters",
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

    const brandBrief = brandBriefSchema.parse(project.brand_brief ?? {})
    const settings = adSettingsSchema.parse(project.settings ?? {})
    const visualBible = visualBibleSchema.parse(project.visual_bible ?? {})
    let sceneDecors = parseDecors(project.scene_decors)
    let sceneCharacters = parseCharacters(project.scene_characters)

    // Targeted regeneration: single decor plate only
    if (parsed.data.decorId) {
      const targetDecor = sceneDecors.find((d) => d.id === parsed.data.decorId)
      if (!targetDecor) {
        return NextResponse.json({ error: "Decor not found." }, { status: 404 })
      }
      sceneDecors = sceneDecors.map((d) =>
        d.id === targetDecor.id
          ? { ...d, imageStatus: "generating", imageError: null }
          : d,
      )
      await admin
        .from("ad_projects")
        .update({ scene_decors: sceneDecors })
        .eq("id", projectId)

      try {
        const result = await generateDecorPlate({
          decorId: targetDecor.id,
          decorName: targetDecor.name,
          imagePrompt: targetDecor.imagePrompt || targetDecor.description || targetDecor.name,
          brandBrief,
          aspectRatio: settings.aspectRatio,
          userId: auth.user.id,
          projectId,
        })
        sceneDecors = sceneDecors.map((d) =>
          d.id === targetDecor.id
            ? {
                ...d,
                imagePath: result.storagePath,
                imageStatus: "ready",
                imageError: null,
              }
            : d,
        )
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Decor generation failed"
        sceneDecors = sceneDecors.map((d) =>
          d.id === targetDecor.id
            ? { ...d, imageStatus: "failed", imageError: msg }
            : d,
        )
      }

      await admin
        .from("ad_projects")
        .update({ scene_decors: sceneDecors })
        .eq("id", projectId)

      const detail = await loadAdProjectDetail({
        projectId,
        userId: auth.user.id,
      })
      return NextResponse.json(detail)
    }

    // Targeted regeneration: single character plate only
    if (parsed.data.characterId) {
      const targetChar = sceneCharacters.find(
        (c) => c.id === parsed.data.characterId,
      )
      if (!targetChar) {
        return NextResponse.json(
          { error: "Character not found." },
          { status: 404 },
        )
      }
      sceneCharacters = sceneCharacters.map((c) =>
        c.id === targetChar.id
          ? { ...c, imageStatus: "generating", imageError: null }
          : c,
      )
      await admin
        .from("ad_projects")
        .update({ scene_characters: sceneCharacters })
        .eq("id", projectId)

      try {
        const result = await generateCharacterPlate({
          characterId: targetChar.id,
          characterName: targetChar.name,
          imagePrompt:
            targetChar.imagePrompt || targetChar.description || targetChar.name,
          brandBrief,
          userId: auth.user.id,
          projectId,
        })
        sceneCharacters = sceneCharacters.map((c) =>
          c.id === targetChar.id
            ? {
                ...c,
                imagePath: result.storagePath,
                imageStatus: "ready",
                imageError: null,
                imageSource: "generated",
              }
            : c,
        )
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Character generation failed"
        sceneCharacters = sceneCharacters.map((c) =>
          c.id === targetChar.id
            ? { ...c, imageStatus: "failed", imageError: msg }
            : c,
        )
      }

      await admin
        .from("ad_projects")
        .update({ scene_characters: sceneCharacters })
        .eq("id", projectId)

      const detail = await loadAdProjectDetail({
        projectId,
        userId: auth.user.id,
      })
      return NextResponse.json(detail)
    }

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
    const allShots = (shotsRaw ?? []) as AdShotRow[]
    const targetShots = parsed.data.shotId
      ? allShots.filter((s) => s.id === parsed.data.shotId)
      : allShots

    if (targetShots.length === 0) {
      return NextResponse.json(
        { error: "No shots found to generate frames for." },
        { status: 400 },
      )
    }

    await admin
      .from("ad_projects")
      .update({ status: "storyboarding", error: null })
      .eq("id", projectId)

    const sceneById = new Map(scenes.map((s) => [s.id, s]))

    // Determine which unique decors and characters are needed by target shots' scenes
    const neededDecorIds = new Set<string>()
    const neededCharacterIds = new Set<string>()
    for (const shot of targetShots) {
      const scene = sceneById.get(shot.scene_id)
      if (!scene || scene.role === "branding") continue
      if (scene.decor_id) neededDecorIds.add(scene.decor_id)
      const cIds = Array.isArray(scene.character_ids) ? scene.character_ids : []
      for (const cid of cIds) {
        if (typeof cid === "string" && cid) neededCharacterIds.add(cid)
      }
    }

    const avatarAssets = assets.filter((asset) => asset.kind === "character_sheet")
    if (avatarAssets.length > 0 && neededCharacterIds.size > 0) {
      const usedPaths = new Set(
        sceneCharacters
          .filter(
            (character) => character.imageSource === "upload" && character.imagePath,
          )
          .map((character) => character.imagePath as string),
      )
      const freeAvatars = avatarAssets.filter(
        (asset) => !usedPaths.has(asset.storage_path),
      )
      let avatarCursor = 0
      let assignedAvatar = false
      sceneCharacters = sceneCharacters.map((character) => {
        if (!neededCharacterIds.has(character.id)) return character
        if (character.imageSource === "upload" && character.imagePath) {
          return character
        }
        const replaceGenerated =
          parsed.data.regenerateCharacters || parsed.data.regenerateCharacterSheet
        if (character.imagePath && !replaceGenerated) return character
        const avatar = freeAvatars[avatarCursor]
        if (!avatar) return character
        avatarCursor += 1
        assignedAvatar = true
        return {
          ...character,
          imagePath: avatar.storage_path,
          imageStatus: "ready" as const,
          imageError: null,
          imageSource: "upload" as const,
        }
      })
      if (assignedAvatar) {
        await admin
          .from("ad_projects")
          .update({ scene_characters: sceneCharacters })
          .eq("id", projectId)
      }
    }

    // PHASE 1: Generate missing (or requested to regenerate) master decor plates & character plates FIRST
    const decorsToGenerate = sceneDecors.filter(
      (d) =>
        neededDecorIds.has(d.id) &&
        (!d.imagePath || parsed.data.regenerateDecors),
    )
    const charactersToGenerate = sceneCharacters.filter(
      (c) =>
        neededCharacterIds.has(c.id) &&
        c.imageSource !== "upload" &&
        (!c.imagePath ||
          parsed.data.regenerateCharacters ||
          parsed.data.regenerateCharacterSheet),
    )

    if (decorsToGenerate.length > 0 || charactersToGenerate.length > 0) {
      const decorIdsGenSet = new Set(decorsToGenerate.map((d) => d.id))
      const charIdsGenSet = new Set(charactersToGenerate.map((c) => c.id))
      sceneDecors = sceneDecors.map((d) =>
        decorIdsGenSet.has(d.id)
          ? { ...d, imageStatus: "generating", imageError: null }
          : d,
      )
      sceneCharacters = sceneCharacters.map((c) =>
        charIdsGenSet.has(c.id)
          ? { ...c, imageStatus: "generating", imageError: null }
          : c,
      )
      await admin
        .from("ad_projects")
        .update({
          scene_decors: sceneDecors,
          scene_characters: sceneCharacters,
        })
        .eq("id", projectId)

      const [decorResults, charResults] = await Promise.all([
        Promise.all(
          decorsToGenerate.map(async (decor) => {
            try {
              const res = await generateDecorPlate({
                decorId: decor.id,
                decorName: decor.name,
                imagePrompt:
                  decor.imagePrompt || decor.description || decor.name,
                brandBrief,
                aspectRatio: settings.aspectRatio,
                userId: auth.user.id,
                projectId,
              })
              return { id: decor.id, ok: true as const, path: res.storagePath }
            } catch (err) {
              return {
                id: decor.id,
                ok: false as const,
                error:
                  err instanceof Error ? err.message : "Decor generation failed",
              }
            }
          }),
        ),
        Promise.all(
          charactersToGenerate.map(async (char) => {
            try {
              const res = await generateCharacterPlate({
                characterId: char.id,
                characterName: char.name,
                imagePrompt: char.imagePrompt || char.description || char.name,
                brandBrief,
                userId: auth.user.id,
                projectId,
              })
              return { id: char.id, ok: true as const, path: res.storagePath }
            } catch (err) {
              return {
                id: char.id,
                ok: false as const,
                error:
                  err instanceof Error
                    ? err.message
                    : "Character generation failed",
              }
            }
          }),
        ),
      ])

      const decorResMap = new Map(decorResults.map((r) => [r.id, r]))
      sceneDecors = sceneDecors.map((d) => {
        const res = decorResMap.get(d.id)
        if (!res) return d
        return res.ok
          ? { ...d, imagePath: res.path, imageStatus: "ready", imageError: null }
          : { ...d, imageStatus: "failed", imageError: res.error }
      })

      const charResMap = new Map(charResults.map((r) => [r.id, r]))
      sceneCharacters = sceneCharacters.map((c) => {
        const res = charResMap.get(c.id)
        if (!res) return c
        return res.ok
          ? {
              ...c,
              imagePath: res.path,
              imageStatus: "ready",
              imageError: null,
              imageSource: "generated" as const,
            }
          : { ...c, imageStatus: "failed", imageError: res.error }
      })

      await admin
        .from("ad_projects")
        .update({
          scene_decors: sceneDecors,
          scene_characters: sceneCharacters,
        })
        .eq("id", projectId)
    }

    // Legacy fallback: if project has no scene_characters defined at all and hasPresenter is true
    let legacyCharacterPaths: string[] = []
    if (sceneCharacters.length === 0 && settings.hasPresenter) {
      legacyCharacterPaths = assets
        .filter((a) => a.kind === "character_sheet")
        .map((a) => a.storage_path)

      if (
        legacyCharacterPaths.length === 0 ||
        parsed.data.regenerateCharacterSheet
      ) {
        const sheet = await generatePresenterCharacterSheet({
          brandBrief,
          visualBible,
          presenterDescription: settings.presenterDescription,
          userId: auth.user.id,
          projectId,
        })
        if (parsed.data.regenerateCharacterSheet) {
          await admin
            .from("ad_assets")
            .delete()
            .eq("project_id", projectId)
            .eq("kind", "character_sheet")
        }
        await admin.from("ad_assets").insert({
          project_id: projectId,
          user_id: auth.user.id,
          kind: "character_sheet",
          label: "Generated Presenter Sheet",
          storage_path: sheet.storagePath,
          mime_type: sheet.mimeType,
          is_selected: true,
          sort_order: 0,
        })
        legacyCharacterPaths = [sheet.storagePath]
      }
    }

    const decorById = new Map(sceneDecors.map((d) => [d.id, d]))
    const characterById = new Map(sceneCharacters.map((c) => [c.id, c]))

    const selectedBrandLogoPath =
      assets.find((a) => a.kind === "brand_logo")?.storage_path ?? null

    // Shared canonical product references passed only to shots where include_product_photo is true
    const canonicalProductPaths = assets
      .filter(
        (a) =>
          a.kind === "product_packshot" ||
          a.kind === "product_angle" ||
          a.kind === "product_lifestyle" ||
          a.kind === "other",
      )
      .map((a) => a.storage_path)

    const assetPathById = new Map(assets.map((a) => [a.id, a.storage_path]))

    await admin
      .from("ad_shots")
      .update({ image_status: "generating", image_error: null })
      .in(
        "id",
        targetShots.map((s) => s.id),
      )

    // PHASE 2: Generate target shot frames AND pending ElevenLabs voiceovers in parallel
    const voiceoverTargetIds = new Set(
      targetShots
        .filter((shot) => {
          const hasText = (shot.voiceover_text || "").trim().length > 0
          if (!hasText) return shot.voiceover_status !== "ready"
          return shot.voiceover_status !== "ready" || !shot.voiceover_path
        })
        .map((shot) => shot.id),
    )

    const voiceoverPromise =
      settings.voiceId && voiceoverTargetIds.size > 0
        ? generateShotVoiceovers({
            allShotsOrdered: allShots,
            targetShotIds: voiceoverTargetIds,
            voiceId: settings.voiceId,
            language: settings.language,
            creativeStyle: settings.creativeStyle,
            userId: auth.user.id,
            projectId,
          })
        : Promise.resolve()

    await Promise.all([
      voiceoverPromise,
      ...targetShots.map(async (shot) => {
        const nextVersion = (shot.version ?? 1) + (shot.start_frame_path ? 1 : 0)
        const scene = sceneById.get(shot.scene_id)
        const sceneDecor = scene?.decor_id
          ? decorById.get(scene.decor_id) ?? null
          : null
        const sceneCharIds = Array.isArray(scene?.character_ids)
          ? scene.character_ids
          : []
        const sceneChars = sceneCharIds
          .map((cid) => characterById.get(cid))
          .filter((c): c is AdCharacterPlate => Boolean(c && c.imagePath))

        const characterPaths =
          sceneCharacters.length > 0
            ? sceneChars
                .map((c) => c.imagePath)
                .filter((p): p is string => Boolean(p))
            : legacyCharacterPaths
        const characterNames = sceneChars.map((c) => c.name)

        const includeProduct =
          canonicalProductPaths.length > 0 && (shot.include_product_photo ?? true)
        const shotSpecificProductPaths = (shot.ref_asset_ids ?? [])
          .map((id) => assetPathById.get(id))
          .filter((p): p is string => Boolean(p))
        const productPaths = includeProduct
          ? Array.from(
              new Set([...shotSpecificProductPaths, ...canonicalProductPaths]),
            )
          : []

        try {
          const rawPrompts = Array.isArray(shot.image_prompts)
            ? shot.image_prompts.filter(
                (p): p is string => typeof p === "string" && p.trim().length > 0,
              )
            : []
          const promptsToGenerate =
            shot.omni_mode === "reference"
              ? rawPrompts.slice(0, 1)
              : rawPrompts.length > 0
                ? [rawPrompts[0]]
                : shot.image_prompt?.trim()
                  ? [shot.image_prompt.trim()]
                  : []

          let generatedPaths: string[] = []

          if (scene?.role === "branding") {
            const brandingRes = await generateBrandingEndCardFrame({
              shotId: shot.id,
              shotPrompt: promptsToGenerate[0] ?? shot.image_prompt,
              brandBrief,
              aspectRatio: settings.aspectRatio,
              logoAssetPath: selectedBrandLogoPath,
              userId: auth.user.id,
              projectId,
              version: nextVersion,
            })
            generatedPaths = [brandingRes.storagePath]
          } else if (promptsToGenerate.length > 0) {
            const generated = await Promise.all(
              promptsToGenerate.map((promptText, idx) =>
                generateStoryboardFrame({
                  shotId: shot.id,
                  frameRole:
                    shot.omni_mode === "reference" ? "reference" : "start",
                  frameIndex: idx,
                  shotPrompt: promptText,
                  visualBible,
                  brandBrief,
                  aspectRatio: settings.aspectRatio,
                  decorPlatePath: sceneDecor?.imagePath ?? null,
                  decorName: sceneDecor?.name,
                  productAssetPaths: productPaths,
                  characterAssetPaths: characterPaths,
                  characterNames,
                  userId: auth.user.id,
                  projectId,
                  version: nextVersion,
                }),
              ),
            )
            generatedPaths = generated.map((g) => g.storagePath)
          }

          const startFramePath = generatedPaths[0] ?? null
          const endFramePath = null

          await admin
            .from("ad_shots")
            .update({
              start_frame_path: startFramePath,
              end_frame_path: endFramePath,
              generated_frame_paths: generatedPaths,
              image_status: "ready",
              image_error: null,
              version: nextVersion,
            })
            .eq("id", shot.id)
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Frame generation failed"
          await admin
            .from("ad_shots")
            .update({
              image_status: "failed",
              image_error: msg,
            })
            .eq("id", shot.id)
        }
      }),
    ])

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    console.error("[ads] generate frames error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Frame generation failed" },
      { status: 500 },
    )
  }
}
