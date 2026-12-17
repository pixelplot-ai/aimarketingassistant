import { NextResponse } from "next/server"

import {
  AD_SHOT_MAX_SEC,
  AD_SHOT_MIN_SEC,
} from "@/lib/ads/constants"
import { patchAdShotSchema } from "@/lib/ads/schemas"
import { requireAdminUser } from "@/lib/organizer/auth"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"

type RouteContext = {
  params: Promise<{ id: string; shotId: string }>
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id: projectId, shotId } = await context.params
    const json = await request.json()
    const parsed = patchAdShotSchema.safeParse(json)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid shot update" },
        { status: 400 },
      )
    }

    const admin = createAdminClient()
    const { data: currentShot } = await admin
      .from("ad_shots")
      .select("id, duration_sec, omni_mode")
      .eq("id", shotId)
      .eq("project_id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (!currentShot) {
      return NextResponse.json({ error: "Shot not found" }, { status: 404 })
    }

    const maxDuration = AD_SHOT_MAX_SEC
    const nextDuration = parsed.data.durationSec ?? currentShot.duration_sec
    if (nextDuration < AD_SHOT_MIN_SEC || nextDuration > maxDuration) {
      return NextResponse.json(
        {
          error: `Shot duration must be between ${AD_SHOT_MIN_SEC}s and ${maxDuration}s.`,
        },
        { status: 400 },
      )
    }

    const updates: Record<string, unknown> = {}
    if (parsed.data.durationSec !== undefined) {
      updates.duration_sec = parsed.data.durationSec
    }
    if (parsed.data.omniMode !== undefined) {
      updates.omni_mode = parsed.data.omniMode
    }
    if (parsed.data.includeProductPhoto !== undefined) {
      updates.include_product_photo = parsed.data.includeProductPhoto
    }
    if (parsed.data.cameraMovement !== undefined) {
      updates.camera_movement = parsed.data.cameraMovement
    }
    if (parsed.data.imagePrompt !== undefined) {
      updates.image_prompt = parsed.data.imagePrompt
    }
    if (parsed.data.endImagePrompt !== undefined) {
      updates.end_image_prompt = parsed.data.endImagePrompt
    }
    if (parsed.data.imagePrompts !== undefined) {
      const cleaned = parsed.data.imagePrompts
        .map((p) => p.trim())
        .filter(Boolean)
      updates.image_prompts = cleaned
      if (cleaned[0] !== undefined) {
        updates.image_prompt = cleaned[0]
      }
      updates.end_image_prompt = null
    }
    if (parsed.data.videoPrompt !== undefined) {
      updates.video_prompt = parsed.data.videoPrompt
    }
    if (parsed.data.audioDirection !== undefined) {
      updates.audio_direction = parsed.data.audioDirection
    }
    if (parsed.data.voiceoverText !== undefined) {
      const nextVo = parsed.data.voiceoverText.trim()
      updates.voiceover_text = nextVo
      if (!nextVo) {
        updates.voiceover_path = null
        updates.voiceover_status = "ready"
        updates.voiceover_error = null
        updates.voiceover_duration_sec = null
      } else {
        updates.voiceover_status = "pending"
        updates.voiceover_error = null
      }
    }
    if (parsed.data.overlayText !== undefined) {
      updates.overlay_text = parsed.data.overlayText
    }
    if (parsed.data.audioVolume !== undefined) {
      updates.audio_volume = parsed.data.audioVolume
    }
    if (parsed.data.transitionStyle !== undefined) {
      updates.transition_style = parsed.data.transitionStyle
    }
    if (parsed.data.transitionDurationSec !== undefined) {
      updates.transition_duration_sec = parsed.data.transitionDurationSec
    }
    if (parsed.data.refAssetIds !== undefined) {
      updates.ref_asset_ids = parsed.data.refAssetIds
    }
    if (parsed.data.seed !== undefined) {
      updates.seed = parsed.data.seed
    }

    if (Object.keys(updates).length > 0) {
      const { error: updateErr } = await admin
        .from("ad_shots")
        .update(updates)
        .eq("id", shotId)
        .eq("project_id", projectId)
        .eq("user_id", auth.user.id)

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 })
      }
    }

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Shot update failed" },
      { status: 500 },
    )
  }
}
