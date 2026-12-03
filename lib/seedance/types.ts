import { z } from "zod"

import {
  GEMINI_OMNI_INTERPOLATION_MAX_SECONDS,
  GEMINI_OMNI_MAX_REFERENCE_IMAGES,
} from "@/lib/seedance/constants"

const geminiFrameSlotSchema = z.object({
  source: z.enum(["upload", "avatar"]),
  path: z.string().min(1),
})

export const seedanceGenerateBodySchema = z
  .object({
    prompt: z.string().trim().min(1, "Prompt is required").max(8000),
    imagePaths: z.array(z.string().min(1)).max(9).default([]),
    assetUris: z
      .array(z.string().regex(/^asset:\/\/.+/))
      .max(9)
      .default([]),
    videoPaths: z.array(z.string().min(1)).max(3).default([]),
    audioPath: z.string().min(1).nullable().optional(),
    avatarImagePaths: z
      .array(z.string().min(1))
      .max(GEMINI_OMNI_MAX_REFERENCE_IMAGES)
      .default([]),
    modelOptionId: z
      .enum([
        "seedance_2_5",
        "seedance_2_0",
        "seedance_2_0_fast",
        "gemini_omni",
      ])
      .default("seedance_2_5"),
    durationSeconds: z.number().int().min(1).max(30).default(5),
    smartDuration: z.boolean().default(false),
    ratio: z
      .enum(["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"])
      .default("9:16"),
    quality: z.enum(["standard", "pro"]).default("standard"),
    generateAudio: z.boolean().default(true),
    geminiImageMode: z
      .enum(["reference", "first_frame", "first_last"])
      .default("reference"),
    frameSlots: z.array(geminiFrameSlotSchema).max(2).default([]),
  })
  .refine(
    (data) => data.imagePaths.length + data.assetUris.length <= 9,
    { message: "At most 9 reference images (uploads + avatars)." },
  )
  .superRefine((data, ctx) => {
    if (data.modelOptionId !== "gemini_omni") return
    const imageCount = data.imagePaths.length + data.avatarImagePaths.length

    if (data.ratio !== "9:16" && data.ratio !== "16:9") {
      ctx.addIssue({
        code: "custom",
        message: "Gemini Omni renders 9:16 or 16:9.",
      })
    }
    if (data.durationSeconds < 3 || data.durationSeconds > 15) {
      ctx.addIssue({
        code: "custom",
        message: "Gemini Omni runs from 3 to 15 seconds.",
      })
    }

    if (data.geminiImageMode === "reference") {
      if (imageCount > GEMINI_OMNI_MAX_REFERENCE_IMAGES) {
        ctx.addIssue({
          code: "custom",
          message: `Gemini Omni accepts at most ${GEMINI_OMNI_MAX_REFERENCE_IMAGES} reference images.`,
        })
      }
      return
    }

    if (imageCount > 0) {
      ctx.addIssue({
        code: "custom",
        message: "Send frame images in frame slots.",
      })
    }

    if (data.geminiImageMode === "first_frame" && data.frameSlots.length !== 1) {
      ctx.addIssue({
        code: "custom",
        message: "Gemini Omni first frame needs exactly one image.",
      })
    }

    if (data.geminiImageMode === "first_last") {
      if (data.frameSlots.length !== 2) {
        ctx.addIssue({
          code: "custom",
          message: "Gemini Omni needs both a first frame and a last frame.",
        })
      }
      if (data.durationSeconds > GEMINI_OMNI_INTERPOLATION_MAX_SECONDS) {
        ctx.addIssue({
          code: "custom",
          message: `First and last frame runs from 3 to ${GEMINI_OMNI_INTERPOLATION_MAX_SECONDS} seconds.`,
        })
      }
    }
  })

export type SeedanceGenerateBody = z.infer<typeof seedanceGenerateBodySchema>

export const seedanceJobStatusSchema = z.enum([
  "queued",
  "processing",
  "succeeded",
  "failed",
])

export type SeedanceJobStatus = z.infer<typeof seedanceJobStatusSchema>

export interface SeedanceJobRow {
  id: string
  user_id: string
  provider: "byteplus" | "gemini"
  provider_task_id: string | null
  status: SeedanceJobStatus
  prompt: string
  output_url: string | null
  output_path: string | null
  error: string | null
  created_at: string
  updated_at: string
}
