import { NextResponse } from "next/server"

import {
  adCreativeRecipeSchema,
  adSettingsSchema,
  brandBriefSchema,
} from "@/lib/ads/schemas"
import type { AdAssetRow } from "@/lib/ads/types"
import { requireAdminUser } from "@/lib/organizer/auth"
import { generateAdConcept } from "@/services/ads/concept"
import { compileCreativeRecipe } from "@/services/ads/creative-compiler"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 300

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAdminUser()
    if ("error" in auth) return auth.error

    const { id: projectId } = await context.params
    const bodyRaw = (await request.json().catch(() => ({}))) as {
      shuffle?: boolean
    }
    const shuffle = Boolean(bodyRaw?.shuffle)

    const admin = createAdminClient()

    const { data: project, error: projectErr } = await admin
      .from("ad_projects")
      .select("id, user_id, brand_brief, settings, title, creative_recipe")
      .eq("id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (projectErr) {
      return NextResponse.json({ error: projectErr.message }, { status: 500 })
    }
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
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
    const parsedPrev = project.creative_recipe
      ? adCreativeRecipeSchema.safeParse(project.creative_recipe)
      : null

    const recipe = await compileCreativeRecipe({
      userId: auth.user.id,
      projectId,
      brandBrief,
      settings,
      hasProductPhotos,
      previousRecipe: parsedPrev?.success ? parsedPrev.data : null,
      shuffle,
    })

    const concept = await generateAdConcept({
      brandBrief,
      settings,
      selectedAssets,
      recipe,
    })

    const { error: updateErr } = await admin
      .from("ad_projects")
      .update({
        concept,
        creative_recipe: recipe,
        title: concept.title || project.title,
        error: null,
      })
      .eq("id", projectId)
      .eq("user_id", auth.user.id)

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 })
    }

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    console.error("[ads] concept generation error:", err)
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Concept generation failed",
      },
      { status: 500 },
    )
  }
}
