import { NextResponse } from "next/server"

import { requireAdminUser } from "@/lib/organizer/auth"
import { fetchElevenLabsVoices } from "@/services/ads/elevenlabs"

export const runtime = "nodejs"
export const maxDuration = 45

export async function GET() {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const voices = await fetchElevenLabsVoices()
    return NextResponse.json({ voices })
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load ElevenLabs voices"
    const status = message.includes("not configured") ? 500 : 502
    return NextResponse.json({ error: message }, { status })
  }
}
