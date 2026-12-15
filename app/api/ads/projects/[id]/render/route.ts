import { NextResponse } from "next/server"

import { adSettingsSchema, brandBriefSchema } from "@/lib/ads/schemas"
import type { AdAssetRow, AdSceneRow, AdShotRow } from "@/lib/ads/types"
import { requireAdminUser } from "@/lib/organizer/auth"
import {
  buildJson2VideoManifest,
  generateRenderWebhookToken,
  startJson2VideoRender,
} from "@/services/ads/json2video"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 60

type RouteContext = {
  params: Promise<{ id: string }>
}

function readMixNumber(
  value: unknown,
  min: number,
  max: number,
): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return null
  return Math.round(Math.min(max, Math.max(min, parsed)) * 10) / 10
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id: projectId } = await context.params
    const body = (await request.json().catch(() => ({}))) as {
      soundtrackDurationSec?: unknown
      soundtrackStartSec?: unknown
      soundtrackVolume?: unknown
    }
    const admin = createAdminClient()

    const { data: project, error: projErr } = await admin
      .from("ad_projects")
      .select(
        "id, user_id, brand_brief, settings, soundtrack_path, soundtrack_status, soundtrack_duration_sec, soundtrack_start_sec, soundtrack_volume",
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

    const [{ data: scenesRaw }, { data: shotsRaw }, { data: logoAsset }] =
      await Promise.all([
        admin
          .from("ad_scenes")
          .select("id, role")
          .eq("project_id", projectId),
        admin
          .from("ad_shots")
          .select("*")
          .eq("project_id", projectId)
          .order("order_index", { ascending: true }),
        admin
          .from("ad_assets")
          .select("*")
          .eq("project_id", projectId)
          .eq("kind", "brand_logo")
          .eq("is_selected", true)
          .order("sort_order", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ])

    const brandingSceneIds = new Set(
      ((scenesRaw ?? []) as Array<Pick<AdSceneRow, "id" | "role">>)
        .filter((s) => s.role === "branding")
        .map((s) => s.id),
    )
    const shots = (shotsRaw ?? []) as AdShotRow[]
    if (shots.length === 0) {
      return NextResponse.json(
        { error: "Project has no shots to render." },
        { status: 400 },
      )
    }

    const unready = shots.filter(
      (s) => s.video_status !== "succeeded" || !s.video_path,
    )
    if (unready.length > 0) {
      return NextResponse.json(
        {
          error: `${unready.length} shot(s) do not have a finished video clip yet.`,
        },
        { status: 400 },
      )
    }

    const brandBrief = brandBriefSchema.parse(project.brand_brief ?? {})
    const settings = adSettingsSchema.parse(project.settings ?? {})
    const webhookToken = generateRenderWebhookToken()

    const { data: renderJob, error: jobInsertErr } = await admin
      .from("ad_render_jobs")
      .insert({
        project_id: projectId,
        user_id: auth.user.id,
        provider: "json2video",
        webhook_token: webhookToken,
        status: "queued",
      })
      .select("id")
      .single()

    if (jobInsertErr || !renderJob) {
      return NextResponse.json(
        { error: jobInsertErr?.message ?? "Could not create render job" },
        { status: 500 },
      )
    }

    try {
      const manifest = await buildJson2VideoManifest({
        renderJobId: renderJob.id,
        webhookToken,
        brandBrief,
        settings,
        shots,
        brandingSceneIds,
        logoPath: (logoAsset as AdAssetRow | null)?.storage_path ?? null,
        soundtrackPath:
          project.soundtrack_status === "ready"
            ? (project.soundtrack_path as string | null)
            : null,
        soundtrackDurationSec:
          readMixNumber(body.soundtrackDurationSec, 1, 180) ??
          (Number(project.soundtrack_duration_sec) || null),
        soundtrackStartSec:
          readMixNumber(body.soundtrackStartSec, 0, 600) ??
          (Number(project.soundtrack_start_sec) || 0),
        soundtrackVolume:
          readMixNumber(body.soundtrackVolume, 0, 100) ??
          (Number.isFinite(Number(project.soundtrack_volume))
            ? Number(project.soundtrack_volume)
            : 32),
      })

      const started = await startJson2VideoRender(manifest)

      await admin
        .from("ad_render_jobs")
        .update({
          provider_project_id: started.providerProjectId,
          manifest,
          status: "processing",
        })
        .eq("id", renderJob.id)

      await admin
        .from("ad_projects")
        .update({ status: "rendering", error: null })
        .eq("id", projectId)
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to start JSON2Video render"
      await admin
        .from("ad_render_jobs")
        .update({ status: "failed", error: msg })
        .eq("id", renderJob.id)
      return NextResponse.json({ error: msg }, { status: 502 })
    }

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    console.error("[ads] render error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Render failed" },
      { status: 500 },
    )
  }
}
