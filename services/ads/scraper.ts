import { z } from "zod"

import { AD_ASSET_KINDS, type AdAssetKind } from "@/lib/ads/constants"
import { brandBriefSchema, type BrandBrief } from "@/lib/ads/schemas"
import {
  extFromMime,
  fetchRemoteImage,
  uploadAdFile,
} from "@/services/ads/storage"
import { getGeminiApiKey } from "@/services/gemini/apiKey"

const GEMINI_TEXT_MODEL = "gemini-2.5-flash"
const MAX_DOWNLOADED_IMAGES = 8

interface CandidateImage {
  url: string
  alt: string
  hint: "og" | "jsonld" | "logo" | "img"
}

export interface ExtractedAdAsset {
  kind: AdAssetKind
  label: string
  storagePath: string
  sourceUrl: string
  mimeType: string
  isSelected: boolean
  sortOrder: number
}

export interface UrlExtractionResult {
  title: string
  brandBrief: BrandBrief
  assets: ExtractedAdAsset[]
  warnings: string[]
}

function assertPublicHttpUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl)
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.")
  }
  const host = parsed.hostname.toLowerCase()
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".local") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    throw new Error("Private or local network URLs cannot be fetched.")
  }
  return parsed
}

function resolveUrl(raw: string | undefined | null, base: URL): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("javascript:")) {
    return null
  }
  try {
    const resolved = new URL(trimmed, base)
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null
    }
    return resolved.toString()
  } catch {
    return null
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
}

function extractMetaMap(html: string): Record<string, string> {
  const metas: Record<string, string> = {}
  const metaRegex = /<meta\s+[^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0]
    const keyMatch = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i)
    const contentMatch = tag.match(/content\s*=\s*["']([^"']+)["']/i)
    if (keyMatch && contentMatch) {
      const key = keyMatch[1].toLowerCase().trim()
      if (!metas[key]) {
        metas[key] = decodeHtmlEntities(contentMatch[1].trim())
      }
    }
  }
  return metas
}

function extractJsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = []
  const regex =
    /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let match: RegExpExecArray | null
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim())
      blocks.push(parsed)
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return blocks
}

function collectUrlsFromJsonLd(
  node: unknown,
  base: URL,
  out: CandidateImage[],
  depth = 0,
): void {
  if (!node || depth > 5) return
  if (Array.isArray(node)) {
    for (const item of node) {
      collectUrlsFromJsonLd(item, base, out, depth + 1)
    }
    return
  }
  if (typeof node !== "object") return
  const obj = node as Record<string, unknown>

  const imageVal = obj.image
  if (typeof imageVal === "string") {
    const resolved = resolveUrl(imageVal, base)
    if (resolved) out.push({ url: resolved, alt: String(obj.name || ""), hint: "jsonld" })
  } else if (Array.isArray(imageVal)) {
    for (const item of imageVal) {
      if (typeof item === "string") {
        const resolved = resolveUrl(item, base)
        if (resolved) out.push({ url: resolved, alt: String(obj.name || ""), hint: "jsonld" })
      } else if (item && typeof item === "object" && typeof (item as { url?: unknown }).url === "string") {
        const resolved = resolveUrl((item as { url: string }).url, base)
        if (resolved) out.push({ url: resolved, alt: String(obj.name || ""), hint: "jsonld" })
      }
    }
  } else if (imageVal && typeof imageVal === "object" && typeof (imageVal as { url?: unknown }).url === "string") {
    const resolved = resolveUrl((imageVal as { url: string }).url, base)
    if (resolved) out.push({ url: resolved, alt: String(obj.name || ""), hint: "jsonld" })
  }

  const logoVal = obj.logo
  if (typeof logoVal === "string") {
    const resolved = resolveUrl(logoVal, base)
    if (resolved) out.push({ url: resolved, alt: "Brand logo", hint: "logo" })
  } else if (logoVal && typeof logoVal === "object" && typeof (logoVal as { url?: unknown }).url === "string") {
    const resolved = resolveUrl((logoVal as { url: string }).url, base)
    if (resolved) out.push({ url: resolved, alt: "Brand logo", hint: "logo" })
  }

  for (const [k, v] of Object.entries(obj)) {
    if (k === "image" || k === "logo") continue
    if (v && typeof v === "object") {
      collectUrlsFromJsonLd(v, base, out, depth + 1)
    }
  }
}

function extractCandidateImages(
  html: string,
  metas: Record<string, string>,
  jsonLd: unknown[],
  base: URL,
): CandidateImage[] {
  const candidates: CandidateImage[] = []

  const ogImg = resolveUrl(metas["og:image"] || metas["twitter:image"], base)
  if (ogImg) {
    candidates.push({ url: ogImg, alt: metas["og:title"] || "Main image", hint: "og" })
  }

  collectUrlsFromJsonLd(jsonLd, base, candidates)

  const iconRegex =
    /<link[^>]*rel\s*=\s*["'][^"']*(?:apple-touch-icon|icon)[^"']*["'][^>]*>/gi
  let iconMatch: RegExpExecArray | null
  while ((iconMatch = iconRegex.exec(html)) !== null) {
    const href = iconMatch[0].match(/href\s*=\s*["']([^"']+)["']/i)?.[1]
    const resolved = resolveUrl(href, base)
    if (resolved && !resolved.toLowerCase().endsWith(".ico")) {
      candidates.push({ url: resolved, alt: "Site icon / logo", hint: "logo" })
    }
  }

  const imgRegex = /<img\s+[^>]*>/gi
  let imgMatch: RegExpExecArray | null
  while ((imgMatch = imgRegex.exec(html)) !== null) {
    const tag = imgMatch[0]
    const src =
      tag.match(/(?:data-src|data-original|src)\s*=\s*["']([^"']+)["']/i)?.[1] ||
      tag.match(/srcset\s*=\s*["']([^"',\s]+)/i)?.[1]
    const alt = decodeHtmlEntities(
      tag.match(/alt\s*=\s*["']([^"']*)["']/i)?.[1] || "",
    ).trim()
    const resolved = resolveUrl(src, base)
    if (!resolved) continue
    const lower = resolved.toLowerCase()
    if (
      lower.includes("pixel") ||
      lower.includes("tracking") ||
      lower.includes("sprite") ||
      lower.includes("1x1") ||
      lower.endsWith(".svg") ||
      lower.endsWith(".gif")
    ) {
      continue
    }
    const isLogoHint =
      lower.includes("logo") || alt.toLowerCase().includes("logo")
    candidates.push({
      url: resolved,
      alt,
      hint: isLogoHint ? "logo" : "img",
    })
  }

  const seen = new Set<string>()
  const deduped: CandidateImage[] = []
  for (const item of candidates) {
    if (seen.has(item.url)) continue
    seen.add(item.url)
    deduped.push(item)
    if (deduped.length >= 20) break
  }
  return deduped
}

function htmlToReadableText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  ).slice(0, 12_000)
}

const geminiExtractResponseSchema = z.object({
  title: z.string().trim().min(1).max(140).catch("New Ad"),
  brandBrief: brandBriefSchema,
  imageClassifications: z
    .array(
      z.object({
        index: z.number().int().min(0),
        kind: z.enum(AD_ASSET_KINDS).catch("other"),
        label: z.string().trim().max(120).catch(""),
        keep: z.boolean().catch(true),
      }),
    )
    .default([]),
})

async function analyzeWithGemini(input: {
  url: string
  pageTitle: string
  metas: Record<string, string>
  jsonLd: unknown[]
  pageText: string
  candidates: CandidateImage[]
}): Promise<z.infer<typeof geminiExtractResponseSchema>> {
  const apiKey = getGeminiApiKey()
  const prompt = [
    "You are extracting factual brand and product/service information from a webpage for a video ad generator.",
    "STRICT FACTUALITY RULES:",
    "- Never invent prices, discounts, certifications, awards, or claims not explicitly present in the webpage data.",
    "- If price is not explicitly shown, return an empty string for priceText.",
    "- Extract 3 to 5 crisp, concrete benefits actually supported by the page.",
    "- Guess primaryColor and accentColor as 6-digit hex codes matching the brand's aesthetic if not explicit.",
    "- Classify each candidate image index into one of: product_packshot, product_angle, product_lifestyle, brand_logo, other.",
    "- Set keep=false for banners, payment badges, unrelated thumbnails, or icons that are not the product or brand logo.",
    "",
    `URL: ${input.url}`,
    `Page title: ${input.pageTitle}`,
    `Meta tags: ${JSON.stringify(input.metas).slice(0, 3000)}`,
    `JSON-LD: ${JSON.stringify(input.jsonLd).slice(0, 4000)}`,
    `Candidate images: ${JSON.stringify(
      input.candidates.map((c, index) => ({
        index,
        url: c.url,
        alt: c.alt,
        hint: c.hint,
      })),
    )}`,
    `Visible page text: ${input.pageText}`,
    "",
    "Return valid JSON ONLY matching this shape:",
    JSON.stringify({
      title: "Short campaign title (Brand - Product)",
      brandBrief: {
        brandName: "",
        productName: "",
        offeringType: "product | service",
        category: "",
        summary: "",
        keyBenefits: [""],
        priceText: "",
        targetAudience: "",
        brandTone: "",
        primaryColor: "#111827",
        accentColor: "#f59e0b",
        websiteDisplay: "example.com",
      },
      imageClassifications: [
        {
          index: 0,
          kind: "product_packshot",
          label: "Front bottle view",
          keep: true,
        },
      ],
    }),
  ].join("\n")

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TEXT_MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      }),
      signal: AbortSignal.timeout(45_000),
    },
  )

  if (!response.ok) {
    const errText = await response.text().catch(() => "")
    throw new Error(
      `Gemini extraction failed (${response.status}): ${errText.slice(0, 200)}`,
    )
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> }
    }>
  }
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
  if (!rawText) {
    throw new Error("Gemini returned an empty extraction response.")
  }

  const parsedJson = JSON.parse(rawText) as unknown
  return geminiExtractResponseSchema.parse(parsedJson)
}

export async function extractBrandAndAssetsFromUrl(input: {
  sourceUrl: string
  userId: string
  projectId: string
}): Promise<UrlExtractionResult> {
  const warnings: string[] = []
  const url = assertPublicHttpUrl(input.sourceUrl)

  let html = ""
  try {
    const res = await fetch(url.toString(), {
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
      },
    })
    if (!res.ok) {
      warnings.push(
        `Website returned HTTP ${res.status}. You can complete the brief and upload images manually.`,
      )
    } else {
      html = await res.text()
    }
  } catch (err) {
    warnings.push(
      `Could not fetch webpage (${err instanceof Error ? err.message : "network error"}). Complete the brief and upload images manually.`,
    )
  }

  if (!html.trim()) {
    const host = url.hostname.replace(/^www\./, "")
    return {
      title: host,
      brandBrief: brandBriefSchema.parse({
        brandName: host,
        websiteDisplay: host,
      }),
      assets: [],
      warnings,
    }
  }

  const pageTitle = decodeHtmlEntities(
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() || "",
  )
  const metas = extractMetaMap(html)
  const jsonLd = extractJsonLdBlocks(html)
  const candidates = extractCandidateImages(html, metas, jsonLd, url)
  const pageText = htmlToReadableText(html)

  const analyzed = await analyzeWithGemini({
    url: url.toString(),
    pageTitle,
    metas,
    jsonLd,
    pageText,
    candidates,
  })

  if (!analyzed.brandBrief.websiteDisplay) {
    analyzed.brandBrief.websiteDisplay = url.hostname.replace(/^www\./, "")
  }

  const classMap = new Map(
    analyzed.imageClassifications.map((item) => [item.index, item]),
  )

  const prioritized = candidates
    .map((candidate, index) => {
      const cls = classMap.get(index)
      const keep = cls ? cls.keep : candidate.hint !== "img" || index < 8
      const kind: AdAssetKind =
        cls?.kind ||
        (candidate.hint === "logo"
          ? "brand_logo"
          : candidate.hint === "og" || candidate.hint === "jsonld"
            ? "product_packshot"
            : "product_angle")
      const label = cls?.label || candidate.alt || kind.replace(/_/g, " ")
      return { candidate, keep, kind, label }
    })
    .filter((entry) => entry.keep)
    .slice(0, MAX_DOWNLOADED_IMAGES)

  const downloaded = await Promise.all(
    prioritized.map(async (entry, idx): Promise<ExtractedAdAsset | null> => {
      const fetched = await fetchRemoteImage(entry.candidate.url)
      if (!fetched) return null
      const ext = extFromMime(fetched.mimeType)
      const path = `${input.userId}/${input.projectId}/assets/extracted-${Date.now()}-${idx + 1}.${ext}`
      try {
        await uploadAdFile({
          path,
          bytes: fetched.bytes,
          contentType: fetched.mimeType,
        })
        return {
          kind: entry.kind,
          label: entry.label.slice(0, 140),
          storagePath: path,
          sourceUrl: entry.candidate.url,
          mimeType: fetched.mimeType,
          isSelected:
            entry.kind === "product_packshot" ||
            entry.kind === "product_angle" ||
            entry.kind === "brand_logo" ||
            idx < 4,
          sortOrder: idx,
        }
      } catch {
        return null
      }
    }),
  )

  const assets = downloaded.filter(
    (item): item is ExtractedAdAsset => item !== null,
  )

  if (assets.length === 0) {
    warnings.push(
      "No usable images could be downloaded automatically from this URL. Upload product images and logo manually.",
    )
  }

  return {
    title:
      analyzed.title ||
      [analyzed.brandBrief.brandName, analyzed.brandBrief.productName]
        .filter(Boolean)
        .join(" — ") ||
      url.hostname.replace(/^www\./, ""),
    brandBrief: analyzed.brandBrief,
    assets,
    warnings,
  }
}
