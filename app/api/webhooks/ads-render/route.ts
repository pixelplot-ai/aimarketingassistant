/**
 * /api/webhooks/ads-render
 * POST - JSON2Video completion callback.
 *
 * JSON2Video does not sign webhook requests, so we:
 * 1. Validate the per-job random token via timingSafeEqual.
 * 2. Never trust URLs in the request body — instead query JSON2Video's
 *    GET /v2/movies?project=... with our server API key and download the
 *    verified MP4 into Supabase Storage.
 */

import { timingSafeEqual } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"

import { reconcileAndPersistJson2VideoJob } from "@/services/ads/json2video"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 300

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export async function POST(request: NextRequest) {
  const jobId = request.nextUrl.searchParams.get("jobId")?.trim() || ""
  const token = request.nextUrl.searchParams.get("token")?.trim() || ""

  if (!jobId || !token) {
    return NextResponse.json({ error: "Missing webhook parameters" }, { status: 400 })
  }

  try {
    const admin = createAdminClient()
    const { data: job } = await admin
      .from("ad_render_jobs")
      .select("id, project_id, user_id, provider_project_id, webhook_token, status")
      .eq("id", jobId)
      .maybeSingle()

    if (!job) {
      return NextResponse.json({ received: true, outcome: "ignored_unknown_job" })
    }

    if (!safeTokenEquals(job.webhook_token, token)) {
      return NextResponse.json({ error: "Invalid webhook token" }, { status: 401 })
    }

    if (job.status === "succeeded" || job.status === "failed") {
      return NextResponse.json({ received: true, outcome: "ignored_already_final" })
    }

    const outcome = await reconcileAndPersistJson2VideoJob(job)
    return NextResponse.json({ received: true, outcome })
  } catch (err) {
    console.error("[ads-render] webhook error:", err)
    return NextResponse.json(
      { error: "Failed to process render webhook" },
      { status: 500 },
    )
  }
}
