import { AD_STUDIO_BUCKET } from "@/lib/ads/constants"
import { createAdminClient } from "@/services/supabase/admin"

const DEFAULT_SIGNED_URL_SECONDS = 60 * 60 * 6
const MAX_IMAGE_BYTES = 15 * 1024 * 1024

export function sniffImageMime(bytes: Buffer, contentType = ""): string | null {
  const ct = contentType.toLowerCase()
  if (
    ct.includes("png") ||
    (bytes.length >= 4 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47)
  ) {
    return "image/png"
  }
  if (
    ct.includes("webp") ||
    (bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP")
  ) {
    return "image/webp"
  }
  if (
    ct.includes("jpeg") ||
    ct.includes("jpg") ||
    (bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff)
  ) {
    return "image/jpeg"
  }
  return null
}

export function extFromMime(mimeType: string): string {
  if (mimeType === "image/png") return "png"
  if (mimeType === "image/webp") return "webp"
  if (mimeType === "image/jpeg") return "jpg"
  if (mimeType === "video/mp4") return "mp4"
  if (mimeType === "video/quicktime") return "mov"
  return "bin"
}

export async function uploadAdFile(input: {
  path: string
  bytes: Buffer
  contentType: string
}): Promise<string> {
  const admin = createAdminClient()
  const { error } = await admin.storage
    .from(AD_STUDIO_BUCKET)
    .upload(input.path, input.bytes, {
      contentType: input.contentType,
      upsert: true,
    })

  if (error) {
    throw new Error(`Storage upload failed (${input.path}): ${error.message}`)
  }

  return input.path
}

export async function signAdPath(
  path: string | null | undefined,
  expiresIn = DEFAULT_SIGNED_URL_SECONDS,
): Promise<string | null> {
  if (!path) return null
  if (/^https?:\/\//i.test(path)) return path
  const admin = createAdminClient()
  const { data, error } = await admin.storage
    .from(AD_STUDIO_BUCKET)
    .createSignedUrl(path, expiresIn)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

export async function downloadAdFileBytes(
  path: string,
): Promise<{ bytes: Buffer; mimeType: string }> {
  const admin = createAdminClient()
  const { data, error } = await admin.storage
    .from(AD_STUDIO_BUCKET)
    .download(path)
  if (error || !data) {
    throw new Error(
      `Could not download storage file ${path}: ${error?.message ?? "unknown"}`,
    )
  }
  const bytes = Buffer.from(await data.arrayBuffer())
  const mimeType =
    sniffImageMime(bytes, data.type) || data.type || "application/octet-stream"
  return { bytes, mimeType }
}

export async function fetchRemoteImage(
  url: string,
): Promise<{ bytes: Buffer; mimeType: string } | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(12_000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
      },
    })
    if (!response.ok) return null
    const contentLength = Number(response.headers.get("content-length") || 0)
    if (contentLength > MAX_IMAGE_BYTES) return null

    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.length < 2500 || bytes.length > MAX_IMAGE_BYTES) {
      return null
    }

    const mimeType = sniffImageMime(
      bytes,
      response.headers.get("content-type") || "",
    )
    if (!mimeType) return null

    return { bytes, mimeType }
  } catch {
    return null
  }
}

const MAX_VISION_IMAGE_BYTES = 4 * 1024 * 1024

/**
 * Load up to 2 prioritized real product photos as Gemini generateContent inlineData parts
 * so Concept and Script LLMs inspect the actual container/format (can vs bottle vs box,
 * real colors, finish, opening mechanism) instead of hallucinating the wrong packaging.
 */
export async function loadAdProductVisionParts(
  assets: Array<{ kind: string; storage_path: string; label?: string }>,
  maxImages = 2,
): Promise<Array<{ inlineData: { mimeType: string; data: string } }>> {
  const priority: Record<string, number> = {
    product_packshot: 0,
    product_lifestyle: 1,
    product_angle: 2,
    other: 3,
  }
  const candidates = assets
    .filter(
      (a) =>
        a.kind !== "brand_logo" &&
        a.kind !== "character_sheet" &&
        Boolean(a.storage_path),
    )
    .sort((a, b) => (priority[a.kind] ?? 9) - (priority[b.kind] ?? 9))
    .slice(0, maxImages)

  const loaded = await Promise.all(
    candidates.map(async (asset) => {
      try {
        const file = await downloadAdFileBytes(asset.storage_path)
        if (
          !file.bytes.length ||
          file.bytes.length > MAX_VISION_IMAGE_BYTES ||
          !file.mimeType.startsWith("image/")
        ) {
          return null
        }
        return {
          inlineData: {
            mimeType: file.mimeType,
            data: file.bytes.toString("base64"),
          },
        }
      } catch {
        return null
      }
    }),
  )

  return loaded.filter(
    (
      item,
    ): item is { inlineData: { mimeType: string; data: string } } =>
      item !== null,
  )
}

/** Real uploaded presenter portraits. These lock identity; they are not redrawn. */
export async function loadAdAvatarVisionParts(
  assets: Array<{ kind: string; storage_path: string }>,
  maxImages = 2,
): Promise<Array<{ inlineData: { mimeType: string; data: string } }>> {
  const candidates = assets
    .filter((asset) => asset.kind === "character_sheet" && asset.storage_path)
    .slice(0, maxImages)

  const loaded = await Promise.all(
    candidates.map(async (asset) => {
      try {
        const file = await downloadAdFileBytes(asset.storage_path)
        if (
          !file.bytes.length ||
          file.bytes.length > MAX_VISION_IMAGE_BYTES ||
          !file.mimeType.startsWith("image/")
        ) {
          return null
        }
        return {
          inlineData: {
            mimeType: file.mimeType,
            data: file.bytes.toString("base64"),
          },
        }
      } catch {
        return null
      }
    }),
  )

  return loaded.filter(
    (item): item is { inlineData: { mimeType: string; data: string } } =>
      item !== null,
  )
}
