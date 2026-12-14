import { NextResponse } from "next/server"

import {
  adSettingsSchema,
  brandBriefSchema,
  createAdProjectSchema,
} from "@/lib/ads/schemas"
import { requireAdminUser } from "@/lib/organizer/auth"
import { extractBrandAndAssetsFromUrl } from "@/services/ads/scraper"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 60

export async function GET() {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  const { data, error } = await auth.supabase
    .from("ad_projects")
    .select(
      "id, title, source_url, status, brand_brief, settings, final_video_path, created_at, updated_at",
    )
    .eq("user_id", auth.user.id)
    .order("updated_at", { ascending: false })
    .limit(50)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ projects: data ?? [] })
}

export async function POST(request: Request) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const json = await request.json()
    const parsed = createAdProjectSchema.safeParse(json)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 },
      )
    }

    const sourceUrl = parsed.data.sourceUrl?.trim() || null
    const defaultSettings = adSettingsSchema.parse({})
    const defaultBrief = brandBriefSchema.parse({})

    const { data: created, error: insertError } = await auth.supabase
      .from("ad_projects")
      .insert({
        user_id: auth.user.id,
        source_url: sourceUrl,
        title: parsed.data.title?.trim() || (sourceUrl ? "Extracting..." : "New Ad"),
        status: "draft",
        brand_brief: defaultBrief,
        settings: defaultSettings,
      })
      .select("id")
      .single()

    if (insertError || !created) {
      return NextResponse.json(
        { error: insertError?.message ?? "Could not create project" },
        { status: 500 },
      )
    }

    const warnings: string[] = []

    if (sourceUrl) {
      try {
        const extracted = await extractBrandAndAssetsFromUrl({
          sourceUrl,
          userId: auth.user.id,
          projectId: created.id,
        })
        warnings.push(...extracted.warnings)

        const admin = createAdminClient()
        await admin
          .from("ad_projects")
          .update({
            title: parsed.data.title?.trim() || extracted.title,
            brand_brief: extracted.brandBrief,
            status: "extracted",
          })
          .eq("id", created.id)

        if (extracted.assets.length > 0) {
          await admin.from("ad_assets").insert(
            extracted.assets.map((asset) => ({
              project_id: created.id,
              user_id: auth.user.id,
              kind: asset.kind,
              label: asset.label,
              storage_path: asset.storagePath,
              source_url: asset.sourceUrl,
              mime_type: asset.mimeType,
              is_selected: asset.isSelected,
              sort_order: asset.sortOrder,
            })),
          )
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "URL extraction failed"
        warnings.push(msg)
        const admin = createAdminClient()
        await admin
          .from("ad_projects")
          .update({
            title: parsed.data.title?.trim() || "New Ad",
            status: "extracted",
          })
          .eq("id", created.id)
      }
    }

    return NextResponse.json({
      projectId: created.id,
      warnings,
    })
  } catch (err) {
    console.error("[ads] create project error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal error" },
      { status: 500 },
    )
  }
}
