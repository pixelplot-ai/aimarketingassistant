/**
 * /api/webhooks/ads-gemini
 * POST - Dedicated Gemini Omni 1.2 webhook receiver for Ad Studio shots.
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"

import {
  applyAdOmniOutcome,
  getAdGeminiOmniTask,
  type AdOmniClipState,
} from "@/services/ads/gemini-omni"
import {
  GeminiWebhookVerificationError,
  verifyGeminiWebhook,
} from "@/services/gemini/webhookVerification"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 300

const errorCodeSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((val) => {
    if (typeof val === "number" && Number.isFinite(val)) return String(val)
    if (typeof val === "string" && val.trim()) return val.trim()
    return undefined
  })

const webhookPayloadSchema = z
  .object({
    type: z.string().min(1),
    data: z
      .object({
        id: z.string().min(1),
        output_file_uri: z.string().nullish(),
        error_code: errorCodeSchema,
        error_message: z.string().nullish(),
      })
      .passthrough(),
  })
  .passthrough()

async function clipStateFromEvent(
  eventType: string,
  data: {
    output_file_uri?: string | null
    error_code?: string
    error_message?: string | null
  },
  providerTaskId: string,
): Promise<AdOmniClipState> {
  const msg = data.error_message?.trim() || ""
  const code = data.error_code?.trim() || ""
  const error =
    msg && code && !msg.includes(code) ? `${code}: ${msg}` : msg || code || null

  if (eventType === "interaction.failed") {
    return {
      status: "failed",
      outputUrl: null,
      outputBase64: null,
      error: error || "Generation failed",
    }
  }
  if (eventType === "interaction.cancelled") {
    return {
      status: "canceled",
      outputUrl: null,
      outputBase64: null,
      error: error || "Generation canceled",
    }
  }
  if (eventType === "video.generated" || eventType === "interaction.completed") {
    const uri = data.output_file_uri?.trim() || ""
    if (uri) {
      return {
        status: "succeeded",
        outputUrl: uri,
        outputBase64: null,
        error: null,
      }
    }
    return getAdGeminiOmniTask(providerTaskId)
  }

  return {
    status: "processing",
    outputUrl: null,
    outputBase64: null,
    error: null,
  }
}

export async function POST(request: NextRequest) {
  let rawBody: string
  try {
    rawBody = await request.text()
  } catch {
    return NextResponse.json(
      { error: "Failed to read request body" },
      { status: 400 },
    )
  }

  try {
    await verifyGeminiWebhook({
      signature: request.headers.get("webhook-signature"),
      id: request.headers.get("webhook-id"),
      timestamp: request.headers.get("webhook-timestamp"),
      rawBody,
    })
  } catch (error) {
    if (error instanceof GeminiWebhookVerificationError) {
      const unavailable = error.message === "Webhook verification unavailable"
      return NextResponse.json(
        { error: unavailable ? "Webhook verification unavailable" : "Invalid signature" },
        { status: unavailable ? 500 : 400 },
      )
    }
    return NextResponse.json(
      { error: "Webhook verification unavailable" },
      { status: 500 },
    )
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const parsed = webhookPayloadSchema.safeParse(parsedJson)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 })
  }

  const providerTaskId = parsed.data.data.id
  const eventType = parsed.data.type

  try {
    const admin = createAdminClient()
    const { data: shot } = await admin
      .from("ad_shots")
      .select("id, project_id, user_id, video_status, version")
      .eq("provider_task_id", providerTaskId)
      .maybeSingle()

    if (!shot) {
      return NextResponse.json({ received: true, outcome: "ignored_unknown_shot" })
    }

    if (shot.video_status === "succeeded" || shot.video_status === "failed") {
      return NextResponse.json({ received: true, outcome: "ignored_already_final" })
    }

    const state = await clipStateFromEvent(
      eventType,
      parsed.data.data,
      providerTaskId,
    )

    const outcome = await applyAdOmniOutcome({
      shotId: shot.id,
      projectId: shot.project_id,
      userId: shot.user_id,
      version: shot.version,
      state,
    })

    return NextResponse.json({ received: true, outcome })
  } catch (err) {
    console.error("[ads-gemini] webhook error:", err)
    return NextResponse.json(
      { error: "Failed to process webhook" },
      { status: 500 },
    )
  }
}
