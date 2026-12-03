"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Loader2Icon, Trash2Icon, UploadIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  AUDIO_ACCEPT,
  CLIP_DURATION_DEFAULT,
  CLIP_DURATION_MAX,
  CLIP_DURATION_MIN,
  CLIP_QUALITIES,
  GEMINI_IMAGE_MODES,
  GEMINI_OMNI_INTERPOLATION_MAX_SECONDS,
  GEMINI_OMNI_MAX_REFERENCE_IMAGES,
  GEMINI_OMNI_MAX_SECONDS,
  GEMINI_OMNI_MIN_SECONDS,
  GEMINI_OMNI_RATIOS,
  IMAGE_ACCEPT,
  MAX_REFERENCE_IMAGES,
  MAX_REFERENCE_VIDEOS,
  SEEDANCE_MODELS,
  SEEDANCE_RATIOS,
  SEEDANCE_REFS_BUCKET,
  VIDEO_ACCEPT,
  type ClipDuration,
  type ClipQuality,
  type GeminiImageMode,
  type SeedanceModelOption,
  type SeedanceRatio,
} from "@/lib/seedance/constants"
import type { SeedanceJobRow } from "@/lib/seedance/types"
import { createClient } from "@/services/supabase/client"
import { cn } from "@/lib/utils"

interface LocalImage {
  id: string
  file: File
  previewUrl: string
  path?: string
}

type GeminiFrameSlot =
  | { source: "upload"; id: string; file: File; previewUrl: string }
  | { source: "avatar"; id: string }

interface LocalVideo {
  id: string
  file: File
  previewUrl: string
  path?: string
}

interface ActiveAvatarAsset {
  id: string
  name: string
  avatar_name: string
  storage_path: string
  ark_asset_id: string | null
  asset_uri: string | null
  previewUrl?: string
}

interface SeedancePlaygroundProps {
  userId: string
}

const POLL_MS = 8000

function OptionChips<T extends string | number>({
  label,
  options,
  selected,
  optionLabel,
  disabled,
  onSelect,
}: {
  label: string
  options: readonly T[]
  selected: T
  optionLabel: (option: T) => string
  disabled: boolean
  onSelect: (option: T) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            key={String(option)}
            type="button"
            size="sm"
            variant={option === selected ? "default" : "outline"}
            disabled={disabled}
            aria-pressed={option === selected}
            onClick={() => onSelect(option)}
            className="h-8 text-xs"
          >
            {optionLabel(option)}
          </Button>
        ))}
      </div>
    </div>
  )
}

export function SeedancePlayground({ userId }: SeedancePlaygroundProps) {
  const [prompt, setPrompt] = useState("")
  const [images, setImages] = useState<LocalImage[]>([])
  const [videos, setVideos] = useState<LocalVideo[]>([])
  const [selectedAvatarIds, setSelectedAvatarIds] = useState<string[]>([])
  const [activeAvatars, setActiveAvatars] = useState<ActiveAvatarAsset[]>([])
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [audioPath, setAudioPath] = useState<string | null>(null)
  const [modelOptionId, setModelOptionId] =
    useState<SeedanceModelOption>("seedance_2_5")
  const [durationSeconds, setDurationSeconds] =
    useState<ClipDuration>(CLIP_DURATION_DEFAULT)
  const [smartDuration, setSmartDuration] = useState(false)
  const [ratio, setRatio] = useState<SeedanceRatio>("9:16")
  const [quality, setQuality] = useState<ClipQuality>("standard")
  const [generateAudio, setGenerateAudio] = useState(true)
  const [geminiImageMode, setGeminiImageMode] =
    useState<GeminiImageMode>("reference")
  const [firstFrame, setFirstFrame] = useState<GeminiFrameSlot | null>(null)
  const [lastFrame, setLastFrame] = useState<GeminiFrameSlot | null>(null)
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState<SeedanceJobRow | null>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const firstFrameInputRef = useRef<HTMLInputElement>(null)
  const lastFrameInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const audioInputRef = useRef<HTMLInputElement>(null)
  const imagesRef = useRef(images)
  const framesRef = useRef({ firstFrame, lastFrame })
  imagesRef.current = images
  framesRef.current = { firstFrame, lastFrame }

  const isGemini = modelOptionId === "gemini_omni"
  const imageLimit =
    isGemini && geminiImageMode === "first_frame"
      ? 1
      : isGemini
        ? GEMINI_OMNI_MAX_REFERENCE_IMAGES
        : MAX_REFERENCE_IMAGES
  const durationMin = isGemini ? GEMINI_OMNI_MIN_SECONDS : CLIP_DURATION_MIN
  const durationMax =
    isGemini && geminiImageMode === "first_last"
      ? GEMINI_OMNI_INTERPOLATION_MAX_SECONDS
      : isGemini
        ? GEMINI_OMNI_MAX_SECONDS
        : CLIP_DURATION_MAX
  const totalRefs = images.length + selectedAvatarIds.length

  const busyOrRunning = useMemo(() => {
    return (
      busy ||
      job?.status === "queued" ||
      job?.status === "processing"
    )
  }, [busy, job?.status])

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/avatars/active-assets")
        const data = (await response.json()) as {
          assets?: ActiveAvatarAsset[]
        }
        if (!response.ok) return
        const list = data.assets ?? []
        const supabase = createClient()
        const withPreviews: ActiveAvatarAsset[] = []
        for (const asset of list) {
          const { data: signed } = await supabase.storage
            .from("seedance-avatars")
            .createSignedUrl(asset.storage_path, 3600)
          withPreviews.push({
            ...asset,
            previewUrl: signed?.signedUrl,
          })
        }
        setActiveAvatars(withPreviews)
      } catch {
        // optional picker
      }
    })()
  }, [])

  useEffect(() => {
    return () => {
      for (const image of imagesRef.current) {
        URL.revokeObjectURL(image.previewUrl)
      }
      for (const slot of [
        framesRef.current.firstFrame,
        framesRef.current.lastFrame,
      ]) {
        if (slot?.source === "upload") URL.revokeObjectURL(slot.previewUrl)
      }
    }
  }, [])

  const refreshJob = useCallback(async (jobId: string) => {
    const response = await fetch(`/api/seedance/jobs/${jobId}`)
    const data = (await response.json()) as {
      job?: SeedanceJobRow
      error?: string
    }
    if (!response.ok) {
      throw new Error(data.error || "Could not load job status")
    }
    if (data.job) {
      setJob(data.job)
    }
  }, [])

  useEffect(() => {
    if (!job?.id) return
    if (job.status === "succeeded" || job.status === "failed") return

    const supabase = createClient()
    const channel = supabase
      .channel(`seedance-job-${job.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "seedance_jobs",
          filter: `id=eq.${job.id}`,
        },
        (payload) => {
          setJob(payload.new as SeedanceJobRow)
        },
      )
      .subscribe()

    const timer = window.setInterval(() => {
      void refreshJob(job.id).catch((err) => {
        console.error("[seedance] poll failed:", err)
      })
    }, POLL_MS)

    return () => {
      window.clearInterval(timer)
      void supabase.removeChannel(channel)
    }
  }, [job?.id, job?.status, refreshJob])

  function imageLimitMessage() {
    if (isGemini && geminiImageMode === "first_frame") {
      return "First frame uses one image."
    }
    return `You can use at most ${imageLimit} reference images.`
  }

  function releaseUpload(slot: GeminiFrameSlot | null) {
    if (slot?.source === "upload") URL.revokeObjectURL(slot.previewUrl)
  }

  function selectGeminiImageMode(next: GeminiImageMode) {
    if (next === geminiImageMode) return
    if (next === "first_last") {
      setDurationSeconds((current) =>
        Math.min(
          GEMINI_OMNI_INTERPOLATION_MAX_SECONDS,
          Math.max(GEMINI_OMNI_MIN_SECONDS, current),
        ),
      )
    }

    if (geminiImageMode === "first_last") {
      const files: LocalImage[] = []
      const avatars: string[] = []
      for (const slot of [firstFrame, lastFrame]) {
        if (!slot) continue
        if (slot.source === "upload") {
          files.push({
            id: slot.id,
            file: slot.file,
            previewUrl: slot.previewUrl,
          })
        } else {
          avatars.push(slot.id)
        }
      }
      if (next === "first_frame") {
        if (avatars.length > 0) {
          setSelectedAvatarIds(avatars.slice(0, 1))
          for (const image of files) URL.revokeObjectURL(image.previewUrl)
          setImages([])
        } else {
          setSelectedAvatarIds([])
          const [keep, ...rest] = files
          for (const image of rest) URL.revokeObjectURL(image.previewUrl)
          setImages(keep ? [keep] : [])
        }
      } else {
        setImages((prev) =>
          [...files, ...prev].slice(0, GEMINI_OMNI_MAX_REFERENCE_IMAGES),
        )
        setSelectedAvatarIds((prev) =>
          [...avatars, ...prev].slice(0, GEMINI_OMNI_MAX_REFERENCE_IMAGES),
        )
      }
      setFirstFrame(null)
      setLastFrame(null)
      setGeminiImageMode(next)
      return
    }

    if (next === "first_last") {
      const slots: Array<GeminiFrameSlot | null> = [null, null]
      let cursor = 0
      for (const id of selectedAvatarIds) {
        if (cursor > 1) break
        slots[cursor] = { source: "avatar", id }
        cursor += 1
      }
      for (const image of images) {
        if (cursor > 1) {
          URL.revokeObjectURL(image.previewUrl)
          continue
        }
        slots[cursor] = {
          source: "upload",
          id: image.id,
          file: image.file,
          previewUrl: image.previewUrl,
        }
        cursor += 1
      }
      setFirstFrame(slots[0])
      setLastFrame(slots[1])
      setImages([])
      setSelectedAvatarIds([])
      setGeminiImageMode(next)
      return
    }

    if (next === "first_frame") {
      if (selectedAvatarIds.length > 0) {
        setSelectedAvatarIds(selectedAvatarIds.slice(0, 1))
        setImages((prev) => {
          for (const image of prev) URL.revokeObjectURL(image.previewUrl)
          return []
        })
      } else {
        setImages((prev) => {
          for (const image of prev.slice(1)) URL.revokeObjectURL(image.previewUrl)
          return prev.slice(0, 1)
        })
      }
    }

    setGeminiImageMode(next)
  }

  function setFrameFromFile(which: "first" | "last", fileList: FileList | null) {
    const file = fileList?.[0]
    if (!file) return
    if (!file.type.startsWith("image/")) {
      toast.error("Only JPEG, PNG, or WebP images are supported.")
      return
    }
    const next: GeminiFrameSlot = {
      source: "upload",
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
    }
    if (which === "first") {
      setFirstFrame((current) => {
        releaseUpload(current)
        return next
      })
      return
    }
    setLastFrame((current) => {
      releaseUpload(current)
      return next
    })
  }

  function clearFrame(which: "first" | "last") {
    if (which === "first") {
      setFirstFrame((current) => {
        releaseUpload(current)
        return null
      })
      return
    }
    setLastFrame((current) => {
      releaseUpload(current)
      return null
    })
  }

  function toggleFrameAvatar(assetId: string) {
    if (firstFrame?.source === "avatar" && firstFrame.id === assetId) {
      setFirstFrame(null)
      return
    }
    if (lastFrame?.source === "avatar" && lastFrame.id === assetId) {
      setLastFrame(null)
      return
    }
    if (!firstFrame) {
      setFirstFrame({ source: "avatar", id: assetId })
      return
    }
    if (!lastFrame) {
      setLastFrame({ source: "avatar", id: assetId })
      return
    }
    toast.error("Remove a frame before choosing another avatar.")
  }

  function addImages(fileList: FileList | null) {
    if (!fileList?.length) return
    const remaining = imageLimit - totalRefs
    if (remaining <= 0) {
      toast.error(imageLimitMessage())
      return
    }

    const next = Array.from(fileList)
      .filter((file) => file.type.startsWith("image/"))
      .slice(0, remaining)
      .map((file) => ({
        id: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
      }))

    if (next.length === 0) {
      toast.error("Only JPEG, PNG, or WebP images are supported.")
      return
    }

    setImages((prev) => [...prev, ...next])
  }

  function removeImage(id: string) {
    setImages((prev) => {
      const target = prev.find((image) => image.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((image) => image.id !== id)
    })
  }

  function addVideos(fileList: FileList | null) {
    if (!fileList?.length) return
    const remaining = MAX_REFERENCE_VIDEOS - videos.length
    if (remaining <= 0) {
      toast.error(`You can use at most ${MAX_REFERENCE_VIDEOS} reference videos.`)
      return
    }

    const next = Array.from(fileList)
      .filter(
        (file) =>
          file.type === "video/mp4" ||
          file.type === "video/quicktime" ||
          file.name.toLowerCase().endsWith(".mp4") ||
          file.name.toLowerCase().endsWith(".mov"),
      )
      .slice(0, remaining)
      .map((file) => ({
        id: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
      }))

    if (next.length === 0) {
      toast.error("Only MP4 or MOV videos are supported.")
      return
    }

    setVideos((prev) => [...prev, ...next])
  }

  function removeVideo(id: string) {
    setVideos((prev) => {
      const target = prev.find((video) => video.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((video) => video.id !== id)
    })
  }

  function onAudioSelected(fileList: FileList | null) {
    const file = fileList?.[0]
    if (!file) return
    if (!file.type.startsWith("audio/")) {
      toast.error("Only WAV or MP3 audio is supported.")
      return
    }
    setAudioFile(file)
    setAudioPath(null)
  }

  function toggleAvatar(assetId: string) {
    setSelectedAvatarIds((prev) => {
      if (prev.includes(assetId)) {
        return prev.filter((id) => id !== assetId)
      }
      if (prev.length + images.length >= imageLimit) {
        toast.error(imageLimitMessage())
        return prev
      }
      return [...prev, assetId]
    })
  }

  async function uploadRefs(): Promise<{
    imagePaths: string[]
    videoPaths: string[]
    audioPath: string | null
  }> {
    const supabase = createClient()
    const stamp = Date.now()
    const imagePaths: string[] = []
    const videoPaths: string[] = []

    for (let i = 0; i < images.length; i++) {
      const image = images[i]
      const ext = image.file.name.split(".").pop() || "jpg"
      const path = `${userId}/${stamp}-image-${i + 1}.${ext}`
      const { error } = await supabase.storage
        .from(SEEDANCE_REFS_BUCKET)
        .upload(path, image.file, {
          cacheControl: "3600",
          upsert: false,
          contentType: image.file.type,
        })
      if (error) {
        throw new Error(error.message)
      }
      imagePaths.push(path)
    }

    if (!isGemini) {
      for (let i = 0; i < videos.length; i++) {
        const video = videos[i]
        const ext = video.file.name.split(".").pop() || "mp4"
        const path = `${userId}/${stamp}-video-${i + 1}.${ext}`
        const contentType =
          video.file.type ||
          (ext.toLowerCase() === "mov" ? "video/quicktime" : "video/mp4")
        const { error } = await supabase.storage
          .from(SEEDANCE_REFS_BUCKET)
          .upload(path, video.file, {
            cacheControl: "3600",
            upsert: false,
            contentType,
          })
        if (error) {
          throw new Error(error.message)
        }
        videoPaths.push(path)
      }
    }

    let nextAudioPath: string | null = isGemini ? null : audioPath
    if (!isGemini && audioFile && !audioPath) {
      const ext = audioFile.name.split(".").pop() || "mp3"
      const path = `${userId}/${stamp}-audio.${ext}`
      const { error } = await supabase.storage
        .from(SEEDANCE_REFS_BUCKET)
        .upload(path, audioFile, {
          cacheControl: "3600",
          upsert: false,
          contentType: audioFile.type,
        })
      if (error) {
        throw new Error(error.message)
      }
      nextAudioPath = path
      setAudioPath(path)
    }

    return { imagePaths, videoPaths, audioPath: nextAudioPath }
  }

  async function onGenerate() {
    if (!prompt.trim()) {
      toast.error("Enter a prompt.")
      return
    }
    if (isGemini && geminiImageMode === "first_frame" && totalRefs !== 1) {
      toast.error("Add one image for the first frame.")
      return
    }
    if (isGemini && geminiImageMode === "first_last" && (!firstFrame || !lastFrame)) {
      toast.error("Add both a first frame and a last frame.")
      return
    }
    if (
      isGemini &&
      geminiImageMode === "reference" &&
      totalRefs > GEMINI_OMNI_MAX_REFERENCE_IMAGES
    ) {
      toast.error(
        `Gemini Omni accepts at most ${GEMINI_OMNI_MAX_REFERENCE_IMAGES} reference images.`,
      )
      return
    }

    setBusy(true)
    setJob(null)

    try {
      const {
        imagePaths,
        videoPaths,
        audioPath: uploadedAudioPath,
      } = await uploadRefs()
      const assetUris = isGemini
        ? []
        : selectedAvatarIds
            .map(
              (id) =>
                activeAvatars.find((asset) => asset.id === id)?.asset_uri ??
                null,
            )
            .filter((uri): uri is string => Boolean(uri))
      let avatarImagePaths = isGemini
        ? selectedAvatarIds
            .map(
              (id) =>
                activeAvatars.find((asset) => asset.id === id)?.storage_path ??
                null,
            )
            .filter((path): path is string => Boolean(path))
        : []
      let referencePaths = imagePaths
      const frameSlots: { source: "upload" | "avatar"; path: string }[] = []

      async function slotPath(
        slot: GeminiFrameSlot,
        name: string,
      ): Promise<{ source: "upload" | "avatar"; path: string }> {
        if (slot.source === "avatar") {
          const asset = activeAvatars.find((item) => item.id === slot.id)
          if (!asset?.storage_path) {
            throw new Error(`Missing the ${name} image.`)
          }
          return { source: "avatar", path: asset.storage_path }
        }
        const supabase = createClient()
        const ext = slot.file.name.split(".").pop() || "jpg"
        const path = `${userId}/${slot.id}-${name}.${ext}`
        const { error } = await supabase.storage
          .from(SEEDANCE_REFS_BUCKET)
          .upload(path, slot.file, {
            cacheControl: "3600",
            upsert: false,
            contentType: slot.file.type,
          })
        if (error) throw new Error(error.message)
        return { source: "upload", path }
      }

      if (isGemini && geminiImageMode === "first_last" && firstFrame && lastFrame) {
        frameSlots.push(await slotPath(firstFrame, "first-frame"))
        frameSlots.push(await slotPath(lastFrame, "last-frame"))
        referencePaths = []
        avatarImagePaths = []
      } else if (isGemini && geminiImageMode === "first_frame") {
        if (avatarImagePaths[0]) {
          frameSlots.push({ source: "avatar", path: avatarImagePaths[0] })
        } else if (referencePaths[0]) {
          frameSlots.push({ source: "upload", path: referencePaths[0] })
        }
        referencePaths = []
        avatarImagePaths = []
      }

      const response = await fetch("/api/seedance/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          imagePaths: referencePaths,
          assetUris,
          avatarImagePaths,
          frameSlots,
          geminiImageMode: isGemini ? geminiImageMode : "reference",
          videoPaths: isGemini ? [] : videoPaths,
          audioPath: isGemini ? null : uploadedAudioPath,
          modelOptionId,
          durationSeconds,
          smartDuration,
          ratio,
          quality,
          generateAudio,
        }),
      })

      const data = (await response.json()) as {
        jobId?: string
        error?: string
      }

      if (!response.ok || !data.jobId) {
        throw new Error(data.error || "Failed to start generation")
      }

      await refreshJob(data.jobId)
      toast.success("Generation started")
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to start generation"
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 lg:grid-cols-[1.2fr_0.8fr]">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Prompt</CardTitle>
            <CardDescription>
              {isGemini && geminiImageMode === "first_frame"
                ? "Describe the motion. The image stays the opening frame."
                : isGemini && geminiImageMode === "first_last"
                  ? "Describe the transition from the opening frame to the ending frame."
                  : isGemini
                    ? "Describe the video. Reference images keep people, products, and branding consistent."
                    : "Describe the video. Images → @Image1…; videos → @Video1…; audio → @Audio1."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="A product hero shot on a marble counter, slow camera push-in, soft daylight…"
              rows={8}
              disabled={busyOrRunning}
            />

            <div className="flex flex-col gap-2">
              {isGemini ? (
                <OptionChips
                  label="Gemini images"
                  options={GEMINI_IMAGE_MODES}
                  selected={geminiImageMode}
                  optionLabel={(mode) =>
                    mode === "reference"
                      ? "References"
                      : mode === "first_frame"
                        ? "First frame"
                        : "First and last frame"
                  }
                  disabled={busyOrRunning}
                  onSelect={selectGeminiImageMode}
                />
              ) : null}
              {isGemini && geminiImageMode === "first_last" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["first", "First frame", firstFrame, firstFrameInputRef],
                      ["last", "Last frame", lastFrame, lastFrameInputRef],
                    ] as const
                  ).map(([which, label, slot, inputRef]) => {
                    const preview =
                      slot?.source === "upload"
                        ? slot.previewUrl
                        : slot?.source === "avatar"
                          ? activeAvatars.find((asset) => asset.id === slot.id)
                              ?.previewUrl
                          : undefined
                    const caption =
                      slot?.source === "upload"
                        ? slot.file.name
                        : slot?.source === "avatar"
                          ? activeAvatars.find((asset) => asset.id === slot.id)
                              ?.avatar_name
                          : null
                    return (
                      <div key={which} className="flex flex-col gap-2">
                        <Label>{label}</Label>
                        {slot ? (
                          <div className="relative overflow-hidden rounded-lg border bg-muted">
                            {preview ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={preview}
                                alt={label}
                                className="aspect-video w-full object-cover"
                              />
                            ) : (
                              <div className="flex aspect-video items-center justify-center text-xs text-muted-foreground">
                                {label}
                              </div>
                            )}
                            <button
                              type="button"
                              className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                              onClick={() => clearFrame(which)}
                              disabled={busyOrRunning}
                              aria-label={`Remove ${label}`}
                            >
                              <XIcon className="size-3.5" />
                            </button>
                            {caption ? (
                              <p className="truncate px-2 py-1 text-[11px] text-muted-foreground">
                                {caption}
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyOrRunning}
                            onClick={() => inputRef.current?.click()}
                          >
                            <UploadIcon />
                            Add image
                          </Button>
                        )}
                        <input
                          ref={inputRef}
                          type="file"
                          accept={IMAGE_ACCEPT}
                          className="hidden"
                          onChange={(event) => {
                            setFrameFromFile(which, event.target.files)
                            event.target.value = ""
                          }}
                        />
                      </div>
                    )
                  })}
                </div>
              ) : null}
              {isGemini && geminiImageMode === "first_last" ? (
                <p className="text-sm text-muted-foreground">
                  Both images are required. Gemini animates from the first
                  frame to the last, for 3–{GEMINI_OMNI_INTERPOLATION_MAX_SECONDS}s.
                  A library avatar fills the first empty slot.
                </p>
              ) : null}
              {isGemini && geminiImageMode === "first_last" ? null : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>
                  {isGemini && geminiImageMode === "first_frame"
                    ? `First frame (${totalRefs}/1)`
                    : `Reference images (${totalRefs}/${imageLimit})`}
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyOrRunning || totalRefs >= imageLimit}
                  onClick={() => imageInputRef.current?.click()}
                >
                  <UploadIcon />
                  Add images
                </Button>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept={IMAGE_ACCEPT}
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    addImages(event.target.files)
                    event.target.value = ""
                  }}
                />
              </div>
              )}

              {activeAvatars.length > 0 ? (
                <div className="flex flex-col gap-2 rounded-lg border p-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    Pick from asset library (Active)
                  </p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                    {activeAvatars.map((asset) => {
                      const frameRole =
                        firstFrame?.source === "avatar" &&
                        firstFrame.id === asset.id
                          ? "First"
                          : lastFrame?.source === "avatar" &&
                              lastFrame.id === asset.id
                            ? "Last"
                            : null
                      const selected =
                        isGemini && geminiImageMode === "first_last"
                          ? Boolean(frameRole)
                          : selectedAvatarIds.includes(asset.id)
                      const framesFull = Boolean(firstFrame && lastFrame)
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          disabled={
                            busyOrRunning ||
                            (isGemini && geminiImageMode === "first_last"
                              ? framesFull && !selected
                              : !selected && totalRefs >= imageLimit)
                          }
                          onClick={() =>
                            isGemini && geminiImageMode === "first_last"
                              ? toggleFrameAvatar(asset.id)
                              : toggleAvatar(asset.id)
                          }
                          className={cn(
                            "relative overflow-hidden rounded-lg border text-left",
                            selected
                              ? "ring-2 ring-primary"
                              : "opacity-90 hover:opacity-100",
                          )}
                        >
                          {asset.previewUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={asset.previewUrl}
                              alt={asset.name}
                              className="aspect-square w-full object-cover"
                            />
                          ) : (
                            <div className="flex aspect-square items-center justify-center bg-muted text-[10px]">
                              Avatar
                            </div>
                          )}
                          <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-[10px] text-white">
                            {frameRole
                              ? `${frameRole} · ${asset.avatar_name}`
                              : asset.avatar_name}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}

              {isGemini && geminiImageMode === "first_last" ? null : images.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                  {images.map((image, index) => (
                    <div
                      key={image.id}
                      className="relative overflow-hidden rounded-lg border bg-muted"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.previewUrl}
                        alt={`Reference ${index + 1}`}
                        className="aspect-square w-full object-cover"
                      />
                      <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                        @Image{selectedAvatarIds.length + index + 1}
                      </span>
                      <button
                        type="button"
                        className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                        onClick={() => removeImage(image.id)}
                        disabled={busyOrRunning}
                        aria-label={`Remove image ${index + 1}`}
                      >
                        <XIcon className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {isGemini && geminiImageMode === "first_frame"
                    ? "Required. One JPEG, PNG, or WebP, or one library avatar. That image opens the clip."
                    : isGemini
                      ? `Optional. Up to ${GEMINI_OMNI_MAX_REFERENCE_IMAGES} JPEG, PNG, or WebP files, including library avatars. Gemini uses them as subject references.`
                      : "Optional. Verified avatars and/or up to 9 JPEG/PNG/WebP files."}
                </p>
              )}
            </div>

            {isGemini ? null : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>
                  Reference videos ({videos.length}/{MAX_REFERENCE_VIDEOS})
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    busyOrRunning || videos.length >= MAX_REFERENCE_VIDEOS
                  }
                  onClick={() => videoInputRef.current?.click()}
                >
                  <UploadIcon />
                  Add videos
                </Button>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept={VIDEO_ACCEPT}
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    addVideos(event.target.files)
                    event.target.value = ""
                  }}
                />
              </div>
              {videos.length > 0 ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {videos.map((video, index) => (
                    <div
                      key={video.id}
                      className="relative overflow-hidden rounded-lg border bg-muted"
                    >
                      <video
                        src={video.previewUrl}
                        className="aspect-video w-full object-cover"
                        muted
                        playsInline
                        preload="metadata"
                      />
                      <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                        @Video{index + 1}
                      </span>
                      <button
                        type="button"
                        className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                        onClick={() => removeVideo(video.id)}
                        disabled={busyOrRunning}
                        aria-label={`Remove video ${index + 1}`}
                      >
                        <XIcon className="size-3.5" />
                      </button>
                      <p className="truncate px-2 py-1 text-[11px] text-muted-foreground">
                        {video.file.name}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Optional. Up to 3 MP4/MOV clips (≥~640×640, each ~4–30s for
                  edit tasks). Format + duration become adaptive when video is
                  attached.
                </p>
              )}
            </div>
            )}

            {isGemini ? null : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>Reference audio</Label>
                <div className="flex gap-2">
                  {audioFile || audioPath ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyOrRunning}
                      onClick={() => {
                        setAudioFile(null)
                        setAudioPath(null)
                      }}
                    >
                      <Trash2Icon />
                      Remove
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyOrRunning}
                    onClick={() => audioInputRef.current?.click()}
                  >
                    <UploadIcon />
                    {audioFile ? "Replace" : "Add audio"}
                  </Button>
                </div>
                <input
                  ref={audioInputRef}
                  type="file"
                  accept={AUDIO_ACCEPT}
                  className="hidden"
                  onChange={(event) => {
                    onAudioSelected(event.target.files)
                    event.target.value = ""
                  }}
                />
              </div>
              {audioFile ? (
                <p className="text-sm text-muted-foreground">
                  @Audio1 — {audioFile.name}
                  {" · "}
                  duration picker is ignored (Seedance follows the audio)
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Optional. One WAV or MP3 file.
                </p>
              )}
            </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Settings</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <OptionChips
              label="Model"
              options={SEEDANCE_MODELS.map((model) => model.id)}
              selected={modelOptionId}
              optionLabel={(id) =>
                SEEDANCE_MODELS.find((model) => model.id === id)?.label ?? id
              }
              disabled={busyOrRunning}
              onSelect={(id) => {
                setModelOptionId(id)
                if (id === "seedance_2_0_fast") {
                  setQuality("standard")
                }
                if (id === "gemini_omni") {
                  setSmartDuration(false)
                  setDurationSeconds((current) =>
                    Math.min(
                      GEMINI_OMNI_MAX_SECONDS,
                      Math.max(GEMINI_OMNI_MIN_SECONDS, current),
                    ),
                  )
                  setRatio((current) =>
                    current === "9:16" || current === "16:9" ? current : "9:16",
                  )
                  if (geminiImageMode === "first_last") {
                    setDurationSeconds((current) =>
                      Math.min(
                        GEMINI_OMNI_INTERPOLATION_MAX_SECONDS,
                        Math.max(GEMINI_OMNI_MIN_SECONDS, current),
                      ),
                    )
                  }
                  const geminiImageCap =
                    geminiImageMode === "first_frame"
                      ? 1
                      : GEMINI_OMNI_MAX_REFERENCE_IMAGES
                  if (geminiImageMode !== "first_last") {
                    const keptAvatars = selectedAvatarIds.slice(0, geminiImageCap)
                    const room = geminiImageCap - keptAvatars.length
                    if (keptAvatars.length !== selectedAvatarIds.length) {
                      setSelectedAvatarIds(keptAvatars)
                    }
                    if (images.length > room) {
                      setImages((prev) => {
                        for (const image of prev.slice(room)) {
                          URL.revokeObjectURL(image.previewUrl)
                        }
                        return prev.slice(0, room)
                      })
                      toast.message(
                        geminiImageMode === "first_frame"
                          ? "First frame keeps one image."
                          : `Gemini Omni keeps the first ${GEMINI_OMNI_MAX_REFERENCE_IMAGES} reference images.`,
                      )
                    }
                  }
                }
              }}
            />
            {isGemini ? (
              <p className="text-xs text-muted-foreground">
                Google Gemini Omni 1.2. References (up to{" "}
                {GEMINI_OMNI_MAX_REFERENCE_IMAGES}), a first frame, or a first
                and last frame. 9:16 or 16:9, 720p. First and last frame runs
                3–{GEMINI_OMNI_INTERPOLATION_MAX_SECONDS}s. The clip comes back
                on the Gemini webhook, with polling if that call is missed.
              </p>
            ) : null}
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="duration-seconds"
                className="text-xs font-normal text-muted-foreground"
              >
                Duration (seconds)
              </Label>
              <div className="flex items-center gap-3">
                <Input
                  id="duration-seconds"
                  type="number"
                  min={durationMin}
                  max={durationMax}
                  step={1}
                  value={durationSeconds}
                  disabled={
                    busyOrRunning ||
                    (!isGemini &&
                      (smartDuration || Boolean(audioFile) || videos.length > 0))
                  }
                  onChange={(event) => {
                    const next = Number(event.target.value)
                    if (!Number.isFinite(next)) return
                    setDurationSeconds(
                      Math.min(durationMax, Math.max(durationMin, Math.round(next))),
                    )
                  }}
                  className="w-28"
                />
                {isGemini ? null : (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={
                      smartDuration ||
                      Boolean(audioFile) ||
                      videos.length > 0
                    }
                    disabled={
                      busyOrRunning ||
                      Boolean(audioFile) ||
                      videos.length > 0
                    }
                    onChange={(event) => setSmartDuration(event.target.checked)}
                  />
                  Smart
                </label>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {isGemini && geminiImageMode === "first_last"
                  ? `${GEMINI_OMNI_MIN_SECONDS}–${GEMINI_OMNI_INTERPOLATION_MAX_SECONDS}s at 720p`
                  : isGemini
                    ? `${GEMINI_OMNI_MIN_SECONDS}–${GEMINI_OMNI_MAX_SECONDS}s at 720p`
                    : smartDuration || audioFile || videos.length > 0
                    ? "Model chooses length (−1)"
                    : `${CLIP_DURATION_MIN}–${CLIP_DURATION_MAX}s`}
                {!isGemini && audioFile
                  ? " · forced when reference audio is attached"
                  : null}
                {!isGemini && videos.length > 0
                  ? " · forced when reference video is attached"
                  : null}
              </p>
            </div>
            <OptionChips
              label="Format"
              options={isGemini ? GEMINI_OMNI_RATIOS : SEEDANCE_RATIOS}
              selected={ratio}
              optionLabel={(value) => value}
              disabled={busyOrRunning || (!isGemini && videos.length > 0)}
              onSelect={setRatio}
            />
            {!isGemini && videos.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                With reference video, Seedance uses format adaptive.
              </p>
            ) : null}
            {isGemini ? (
              <p className="text-xs text-muted-foreground">
                Resolution is fixed at 720p. 1080p is not requested.
              </p>
            ) : (
            <OptionChips
              label="Quality"
              options={CLIP_QUALITIES}
              selected={quality}
              optionLabel={(value) =>
                value === "pro" ? "Pro 1080p" : "Standard 720p"
              }
              disabled={busyOrRunning || modelOptionId === "seedance_2_0_fast"}
              onSelect={setQuality}
            />
            )}
            {isGemini ? null : (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Native audio</span>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={generateAudio ? "default" : "outline"}
                  disabled={busyOrRunning}
                  onClick={() => setGenerateAudio(true)}
                  className="h-8 text-xs"
                >
                  On
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={!generateAudio ? "default" : "outline"}
                  disabled={busyOrRunning}
                  onClick={() => setGenerateAudio(false)}
                  className="h-8 text-xs"
                >
                  Off
                </Button>
              </div>
            </div>
            )}

            <Button
              type="button"
              size="lg"
              disabled={busyOrRunning || !prompt.trim()}
              onClick={() => void onGenerate()}
              className="w-full"
            >
              {busyOrRunning ? (
                <>
                  <Loader2Icon className="animate-spin" />
                  Generating…
                </>
              ) : (
                "Generate video"
              )}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className={cn("h-fit")}>
        <CardHeader>
          <CardTitle>Result</CardTitle>
          <CardDescription>
            Status updates via webhook + Realtime, with an 8s poll backup.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!job ? (
            <p className="text-sm text-muted-foreground">
              No generation yet. Submit a prompt to start.
            </p>
          ) : null}

          {job ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground">Status</span>
                <span className="font-medium capitalize">{job.status}</span>
              </div>

              {job.status === "queued" || job.status === "processing" ? (
                <Alert>
                  <Loader2Icon className="animate-spin" />
                  <AlertTitle>Rendering</AlertTitle>
                  <AlertDescription>
                    {job.provider === "gemini"
                      ? "Gemini Omni is generating the clip. You can leave this page — the job is saved."
                      : "ModelArk is generating the clip. You can leave this page — the job is saved."}
                  </AlertDescription>
                </Alert>
              ) : null}

              {job.status === "failed" ? (
                <Alert variant="destructive">
                  <AlertTitle>Generation failed</AlertTitle>
                  <AlertDescription>
                    {job.error || "Unknown error"}
                  </AlertDescription>
                </Alert>
              ) : null}

              {job.status === "succeeded" && job.output_url ? (
                <div className="flex flex-col gap-3">
                  <video
                    key={job.output_url}
                    src={job.output_url}
                    controls
                    className="w-full rounded-lg border bg-black"
                  />
                  <a
                    href={job.output_url}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      "inline-flex h-8 items-center justify-center rounded-lg border border-border bg-background px-2.5 text-sm font-medium hover:bg-muted",
                    )}
                  >
                    Download MP4
                  </a>
                </div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
