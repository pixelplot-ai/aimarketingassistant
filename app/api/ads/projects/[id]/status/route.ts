import { NextResponse } from "next/server"

import type { AdRenderJobRow, AdShotRow } from "@/lib/ads/types"
import { requireAdminUser } from "@/lib/organizer/auth"
import {
  applyAdOmniOutcome,
  getAdGeminiOmniTask,
} from "@/services/ads/gemini-omni"
import { reconcileAndPersistJson2VideoJob } from "@/services/ads/json2video"
import { loadAdProjectDetail } from "@/services/ads/project-loader"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 120

const SCRIPTING_STALE_MS = 5.5 * 60_000

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireAdminUser()
    if ("error" in auth) return auth.error

    const { id: projectId } = await context.params
    const admin = createAdminClient()

    const { data: project } = await admin
      .from("ad_projects")
      .select("id, status, updated_at")
      .eq("id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
    }

    if (project.status === "scripting") {
      const updatedMs = Date.parse(project.updated_at ?? "")
      if (
        Number.isFinite(updatedMs) &&
        Date.now() - updatedMs > SCRIPTING_STALE_MS
      ) {
        await admin
          .from("ad_projects")
          .update({
            status: "failed",
            error: "Script generation timed out. Please try again.",
          })
          .eq("id", projectId)
          .eq("user_id", auth.user.id)
      }
    }

    const [{ data: activeShots }, { data: activeRender }] = await Promise.all([
      admin
        .from("ad_shots")
        .select("id, project_id, user_id, version, provider_task_id, video_status")
        .eq("project_id", projectId)
        .in("video_status", ["queued", "processing"])
        .not("provider_task_id", "is", null),
      admin
        .from("ad_render_jobs")
        .select("id, project_id, user_id, provider_project_id, status")
        .eq("project_id", projectId)
        .in("status", ["queued", "processing"])
        .not("provider_project_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])

    await Promise.all([
      ...((activeShots ?? []) as Array<
        Pick<
          AdShotRow,
          "id" | "project_id" | "user_id" | "version" | "provider_task_id"
        >
      >).map(async (shot) => {
        if (!shot.provider_task_id) return
        try {
          const state = await getAdGeminiOmniTask(shot.provider_task_id)
          await applyAdOmniOutcome({
            shotId: shot.id,
            projectId: shot.project_id,
            userId: shot.user_id,
            version: shot.version,
            state,
          })
        } catch (err) {
          console.error("[ads] reconcile Omni shot failed:", shot.id, err)
        }
      }),
      activeRender
        ? reconcileAndPersistJson2VideoJob(
            activeRender as Pick<
              AdRenderJobRow,
              "id" | "project_id" | "user_id" | "provider_project_id" | "status"
            >,
          ).catch((err) => {
            console.error("[ads] reconcile JSON2Video failed:", err)
          })
        : Promise.resolve(),
    ])

    const detail = await loadAdProjectDetail({
      projectId,
      userId: auth.user.id,
    })
    return NextResponse.json(detail)
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Status check failed" },
      { status: 500 },
    )
  }
}
