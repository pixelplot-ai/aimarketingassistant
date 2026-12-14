import { z } from "zod"

import {
  AD_CREATIVE_APPROACHES,
  AD_CREATIVE_APPROACH_META,
  AD_CREATIVE_STYLES,
  AD_CREATIVE_STYLE_META,
  approachesForStyle,
  suggestCreativePair,
  type AdCreativeApproach,
  type AdCreativeStyle,
} from "@/lib/ads/constants"
import type { BrandBrief } from "@/lib/ads/schemas"
import { getGeminiApiKey } from "@/services/gemini/apiKey"

const GEMINI_MODEL = "gemini-2.5-flash"

const recommendationSchema = z.object({
  creativeStyle: z.enum(AD_CREATIVE_STYLES),
  creativeApproach: z.enum(AD_CREATIVE_APPROACHES),
  reason: z.string().trim().min(1).max(320),
})

export interface CreativeRecommendation {
  creativeStyle: AdCreativeStyle
  creativeApproach: AdCreativeApproach
  reason: string
}

function alignPair(
  style: AdCreativeStyle,
  approach: AdCreativeApproach,
): { creativeStyle: AdCreativeStyle; creativeApproach: AdCreativeApproach } {
  const compatible = approachesForStyle(style)
  if (compatible.includes(approach)) {
    return { creativeStyle: style, creativeApproach: approach }
  }
  return {
    creativeStyle: style,
    creativeApproach: compatible[0] ?? "aida",
  }
}

export async function recommendCreativePair(input: {
  brandBrief: BrandBrief
}): Promise<CreativeRecommendation> {
  const catalog = AD_CREATIVE_STYLES.map((style) => ({
    id: style,
    label: AD_CREATIVE_STYLE_META[style].label,
    description: AD_CREATIVE_STYLE_META[style].description,
    approaches: approachesForStyle(style),
  }))

  const prompt = [
    "Recommend one creative direction and one marketing approach for a short product or service video ad.",
    "The approach MUST be one of the approaches listed for the chosen direction. Do not pair an approach with a direction that does not list it.",
    "Base the choice only on the brand brief. Do not invent claims.",
    "Reason: one sentence, plain language, why this pair fits this product and brand.",
    "",
    "DIRECTIONS AND ALLOWED APPROACHES:",
    JSON.stringify(catalog, null, 2),
    "",
    "APPROACH MEANINGS:",
    JSON.stringify(
      AD_CREATIVE_APPROACHES.map((approach) => ({
        id: approach,
        label: AD_CREATIVE_APPROACH_META[approach].label,
        description: AD_CREATIVE_APPROACH_META[approach].description,
      })),
    ),
    "",
    "BRAND BRIEF:",
    JSON.stringify(input.brandBrief),
    "",
    'Return JSON only: {"creativeStyle":"...","creativeApproach":"...","reason":"..."}',
  ].join("\n")

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": getGeminiApiKey(),
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.3,
        },
      }),
      signal: AbortSignal.timeout(30_000),
    },
  )

  if (!response.ok) {
    const errText = await response.text().catch(() => "")
    throw new Error(
      `Creative recommendation failed (${response.status}): ${errText.slice(0, 180)}`,
    )
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  let raw = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? ""
  raw = raw.replace(/^```json\s*/i, "").replace(/```$/, "").trim()
  if (!raw) {
    return suggestCreativePair(input.brandBrief)
  }

  try {
    const parsed = recommendationSchema.parse(JSON.parse(raw))
    const aligned = alignPair(parsed.creativeStyle, parsed.creativeApproach)
    return {
      ...aligned,
      reason: parsed.reason.slice(0, 320),
    }
  } catch {
    return suggestCreativePair(input.brandBrief)
  }
}
