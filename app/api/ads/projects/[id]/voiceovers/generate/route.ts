import { NextResponse } from "next/server"
import { z } from "zod"

import { adSettingsSchema } from "@/lib/ads/schemas"
import type { AdShotRow } from "@/lib/ads/types"
import { requireAdminUser } from "@/lib/organizer/auth"
import { generateShotVoiceovers } from "@/services/ads/elevenlabs"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 180

const requestSchema = z.object({
  shotId: z.string().uuid().optional(),
})

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id: projectId } = await context.params
    const raw = await request.json().catch(() => ({}))
    const parsed = requestSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 },
      )
    }

    const admin = createAdminClient()
    const { data: project, error: projErr } = await admin
      .from("ad_projects")
      .select("id, user_id, settings")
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
    if (!settings.voiceId) {
      return NextResponse.json(
        { error: "Select an ElevenLabs voice in the Voice step first." },
        { status: 400 },
      )
    }

    const { data: shotsRaw, error: shotsErr } = await admin
      .from("ad_shots")
      .select("*")
      .eq("project_id", projectId)
      .order("order_index", { ascending: true })

    if (shotsErr) {
      return NextResponse.json({ error: shotsErr.message }, { status: 500 })
    }

    const allShots = (shotsRaw ?? []) as AdShotRow[]
    const targetIds = parsed.data.shotId
      ? new Set(allShots.filter((s) => s.id === parsed.data.shotId).map((s) => s.id))
      : new Set(allShots.map((s) => s.id))

    if (targetIds.size === 0) {
      return NextResponse.json(
        { error: "No matching shots found." },
        { status: 404 },
      )
    }

    await generateShotVoiceovers({
      allShotsOrdered: allShots,
      targetShotIds: targetIds,
      voiceId: settings.voiceId,
      language: settings.language,
      creativeStyle: settings.creativeStyle,
      userId: auth.user.id,
      projectId,
    })

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    console.error("[ads] generate voiceovers error:", err)
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Voiceover generation failed",
      },
      { status: 500 },
    )
  }
}
