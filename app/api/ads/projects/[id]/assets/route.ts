import { NextRequest, NextResponse } from "next/server"

import { AD_ASSET_KINDS, type AdAssetKind } from "@/lib/ads/constants"
import { adCharacterPlateSchema } from "@/lib/ads/schemas"
import { requireAdminUser } from "@/lib/organizer/auth"
import {
  extFromMime,
  signAdPath,
  sniffImageMime,
  uploadAdFile,
} from "@/services/ads/storage"
import { createAdminClient } from "@/services/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 60

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  try {
    const { id: projectId } = await context.params
    const admin = createAdminClient()

    const { data: project } = await admin
      .from("ad_projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", auth.user.id)
      .maybeSingle()

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 })
    }

    const formData = await request.formData()
    const file = formData.get("file")
    const rawKind = String(formData.get("kind") || "product_packshot")
    const label = String(formData.get("label") || "").trim().slice(0, 140)

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required" }, { status: 400 })
    }
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Image must be under 10 MB." },
        { status: 400 },
      )
    }

    const bytes = Buffer.from(await file.arrayBuffer())
    const mimeType = sniffImageMime(bytes, file.type)
    if (!mimeType) {
      return NextResponse.json(
        { error: "Only JPEG, PNG, and WebP images are supported." },
        { status: 400 },
      )
    }

    const kind: AdAssetKind = (AD_ASSET_KINDS as readonly string[]).includes(
      rawKind,
    )
      ? (rawKind as AdAssetKind)
      : "product_packshot"

    const ext = extFromMime(mimeType)
    const storagePath = `${auth.user.id}/${projectId}/assets/upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`

    await uploadAdFile({
      path: storagePath,
      bytes,
      contentType: mimeType,
    })

    const { count } = await admin
      .from("ad_assets")
      .select("id", { count: "exact", head: true })
      .eq("project_id", projectId)

    const { data: asset, error: insertErr } = await admin
      .from("ad_assets")
      .insert({
        project_id: projectId,
        user_id: auth.user.id,
        kind,
        label: label || file.name.replace(/\.[^.]+$/, "").slice(0, 120),
        storage_path: storagePath,
        mime_type: mimeType,
        is_selected: true,
        sort_order: (count ?? 0) + 1,
      })
      .select("*")
      .single()

    if (insertErr || !asset) {
      return NextResponse.json(
        { error: insertErr?.message ?? "Could not save asset" },
        { status: 500 },
      )
    }

    const characterId = String(formData.get("characterId") || "").trim()
    if (characterId && kind === "character_sheet") {
      const { data: current } = await admin
        .from("ad_projects")
        .select("scene_characters")
        .eq("id", projectId)
        .eq("user_id", auth.user.id)
        .maybeSingle()
      const characters = Array.isArray(current?.scene_characters)
        ? current.scene_characters
            .map((item) => adCharacterPlateSchema.safeParse(item))
            .filter((result) => result.success)
            .map((result) => result.data)
        : []
      if (characters.some((character) => character.id === characterId)) {
        await admin
          .from("ad_projects")
          .update({
            scene_characters: characters.map((character) =>
              character.id === characterId
                ? {
                    ...character,
                    imagePath: storagePath,
                    imageStatus: "ready",
                    imageError: null,
                    imageSource: "upload",
                  }
                : character,
            ),
          })
          .eq("id", projectId)
          .eq("user_id", auth.user.id)
      }
    }

    const signed_url = await signAdPath(asset.storage_path)
    return NextResponse.json({ asset: { ...asset, signed_url } })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 },
    )
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await requireAdminUser()
  if ("error" in auth) return auth.error

  const { id: projectId } = await context.params
  const assetId = request.nextUrl.searchParams.get("assetId")?.trim()
  if (!assetId) {
    return NextResponse.json({ error: "assetId is required" }, { status: 400 })
  }

  const { error } = await auth.supabase
    .from("ad_assets")
    .delete()
    .eq("id", assetId)
    .eq("project_id", projectId)
    .eq("user_id", auth.user.id)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ deleted: true })
}
