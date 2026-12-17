import {
  AD_JSON2VIDEO_TRANSITION_STYLES,
  AD_SHOT_VOICEOVER_STATUSES,
  AD_SOUNDTRACK_STATUSES,
  AD_SOUNDTRACK_VOLUME_PERCENT,
  type AdShotVoiceoverStatus,
  type AdSoundtrackStatus,
  type AdTransitionStyle,
} from "@/lib/ads/constants"
import {
  adCharacterPlateSchema,
  adConceptSchema,
  adCreativeRecipeSchema,
  adDecorPlateSchema,
  adSettingsSchema,
  brandBriefSchema,
  soundBibleSchema,
  visualBibleSchema,
} from "@/lib/ads/schemas"
import type {
  AdAssetRow,
  AdProjectDetail,
  AdProjectRow,
  AdRenderJobRow,
  AdSceneRow,
  AdShotRow,
} from "@/lib/ads/types"
import { signAdPath } from "@/services/ads/storage"
import { createAdminClient } from "@/services/supabase/admin"

export async function loadAdProjectDetail(input: {
  projectId: string
  userId: string
}): Promise<AdProjectDetail | null> {
  const admin = createAdminClient()

  const { data: projectRaw, error: projectErr } = await admin
    .from("ad_projects")
    .select("*")
    .eq("id", input.projectId)
    .eq("user_id", input.userId)
    .maybeSingle()

  if (projectErr) throw new Error(projectErr.message)
  if (!projectRaw) return null

  const [assetsRes, scenesRes, shotsRes, renderRes] = await Promise.all([
    admin
      .from("ad_assets")
      .select("*")
      .eq("project_id", input.projectId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    admin
      .from("ad_scenes")
      .select("*")
      .eq("project_id", input.projectId)
      .order("order_index", { ascending: true }),
    admin
      .from("ad_shots")
      .select("*")
      .eq("project_id", input.projectId)
      .order("order_index", { ascending: true }),
    admin
      .from("ad_render_jobs")
      .select("*")
      .eq("project_id", input.projectId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  if (assetsRes.error) throw new Error(assetsRes.error.message)
  if (scenesRes.error) throw new Error(scenesRes.error.message)
  if (shotsRes.error) throw new Error(shotsRes.error.message)
  if (renderRes.error) throw new Error(renderRes.error.message)

  const projectRow = projectRaw as AdProjectRow
  const parsedConcept = projectRow.concept
    ? adConceptSchema.safeParse(projectRow.concept)
    : null
  const parsedRecipe = projectRow.creative_recipe
    ? adCreativeRecipeSchema.safeParse(projectRow.creative_recipe)
    : null
  const parsedDecors = Array.isArray(projectRow.scene_decors)
    ? projectRow.scene_decors
        .map((item) => adDecorPlateSchema.safeParse(item))
        .filter((res) => res.success)
        .map((res) => res.data)
    : []
  const parsedCharacters = Array.isArray(projectRow.scene_characters)
    ? projectRow.scene_characters
        .map((item) => adCharacterPlateSchema.safeParse(item))
        .filter((res) => res.success)
        .map((res) => res.data)
    : []
  const soundtrackStatus = AD_SOUNDTRACK_STATUSES.includes(
    projectRow.soundtrack_status as AdSoundtrackStatus,
  )
    ? (projectRow.soundtrack_status as AdSoundtrackStatus)
    : "pending"
  const soundtrackDuration = Number(projectRow.soundtrack_duration_sec)
  const normalizedProject: AdProjectRow = {
    ...projectRow,
    brand_brief: brandBriefSchema.parse(projectRow.brand_brief ?? {}),
    settings: adSettingsSchema.parse(projectRow.settings ?? {}),
    concept: parsedConcept?.success ? parsedConcept.data : null,
    creative_recipe: parsedRecipe?.success ? parsedRecipe.data : null,
    scene_decors: parsedDecors,
    scene_characters: parsedCharacters,
    visual_bible: visualBibleSchema.parse(projectRow.visual_bible ?? {}),
    sound_bible: soundBibleSchema.parse(projectRow.sound_bible ?? {}),
    soundtrack_path: projectRow.soundtrack_path ?? null,
    soundtrack_status: soundtrackStatus,
    soundtrack_error: projectRow.soundtrack_error ?? null,
    soundtrack_duration_sec: Number.isFinite(soundtrackDuration)
      ? soundtrackDuration
      : null,
    soundtrack_start_sec: Number.isFinite(Number(projectRow.soundtrack_start_sec))
      ? Number(projectRow.soundtrack_start_sec)
      : 0,
    soundtrack_volume: Number.isFinite(Number(projectRow.soundtrack_volume))
      ? Number(projectRow.soundtrack_volume)
      : AD_SOUNDTRACK_VOLUME_PERCENT,
    soundtrack_prompt:
      typeof projectRow.soundtrack_prompt === "string"
        ? projectRow.soundtrack_prompt
        : null,
  }

  const assetsRows = (assetsRes.data ?? []) as AdAssetRow[]
  const scenesRows = (scenesRes.data ?? []) as AdSceneRow[]
  const shotsRows = (shotsRes.data ?? []) as AdShotRow[]
  const latestRenderRaw = (renderRes.data as AdRenderJobRow | null) ?? null

  const [
    finalVideoUrl,
    soundtrackUrl,
    decorsWithUrls,
    charactersWithUrls,
    assetsWithUrls,
    shotsWithUrls,
    renderOutputUrl,
  ] = await Promise.all([
    signAdPath(normalizedProject.final_video_path),
    signAdPath(normalizedProject.soundtrack_path),
    Promise.all(
      parsedDecors.map(async (decor) => ({
        ...decor,
        imageUrl: await signAdPath(decor.imagePath),
      })),
    ),
    Promise.all(
      parsedCharacters.map(async (character) => ({
        ...character,
        imageUrl: await signAdPath(character.imagePath),
      })),
    ),
    Promise.all(
      assetsRows.map(async (asset) => ({
        ...asset,
        signed_url: await signAdPath(asset.storage_path),
      })),
    ),
    Promise.all(
      shotsRows.map(async (shot) => {
        const rawPrompts = Array.isArray(shot.image_prompts)
          ? shot.image_prompts.filter(
              (p): p is string => typeof p === "string" && p.trim().length > 0,
            )
          : []
        const normalizedPrompts =
          rawPrompts.length > 0
            ? rawPrompts
            : shot.image_prompt
                ? [shot.image_prompt]
                : []

        const rawFramePaths = Array.isArray(shot.generated_frame_paths)
          ? shot.generated_frame_paths.filter(
              (p): p is string => typeof p === "string" && p.trim().length > 0,
            )
          : []
        const normalizedFramePaths =
          rawFramePaths.length > 0
            ? rawFramePaths
            : [shot.start_frame_path, shot.end_frame_path].filter(
                (p): p is string => Boolean(p),
              )

        const [startUrl, endUrl, videoUrl, voiceoverUrl, frameUrls] =
          await Promise.all([
            signAdPath(shot.start_frame_path),
            signAdPath(shot.end_frame_path),
            signAdPath(shot.video_path),
            signAdPath(shot.voiceover_path),
            Promise.all(normalizedFramePaths.map((p) => signAdPath(p))),
          ])

        const voiceoverStatus = AD_SHOT_VOICEOVER_STATUSES.includes(
          shot.voiceover_status as AdShotVoiceoverStatus,
        )
          ? (shot.voiceover_status as AdShotVoiceoverStatus)
          : "pending"
        const voiceoverDuration = Number(shot.voiceover_duration_sec)

        return {
          ...shot,
          include_product_photo: shot.include_product_photo ?? true,
          image_prompts: normalizedPrompts,
          generated_frame_paths: normalizedFramePaths,
          audio_volume: Number(shot.audio_volume ?? 1),
          voiceover_text:
            typeof shot.voiceover_text === "string" ? shot.voiceover_text : "",
          voiceover_path: shot.voiceover_path ?? null,
          voiceover_status: voiceoverStatus,
          voiceover_error: shot.voiceover_error ?? null,
          voiceover_duration_sec:
            shot.voiceover_duration_sec != null &&
            Number.isFinite(voiceoverDuration)
              ? voiceoverDuration
              : null,
          transition_style: (
            AD_JSON2VIDEO_TRANSITION_STYLES as readonly string[]
          ).includes(String(shot.transition_style || ""))
            ? (shot.transition_style as AdTransitionStyle)
            : "fade",
          transition_duration_sec: Number.isFinite(
            Number(shot.transition_duration_sec),
          )
            ? Number(shot.transition_duration_sec)
            : 0.35,
          start_frame_url: startUrl,
          end_frame_url: endUrl,
          generated_frame_urls: frameUrls.filter((u): u is string => Boolean(u)),
          video_url: videoUrl,
          voiceover_url: voiceoverUrl,
        }
      }),
    ),
    latestRenderRaw?.output_path
      ? signAdPath(latestRenderRaw.output_path)
      : Promise.resolve(null),
  ])

  const shotsByScene = new Map<string, typeof shotsWithUrls>()
  for (const shot of shotsWithUrls) {
    const bucket = shotsByScene.get(shot.scene_id) ?? []
    bucket.push(shot)
    shotsByScene.set(shot.scene_id, bucket)
  }

  const scenes = scenesRows.map((scene) => ({
    ...scene,
    decor_id: scene.decor_id ?? null,
    character_ids: Array.isArray(scene.character_ids)
      ? scene.character_ids.filter(
          (id): id is string => typeof id === "string" && id.trim().length > 0,
        )
      : [],
    shots: shotsByScene.get(scene.id) ?? [],
  }))

  let latestRenderJob: AdProjectDetail["latestRenderJob"] = null
  if (latestRenderRaw) {
    const { webhook_token: _omit, ...rest } = latestRenderRaw
    void _omit
    latestRenderJob = {
      ...rest,
      output_url: renderOutputUrl,
    }
  }

  return {
    project: {
      ...normalizedProject,
      final_video_url: finalVideoUrl,
      soundtrack_url: soundtrackUrl,
    },
    decors: decorsWithUrls,
    characters: charactersWithUrls,
    assets: assetsWithUrls,
    scenes,
    latestRenderJob,
  }
}
