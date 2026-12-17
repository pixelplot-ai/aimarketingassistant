import { NextResponse } from "next/server"

import {
  adCharacterPlateSchema,
  adDecorPlateSchema,
  adSettingsSchema,
  brandBriefSchema,
  patchAdProjectSchema,
  soundBibleSchema,
  visualBibleSchema,
} from "@/lib/ads/schemas"
import { requireAdminUser } from "@/lib/organizer/auth"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id } = await context.params
    const detail = await loadAdProjectDetail({
      projectId: id,
      userId: auth.user.id,
    })
    if (!detail) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
    }
    return NextResponse.json(detail)
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal error" },
      { status: 500 },
    )
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id } = await context.params
    const json = await request.json()
    const parsed = patchAdProjectSchema.safeParse(json)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
        { status: 400 },
      )
    }

    const admin = createAdminClient()
    const { data: existing, error: readErr } = await admin
      .from("ad_projects")
      .select(
        "id, brand_brief, settings, visual_bible, sound_bible, scene_decors, scene_characters, title, source_url",
      )
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (readErr) {
      return NextResponse.json({ error: readErr.message }, { status: 500 })
    }
    if (!existing) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
    }

    const updates: Record<string, unknown> = {}
    if (parsed.data.title !== undefined) updates.title = parsed.data.title
    if (parsed.data.sourceUrl !== undefined) {
      updates.source_url = parsed.data.sourceUrl
    }
    if (parsed.data.brandBrief) {
      updates.brand_brief = brandBriefSchema.parse({
        ...(existing.brand_brief ?? {}),
        ...parsed.data.brandBrief,
      })
    }
    const prevSettings = adSettingsSchema.parse(existing.settings ?? {})
    let voiceIdChanged = false
    if (parsed.data.settings) {
      const nextSettings = adSettingsSchema.parse({
        ...(existing.settings ?? {}),
        ...parsed.data.settings,
      })
      voiceIdChanged =
        Boolean(nextSettings.voiceId) &&
        nextSettings.voiceId !== prevSettings.voiceId
      updates.settings = nextSettings
    }
    if (parsed.data.visualBible) {
      updates.visual_bible = visualBibleSchema.parse({
        ...(existing.visual_bible ?? {}),
        ...parsed.data.visualBible,
      })
    }
    if (parsed.data.soundBible) {
      updates.sound_bible = soundBibleSchema.parse({
        ...(existing.sound_bible ?? {}),
        ...parsed.data.soundBible,
      })
    }
    if (parsed.data.soundtrackDurationSec !== undefined) {
      updates.soundtrack_duration_sec =
        Math.round(parsed.data.soundtrackDurationSec * 10) / 10
    }
    if (parsed.data.soundtrackStartSec !== undefined) {
      updates.soundtrack_start_sec =
        Math.round(parsed.data.soundtrackStartSec * 10) / 10
    }
    if (parsed.data.soundtrackVolume !== undefined) {
      updates.soundtrack_volume =
        Math.round(parsed.data.soundtrackVolume * 10) / 10
    }
    if (parsed.data.concept !== undefined) {
      updates.concept = parsed.data.concept
    }
    if (parsed.data.sceneDecors !== undefined) {
      const currentDecors = Array.isArray(existing.scene_decors)
        ? existing.scene_decors
            .map((item) => adDecorPlateSchema.safeParse(item))
            .filter((r) => r.success)
            .map((r) => r.data)
        : []
      const patchById = new Map(
        parsed.data.sceneDecors.map((item) => [item.id, item]),
      )
      updates.scene_decors = currentDecors.map((decor) => {
        const patch = patchById.get(decor.id)
        if (!patch) return decor
        return adDecorPlateSchema.parse({
          ...decor,
          name: patch.name ?? decor.name,
          description: patch.description ?? decor.description,
          imagePrompt: patch.imagePrompt ?? decor.imagePrompt,
        })
      })
    }
    if (parsed.data.sceneCharacters !== undefined) {
      const currentCharacters = Array.isArray(existing.scene_characters)
        ? existing.scene_characters
            .map((item) => adCharacterPlateSchema.safeParse(item))
            .filter((r) => r.success)
            .map((r) => r.data)
        : []
      const patchById = new Map(
        parsed.data.sceneCharacters.map((item) => [item.id, item]),
      )
      updates.scene_characters = currentCharacters.map((character) => {
        const patch = patchById.get(character.id)
        if (!patch) return character
        return adCharacterPlateSchema.parse({
          ...character,
          name: patch.name ?? character.name,
          description: patch.description ?? character.description,
          imagePrompt: patch.imagePrompt ?? character.imagePrompt,
        })
      })
    }

    if (Object.keys(updates).length > 0) {
      const { error: updateErr } = await admin
        .from("ad_projects")
        .update(updates)
        .eq("id", id)
        .eq("user_id", auth.user.id)
      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 })
      }
    }

    if (voiceIdChanged) {
      await admin
        .from("ad_shots")
        .update({
          voiceover_status: "pending",
          voiceover_error: null,
        })
        .eq("project_id", id)
        .eq("user_id", auth.user.id)
        .neq("voiceover_text", "")
    }

    if (parsed.data.assetUpdates?.length) {
      await Promise.all(
        parsed.data.assetUpdates.map(async (item) => {
          const assetPatch: Record<string, unknown> = {}
          if (item.kind !== undefined) assetPatch.kind = item.kind
          if (item.label !== undefined) assetPatch.label = item.label
          if (item.isSelected !== undefined) {
            assetPatch.is_selected = item.isSelected
          }
          if (Object.keys(assetPatch).length === 0) return
          await admin
            .from("ad_assets")
            .update(assetPatch)
            .eq("id", item.id)
            .eq("project_id", id)
            .eq("user_id", auth.user.id)
        }),
      )
    }

    const detail = await loadAdProjectDetail({
      projectId: id,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal error" },
      { status: 500 },
    )
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  const { id } = await context.params
  const { error } = await auth.supabase
    .from("ad_projects")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ deleted: true })
}
