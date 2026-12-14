import { NextResponse } from "next/server"

import { adSettingsSchema, brandBriefSchema } from "@/lib/ads/schemas"
import { requireAdminUser } from "@/lib/organizer/auth"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { recommendCreativePair } from "@/services/ads/recommend"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 45

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(_request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id: projectId } = await context.params
    const admin = createAdminClient()
    const { data: project, error } = await admin
      .from("ad_projects")
      .select("id, brand_brief, settings")
      .eq("id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
    }

    const settings = adSettingsSchema.parse(project.settings ?? {})
    if (settings.recommendation) {
      const detail = await loadAdProjectDetail({
        projectId,
        userId: auth.user.id,
      })
      return NextResponse.json(detail)
    }

    const recommendation = await recommendCreativePair({
      brandBrief: brandBriefSchema.parse(project.brand_brief ?? {}),
    })

    const nextSettings = adSettingsSchema.parse({
      ...settings,
      creativeStyle: recommendation.creativeStyle,
      creativeApproach: recommendation.creativeApproach,
      recommendation,
    })

    const { error: updateError } = await admin
      .from("ad_projects")
      .update({ settings: nextSettings })
      .eq("id", projectId)
      .eq("user_id", auth.user.id)

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 })
    }

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    console.error("[ads] creative recommendation error:", err)
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not recommend a creative pair",
      },
      { status: 500 },
    )
  }
}
