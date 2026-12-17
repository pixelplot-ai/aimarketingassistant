import { NextResponse } from "next/server"
import { z } from "zod"

import { voicePreviewText } from "@/lib/ads/elevenlabs"
import { requireAdminUser } from "@/lib/organizer/auth"
import { generateDialogueBuffer } from "@/services/ads/elevenlabs"

export const runtime = "nodejs"
export const maxDuration = 45

const previewSchema = z.object({
  voiceId: z.string().trim().min(1).max(120),
  language: z.string().trim().min(2).max(16).optional().default("ro"),
  creativeStyle: z.string().trim().max(60).optional(),
  text: z.string().trim().max(400).optional(),
})

export async function POST(request: Request) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const raw = await request.json().catch(() => ({}))
    const parsed = previewSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid preview request" },
        { status: 400 },
      )
    }

    const text =
      parsed.data.text && parsed.data.text.trim().length > 0
        ? parsed.data.text.trim()
        : voicePreviewText(parsed.data.language)

    const buffer = await generateDialogueBuffer({
      voiceId: parsed.data.voiceId,
      text,
      language: parsed.data.language,
      creativeStyle: parsed.data.creativeStyle,
    })

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "no-store",
      },
    })
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate voice preview"
    const status = message.includes("rate limit") ? 429 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
