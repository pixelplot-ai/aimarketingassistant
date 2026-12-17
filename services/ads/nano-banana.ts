import {
  AD_NANO_BANANA_MAX_CHAR_REFS,
  AD_NANO_BANANA_MAX_PRODUCT_REFS,
  type AdAspectRatio,
} from "@/lib/ads/constants"
import type { BrandBrief, VisualBible } from "@/lib/ads/schemas"
import { presentLogoReference } from "@/services/ads/logo-reference"
import {
  downloadAdFileBytes,
  extFromMime,
  sniffImageMime,
  uploadAdFile,
} from "@/services/ads/storage"
import { getGeminiApiKey } from "@/services/gemini/apiKey"

export const NANO_BANANA_MODEL = "gemini-nano-banana-3"
const INTERACTIONS_URL =
  "https://generativelanguage.googleapis.com/v1beta/interactions"

interface NanoBananaInteractionResponse {
  id?: string
  status?: string
  error?: { message?: string; code?: string | number }
  errors?: Array<{ message?: string; code?: string | number }>
  steps?: Array<{
    type?: string
    content?: Array<{
      type?: string
      data?: string
      uri?: string
      mime_type?: string
    }>
  }>
}

function readInteractionError(data: NanoBananaInteractionResponse): string | null {
  const list = data.errors?.length ? data.errors : data.error ? [data.error] : []
  for (const item of list) {
    const msg = item.message?.trim() || ""
    const code = item.code != null ? String(item.code).trim() : ""
    if (msg && code && !msg.includes(code)) return `${code}: ${msg}`
    if (msg || code) return msg || code
  }
  return null
}

async function extractOutputImage(
  data: NanoBananaInteractionResponse,
): Promise<{ bytes: Buffer; mimeType: string }> {
  const steps = data.steps ?? []
  const outputSteps = steps.filter((s) => s.type === "model_output")
  const searchSteps = outputSteps.length > 0 ? outputSteps : steps

  let chosen: { data?: string; uri?: string; mime_type?: string } | null = null
  for (const step of searchSteps) {
    for (const part of step.content ?? []) {
      if (part.type === "image" && (part.data || part.uri)) {
        chosen = part
      }
    }
  }

  if (!chosen) {
    throw new Error("Nano Banana 3 completed without returning an image.")
  }

  if (chosen.data) {
    const bytes = Buffer.from(chosen.data, "base64")
    const mimeType =
      sniffImageMime(bytes, chosen.mime_type || "") || "image/png"
    return { bytes, mimeType }
  }

  if (chosen.uri) {
    const headers: Record<string, string> = {}
    if (chosen.uri.includes("generativelanguage.googleapis.com")) {
      headers["x-goog-api-key"] = getGeminiApiKey()
    }
    const res = await fetch(chosen.uri, {
      headers,
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) {
      throw new Error(`Could not download Nano Banana output (${res.status}).`)
    }
    const bytes = Buffer.from(await res.arrayBuffer())
    const mimeType =
      sniffImageMime(bytes, res.headers.get("content-type") || "") ||
      "image/png"
    return { bytes, mimeType }
  }

  throw new Error("Nano Banana 3 returned an empty image part.")
}

async function callNanoBanana3(input: {
  prompt: string
  referenceImages: Array<{ bytes: Buffer; mimeType: string }>
  aspectRatio: AdAspectRatio
  thinkingLevel?: "minimal" | "medium" | "high"
}): Promise<{ bytes: Buffer; mimeType: string }> {
  const imageParts = input.referenceImages.map((img) => ({
    type: "image",
    data: img.bytes.toString("base64"),
    mime_type: img.mimeType,
  }))

  const body = {
    model: NANO_BANANA_MODEL,
    input: [
      ...imageParts,
      {
        type: "text",
        text: input.prompt,
      },
    ],
    generation_config: {
      thinking_level: input.thinkingLevel ?? "medium",
    },
    response_format: {
      type: "image",
      aspect_ratio: input.aspectRatio,
      mime_type: "image/png",
      image_size: "1K",
    },
  }

  const response = await fetch(INTERACTIONS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": getGeminiApiKey(),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  })

  const data = (await response.json()) as NanoBananaInteractionResponse
  if (!response.ok) {
    throw new Error(
      readInteractionError(data) ||
        `Nano Banana 3 request failed (${response.status}).`,
    )
  }

  const errMsg = readInteractionError(data)
  if (errMsg) {
    throw new Error(errMsg)
  }

  return extractOutputImage(data)
}

function stripHexCodes(text: string): string {
  return text
    .replace(/\s*\(\s*#[0-9a-fA-F]{3,8}\s*\)/g, "")
    .replace(/\s+#[0-9a-fA-F]{3,8}\b/g, "")
    .replace(/#[0-9a-fA-F]{3,8}\b/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

export async function generateDecorPlate(input: {
  decorId: string
  decorName: string
  imagePrompt: string
  brandBrief: BrandBrief
  aspectRatio: AdAspectRatio
  userId: string
  projectId: string
}): Promise<{ storagePath: string; mimeType: string }> {
  const prompt = [
    `Master commercial environment / decor reference plate ("${input.decorName}").`,
    stripHexCodes(input.imagePrompt),
    `Brand color harmony (translate into natural material/light hues only — NEVER paint or write #hex codes anywhere): primary ${input.brandBrief.primaryColor}, accent ${input.brandBrief.accentColor}.`,
    "Render ONLY the empty physical location, architecture, furniture, surfaces, materials, and concrete lighting so multiple commercial shots can share this exact set seamlessly.",
    "No people, no hands, no invented products or packaging, no drawn brand logos, no text, no watermarks.",
    "Photorealistic commercial cinematography, natural imperfections, zero CGI sheen.",
  ].join("\n")

  const image = await callNanoBanana3({
    prompt,
    referenceImages: [],
    aspectRatio: input.aspectRatio,
    thinkingLevel: "high",
  })

  const ext = extFromMime(image.mimeType)
  const storagePath = `${input.userId}/${input.projectId}/decors/${input.decorId}-${Date.now()}.${ext}`
  await uploadAdFile({
    path: storagePath,
    bytes: image.bytes,
    contentType: image.mimeType,
  })
  return { storagePath, mimeType: image.mimeType }
}

export async function generateCharacterPlate(input: {
  characterId: string
  characterName: string
  imagePrompt: string
  brandBrief: BrandBrief
  userId: string
  projectId: string
}): Promise<{ storagePath: string; mimeType: string }> {
  const prompt = [
    `Master commercial casting identity portrait of ONE original, non-celebrity person ("${input.characterName}").`,
    stripHexCodes(input.imagePrompt),
    `Brand color harmony (material/wardrobe hue only — NEVER paint #hex text): primary ${input.brandBrief.primaryColor}, accent ${input.brandBrief.accentColor}.`,
    "Clean neutral studio portrait (front three-quarter upper body view) with natural even lighting, sharp facial features, realistic skin texture, clear hairstyle, and visible wardrobe details so this exact person stays identical across every scene where they appear.",
    "No text, no drawn logos, no watermarks, no split collage borders.",
  ].join("\n")

  const image = await callNanoBanana3({
    prompt,
    referenceImages: [],
    aspectRatio: "9:16",
    thinkingLevel: "high",
  })

  const ext = extFromMime(image.mimeType)
  const storagePath = `${input.userId}/${input.projectId}/characters/${input.characterId}-${Date.now()}.${ext}`
  await uploadAdFile({
    path: storagePath,
    bytes: image.bytes,
    contentType: image.mimeType,
  })
  return { storagePath, mimeType: image.mimeType }
}

export async function generatePresenterCharacterSheet(input: {
  brandBrief: BrandBrief
  visualBible: VisualBible
  presenterDescription: string
  userId: string
  projectId: string
}): Promise<{ storagePath: string; mimeType: string }> {
  const prompt = [
    "Create a photorealistic commercial casting reference sheet of ONE original, non-celebrity adult presenter.",
    `Presenter description: ${input.presenterDescription || `Relatable adult matching target audience (${input.brandBrief.targetAudience || "modern consumer"})`}.`,
    `Wardrobe & styling: ${input.visualBible.wardrobeAndProps || "Clean contemporary wardrobe matching the brand palette"}.`,
    `Brand color palette: ${input.visualBible.colorPalette || input.brandBrief.primaryColor}.`,
    "Show a clean neutral studio portrait (front three-quarter upper body view) with natural even lighting, sharp facial features, clear hairstyle, and visible wardrobe collar/layer details so the exact same person can be kept consistent across multiple commercial shots.",
    "No text, no logos, no watermarks, no split collage borders.",
  ].join("\n")

  const image = await callNanoBanana3({
    prompt,
    referenceImages: [],
    aspectRatio: "9:16",
    thinkingLevel: "medium",
  })

  const ext = extFromMime(image.mimeType)
  const storagePath = `${input.userId}/${input.projectId}/assets/character-sheet-${Date.now()}.${ext}`
  await uploadAdFile({
    path: storagePath,
    bytes: image.bytes,
    contentType: image.mimeType,
  })
  return { storagePath, mimeType: image.mimeType }
}

function buildStoryboardFramePrompt(input: {
  shotPrompt: string
  cameraMovement?: string
  visualBible: VisualBible
  brandBrief: BrandBrief
  hasDecorPlate: boolean
  decorName?: string
  hasStartFrameRef: boolean
  productRefCount: number
  characterRefCount: number
  characterNames?: string[]
  frameRole: "start" | "end" | "reference"
  frameIndex?: number
}): string {
  const refInstructions: string[] = []
  let cursor = 1

  if (input.hasDecorPlate) {
    refInstructions.push(
      `Attached image ${cursor} is the MASTER DECOR / ENVIRONMENT PLATE${input.decorName ? ` ("${input.decorName}")` : ""}. Preserve this EXACT physical location, architecture, furniture, surfaces, materials, lighting direction, shadow quality, and color palette. Do NOT invent a different room or contradicting lighting — only adjust camera framing/angle and stage the shot's subject and action inside this exact space.`,
    )
    cursor += 1
  }

  if (input.hasStartFrameRef) {
    refInstructions.push(
      `Attached image ${cursor} is the START FRAME (Frame 0) of this exact shot. Generate the closing END FRAME preserving the exact same room geometry, lighting, surfaces, and subject identity after the continuous transition described.`,
    )
    cursor += 1
  }

  if (input.productRefCount > 0) {
    const end = cursor + input.productRefCount - 1
    refInstructions.push(
      `Attached image(s) ${cursor} to ${end} are photographs of the REAL product (${input.brandBrief.productName || input.brandBrief.brandName}). The product in the frame must be this exact object: same shape, materials, colors, proportions, and label. Do not redesign it, replace it, or invent a similar product.`,
    )
    cursor = end + 1
  } else {
    refInstructions.push(
      "NO product reference photo is attached for this shot. Do NOT invent, draw, or show any physical product, bottle, box, packaging, or fake object. Focus strictly on the setting, atmosphere, lighting, and human action described.",
    )
  }

  if (input.characterRefCount > 0) {
    const end = cursor + input.characterRefCount - 1
    const namesNote = input.characterNames?.length
      ? ` (${input.characterNames.join(", ")})`
      : ""
    refInstructions.push(
      `Attached image(s) ${cursor} to ${end} show the exact character reference portrait(s)${namesNote} for this scene. Preserve their exact face, age, skin texture, hairstyle, and wardrobe identically without changing their identity or outfit.`,
    )
  }

  const roleHeader =
    input.frameRole === "start"
      ? "Commercial film opening still at t=0.0s (Frame 0, sharp focus, ZERO motion blur, poised BEFORE the main action finishes so forward animation flows naturally)."
      : "Commercial film static detail/prop reference plate (clean, sharp, zero motion blur — visual ingredient for reference-to-video, NOT an animated action frame)."

  const visualBibleFallback = !input.hasDecorPlate
    ? [
        "Shared Visual Bible (keep identical across every shot in this ad):",
        input.visualBible.worldDescription
          ? `- World & setting: ${input.visualBible.worldDescription}`
          : "",
        input.visualBible.lightingStyle
          ? `- Lighting: ${input.visualBible.lightingStyle}`
          : "",
        input.visualBible.colorPalette
          ? `- Color palette: ${input.visualBible.colorPalette}`
          : "",
        input.visualBible.cameraLensStyle
          ? `- Camera & lens: ${input.visualBible.cameraLensStyle}`
          : "",
      ]
    : [
        input.visualBible.cameraLensStyle
          ? `Film look & lens consistency: ${input.visualBible.cameraLensStyle}`
          : "",
      ]

  return [
    roleHeader,
    `Scene, static framing & t=0.0s composition: ${stripHexCodes(input.shotPrompt)}`,
    ...refInstructions,
    ...visualBibleFallback,
    input.productRefCount > 0 && input.visualBible.productFidelityRules
      ? `Product fidelity: ${stripHexCodes(input.visualBible.productFidelityRules)}`
      : "",
    "Do not draw a brand logo, wordmark, hex color code, app icon, or watermark anywhere in the frame — the real brand logo is overlaid separately without alteration.",
    "Photorealistic crisp still photograph with zero camera motion blur. No watermarks and no extra invented brand names.",
  ]
    .filter(Boolean)
    .join("\n")
}

export async function generateStoryboardFrame(input: {
  shotId: string
  frameRole: "start" | "end" | "reference"
  frameIndex?: number
  shotPrompt: string
  cameraMovement?: string
  visualBible: VisualBible
  brandBrief: BrandBrief
  aspectRatio: AdAspectRatio
  decorPlatePath?: string | null
  decorName?: string
  startFrameRefPath?: string | null
  productAssetPaths: string[]
  characterAssetPaths: string[]
  characterNames?: string[]
  userId: string
  projectId: string
  version: number
}): Promise<{ storagePath: string; mimeType: string }> {
  const reservedObjectSlots =
    (input.decorPlatePath ? 1 : 0) + (input.startFrameRefPath ? 1 : 0)
  const maxProductSlots = Math.max(
    0,
    AD_NANO_BANANA_MAX_PRODUCT_REFS - reservedObjectSlots,
  )
  const productPaths = input.productAssetPaths.slice(0, maxProductSlots)
  const characterPaths = input.characterAssetPaths.slice(
    0,
    AD_NANO_BANANA_MAX_CHAR_REFS,
  )

  const [decorImage, startFrameImage, productImages, characterImages] =
    await Promise.all([
      input.decorPlatePath
        ? downloadAdFileBytes(input.decorPlatePath)
        : Promise.resolve(null),
      input.startFrameRefPath
        ? downloadAdFileBytes(input.startFrameRefPath)
        : Promise.resolve(null),
      Promise.all(productPaths.map((p) => downloadAdFileBytes(p))),
      Promise.all(characterPaths.map((p) => downloadAdFileBytes(p))),
    ])

  const referenceImages = [
    ...(decorImage ? [decorImage] : []),
    ...(startFrameImage ? [startFrameImage] : []),
    ...productImages,
    ...characterImages,
  ]

  const prompt = buildStoryboardFramePrompt({
    shotPrompt: input.shotPrompt,
    cameraMovement: input.cameraMovement,
    visualBible: input.visualBible,
    brandBrief: input.brandBrief,
    hasDecorPlate: Boolean(decorImage),
    decorName: input.decorName,
    hasStartFrameRef: Boolean(startFrameImage),
    productRefCount: productImages.length,
    characterRefCount: characterImages.length,
    characterNames: input.characterNames,
    frameRole: input.frameRole,
    frameIndex: input.frameIndex,
  })

  const image = await callNanoBanana3({
    prompt,
    referenceImages,
    aspectRatio: input.aspectRatio,
    thinkingLevel: "high",
  })

  const ext = extFromMime(image.mimeType)
  const suffix =
    input.frameRole === "reference"
      ? `ref-${(input.frameIndex ?? 0) + 1}`
      : input.frameRole
  const storagePath = `${input.userId}/${input.projectId}/frames/${input.shotId}-${suffix}-v${input.version}-${Date.now()}.${ext}`
  await uploadAdFile({
    path: storagePath,
    bytes: image.bytes,
    contentType: image.mimeType,
  })

  return { storagePath, mimeType: image.mimeType }
}

/**
 * Dedicated Branding End-Card still (ported from pixelplot-reloaded):
 * Full-bleed tactile material field contrasting with the real brand logo centered large,
 * plus one clean short slogan underneath — no room, furniture, people, hands, or product.
 */
export async function generateBrandingEndCardFrame(input: {
  shotId: string
  shotPrompt: string
  brandBrief: BrandBrief
  aspectRatio: AdAspectRatio
  logoAssetPath: string | null
  userId: string
  projectId: string
  version: number
}): Promise<{ storagePath: string; mimeType: string }> {
  const referenceImages: Array<{ bytes: Buffer; mimeType: string }> = []
  let inkNote = ""

  if (input.logoAssetPath) {
    const rawLogo = await downloadAdFileBytes(input.logoAssetPath)
    const presented = await presentLogoReference(rawLogo.bytes)
    referenceImages.push({
      bytes: presented.bytes,
      mimeType: presented.mimeType,
    })
    inkNote =
      presented.ink === "dark"
        ? "The attached logo is DARK ink. Keep the full-bleed material field behind it LIGHT so the logo stays crisp and high-contrast."
        : "The attached logo is LIGHT ink. Keep the full-bleed material field behind it DARK so the logo stays crisp and high-contrast."
  }

  const palette = [input.brandBrief.primaryColor, input.brandBrief.accentColor]
    .map((c) => c?.trim())
    .filter(Boolean)
    .join(", ")

  const prompt = [
    "Premium advertising end card. One full-bleed tactile material field edge-to-edge, then a centered lockup.",
    referenceImages.length > 0
      ? "The attached image is the REAL brand logo. Copy that exact artwork into the center, large, with EVERY letter and shape intact. Do not replace it with a different icon, monogram, or symbol. A plain solid rectangle behind the mark in the reference is ONLY a contrast backing and is NOT part of the logo — do not copy that rectangle."
      : `Render a clean, refined centered brand mark for "${input.brandBrief.brandName || "Brand"}".`,
    inkNote,
    palette
      ? `Brand palette for the material field and light: ${palette}. Do not invent a competing palette. Hex notes are hues for the material, NEVER painted as text.`
      : "",
    `Art-direction brief & closing slogan: ${input.shotPrompt.trim()}`,
    "Strict end-card laws: Not a photographed room, store, street, or set. No furniture, shelves, people, hands, or product. Edge-to-edge full bleed with no letterboxing, no black bars, no panels, no split screen. Under the logo render ONLY the one short slogan line — do not add a separate duplicate brand-name line, no URLs, no hex codes, no swatches, no crop marks, and no UI chrome.",
    "Final quality bar: senior brand-film closer, razor sharp, clean typography, zero watermarks.",
  ]
    .filter(Boolean)
    .join("\n")

  const image = await callNanoBanana3({
    prompt,
    referenceImages,
    aspectRatio: input.aspectRatio,
    thinkingLevel: "high",
  })

  const ext = extFromMime(image.mimeType)
  const storagePath = `${input.userId}/${input.projectId}/frames/${input.shotId}-branding-v${input.version}-${Date.now()}.${ext}`
  await uploadAdFile({
    path: storagePath,
    bytes: image.bytes,
    contentType: image.mimeType,
  })

  return { storagePath, mimeType: image.mimeType }
}
