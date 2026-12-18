"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeftIcon, CheckIcon, Loader2Icon } from "lucide-react"
import { toast } from "sonner"

import { buttonVariants } from "@/components/ui/button"
import { StepBrandAssets } from "@/features/ads/step-brand-assets"
import { StepConcept } from "@/features/ads/step-concept"
import { StepFrames } from "@/features/ads/step-frames"
import { StepOptions } from "@/features/ads/step-options"
import { StepRender } from "@/features/ads/step-render"
import { StepScriptShots } from "@/features/ads/step-script-shots"
import { StepVideos } from "@/features/ads/step-videos"
import { StepVoice } from "@/features/ads/step-voice"
import type {
  AdAssetKind,
  AdOmniMode,
  AdTransitionStyle,
} from "@/lib/ads/constants"
import type { AdConcept, AdSettings, BrandBrief } from "@/lib/ads/schemas"
import type { AdProjectDetail } from "@/lib/ads/types"
import { cn } from "@/lib/utils"

const STEPS = [
  { id: 1, label: "Brand" },
  { id: 2, label: "Style" },
  { id: 3, label: "Concept" },
  { id: 4, label: "Script" },
  { id: 5, label: "Voice" },
  { id: 6, label: "Board" },
  { id: 7, label: "Video" },
  { id: 8, label: "Render" },
] as const

function initialStepForProject(detail: AdProjectDetail): number {
  if (detail.project.status === "scripting") return 3
  if (detail.project.final_video_url || detail.latestRenderJob) return 8
  const shots = detail.scenes.flatMap((s) => s.shots)
  if (shots.some((s) => s.video_status !== "pending")) return 7
  if (shots.some((s) => s.image_status !== "pending")) return 6
  if (shots.length > 0 && detail.project.settings.voiceId) return 5
  if (shots.length > 0) return 4
  if (detail.project.concept) return 3
  return 1
}

async function readApiJson<T>(res: Response, fallbackError: string): Promise<T> {
  if (res.redirected && res.url.includes("/login")) {
    throw new Error("Session expired. Please sign in again.")
  }

  const contentType = res.headers.get("content-type") ?? ""
  const text = await res.text()
  let data: unknown = null

  if (text && (contentType.includes("application/json") || text.trimStart().startsWith("{") || text.trimStart().startsWith("["))) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }

  if (!res.ok) {
    if (data && typeof data === "object" && "error" in data && typeof (data as { error?: unknown }).error === "string" && (data as { error: string }).error.trim()) {
      throw new Error((data as { error: string }).error)
    }
    if (res.status === 504) {
      throw new Error("Server timed out (504). Please try again.")
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error("Session expired or unauthorized. Please sign in again.")
    }
    const trimmed = text.trim()
    const vercelCode = trimmed.match(/\b(FUNCTION_INVOCATION_[A-Z_]+|MIDDLEWARE_INVOCATION_[A-Z_]+|EDGE_FUNCTION_[A-Z_]+)\b/)?.[1]
    if (trimmed) {
      console.error(`[ads] Non-JSON error (${res.status}):`, trimmed.slice(0, 400))
    }
    throw new Error(
      vercelCode
        ? `${fallbackError} (HTTP ${res.status}: ${vercelCode})`
        : `${fallbackError} (HTTP ${res.status})`,
    )
  }

  if (data === null) {
    throw new Error(`${fallbackError}: unexpected non-JSON server response.`)
  }

  return data as T
}

export function AdWorkspace({ projectId }: { projectId: string }) {
  const [detail, setDetail] = useState<AdProjectDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [step, setStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const [generatingConcept, setGeneratingConcept] = useState(false)
  const [generatingPlan, setGeneratingPlan] = useState(false)
  const [savingShotId, setSavingShotId] = useState<string | null>(null)
  const [savingPlateId, setSavingPlateId] = useState<string | null>(null)
  const [generatingFrames, setGeneratingFrames] = useState(false)
  const [regeneratingFrameShotId, setRegeneratingFrameShotId] = useState<
    string | null
  >(null)
  const [regeneratingVoiceShotId, setRegeneratingVoiceShotId] = useState<
    string | null
  >(null)
  const [regeneratingDecorId, setRegeneratingDecorId] = useState<string | null>(
    null,
  )
  const [uploadingCharacterId, setUploadingCharacterId] = useState<
    string | null
  >(null)
  const [regeneratingCharacterId, setRegeneratingCharacterId] = useState<
    string | null
  >(null)
  const [startingVideos, setStartingVideos] = useState(false)
  const [regeneratingVideoShotId, setRegeneratingVideoShotId] = useState<
    string | null
  >(null)
  const [rendering, setRendering] = useState(false)
  const [generatingSoundtrack, setGeneratingSoundtrack] = useState(false)

  const fetchDetail = useCallback(
    async (withReconcile = false, pickInitialStep = false) => {
      const endpoint = withReconcile
        ? `/api/ads/projects/${projectId}/status`
        : `/api/ads/projects/${projectId}`
      const res = await fetch(endpoint)
      const next = await readApiJson<AdProjectDetail>(
        res,
        "Failed to load campaign",
      )
      setDetail(next)
      if (pickInitialStep) {
        setStep(initialStepForProject(next))
      }
    },
    [projectId],
  )

  useEffect(() => {
    let cancelled = false
    async function loadInitial() {
      try {
        const res = await fetch(`/api/ads/projects/${projectId}`)
        const next = await readApiJson<AdProjectDetail>(
          res,
          "Failed to load campaign",
        )
        if (cancelled) return
        setDetail(next)
        setStep(initialStepForProject(next))
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err instanceof Error ? err.message : "Could not load campaign",
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void loadInitial()
    return () => {
      cancelled = true
    }
  }, [projectId])

  const isScripting = detail?.project.status === "scripting"
  const isGeneratingPlan = generatingPlan || isScripting
  const prevStatusRef = useRef<string | null>(null)

  useEffect(() => {
    const currentStatus = detail?.project.status ?? null
    const prevStatus = prevStatusRef.current
    prevStatusRef.current = currentStatus

    if (prevStatus === "scripting" && currentStatus === "scripted") {
      toast.success("Script generated.")
      setStep(4)
    } else if (prevStatus === "scripting" && currentStatus === "failed") {
      toast.error(detail?.project.error || "Could not generate script")
    }
  }, [detail?.project.status, detail?.project.error])

  const hasActiveRemoteJobs = Boolean(
    isScripting ||
      detail?.scenes
        .flatMap((s) => s.shots)
        .some(
          (shot) =>
            shot.video_status === "queued" || shot.video_status === "processing",
        ) ||
      detail?.latestRenderJob?.status === "queued" ||
      detail?.latestRenderJob?.status === "processing",
  )

  useEffect(() => {
    if (!hasActiveRemoteJobs) return
    const intervalMs = isScripting ? 3000 : 5000
    const timer = setInterval(() => {
      void fetchDetail(true, false).catch(() => {
        // Ignore transient polling failures
      })
    }, intervalMs)
    return () => clearInterval(timer)
  }, [hasActiveRemoteJobs, isScripting, fetchDetail])

  async function patchProject(payload: Record<string, unknown>) {
    setSaving(true)
    try {
      const res = await fetch(`/api/ads/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await readApiJson<AdProjectDetail>(res, "Save failed")
      setDetail(data)
      toast.success("Saved.")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed")
      throw err
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveBrandAndAssets(payload: {
    title: string
    brandBrief: BrandBrief
    assetUpdates: Array<{
      id: string
      kind: AdAssetKind
      label: string
      isSelected: boolean
    }>
  }) {
    await patchProject(payload)
  }

  async function handleSaveSettings(settings: AdSettings) {
    await patchProject({ settings })
  }

  async function handleGenerateConcept(
    settings?: AdSettings,
    options?: { shuffle?: boolean },
  ) {
    setGeneratingConcept(true)
    try {
      if (settings) {
        await patchProject({ settings })
      }
      const res = await fetch(`/api/ads/projects/${projectId}/concept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shuffle: Boolean(options?.shuffle) }),
      })
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Concept generation failed",
      )
      setDetail(data)
      toast.success(
        options?.shuffle
          ? "New creative angle generated."
          : "Concept generated.",
      )
      setStep(3)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not generate concept",
      )
    } finally {
      setGeneratingConcept(false)
    }
  }

  async function handleSaveConcept(concept: AdConcept) {
    await patchProject({ concept })
  }

  async function handleGeneratePlanFromConcept(concept: AdConcept) {
    setGeneratingPlan(true)
    try {
      await patchProject({ concept })
      const res = await fetch(`/api/ads/projects/${projectId}/plan`, {
        method: "POST",
      })
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Script generation failed",
      )
      setDetail(data)
      if (data.project.status === "scripted") {
        toast.success("Script generated.")
        setStep(4)
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not generate script",
      )
    } finally {
      setGeneratingPlan(false)
    }
  }

  async function handleSaveShot(
    shotId: string,
    patch: {
      durationSec?: number
      omniMode?: AdOmniMode
      includeProductPhoto?: boolean
      cameraMovement?: string
      imagePrompt?: string
      endImagePrompt?: string | null
      imagePrompts?: string[]
      videoPrompt?: string
      audioDirection?: string
      voiceoverText?: string
      overlayText?: string
      audioVolume?: number
      transitionStyle?: AdTransitionStyle
      transitionDurationSec?: number
      refAssetIds?: string[]
      seed?: number | null
    },
  ) {
    setSavingShotId(shotId)
    try {
      const res = await fetch(
        `/api/ads/projects/${projectId}/shots/${shotId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      )
      const data = await readApiJson<AdProjectDetail>(res, "Shot update failed")
      setDetail(data)
      toast.success("Shot saved.")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Shot update failed")
      throw err
    } finally {
      setSavingShotId(null)
    }
  }

  async function handleSaveDecorPrompt(decorId: string, imagePrompt: string) {
    setSavingPlateId(decorId)
    try {
      await patchProject({ sceneDecors: [{ id: decorId, imagePrompt }] })
    } finally {
      setSavingPlateId(null)
    }
  }

  async function handleSaveCharacterPrompt(
    characterId: string,
    imagePrompt: string,
  ) {
    setSavingPlateId(characterId)
    try {
      await patchProject({
        sceneCharacters: [{ id: characterId, imagePrompt }],
      })
    } finally {
      setSavingPlateId(null)
    }
  }

  async function handleGenerateAllFrames(options?: {
    regenerateDecors?: boolean
    regenerateCharacters?: boolean
    regenerateCharacterSheet?: boolean
  }) {
    setGeneratingFrames(true)
    try {
      const res = await fetch(
        `/api/ads/projects/${projectId}/frames/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options ?? {}),
        },
      )
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Frame generation failed",
      )
      setDetail(data)
      toast.success("Storyboard & voiceovers generated.")
      setStep(6)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Frame generation failed",
      )
    } finally {
      setGeneratingFrames(false)
    }
  }

  async function handleRegenerateDecor(decorId: string, imagePrompt: string) {
    setRegeneratingDecorId(decorId)
    try {
      await patchProject({ sceneDecors: [{ id: decorId, imagePrompt }] })
      const res = await fetch(
        `/api/ads/projects/${projectId}/frames/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decorId }),
        },
      )
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Decor regeneration failed",
      )
      setDetail(data)
      toast.success("Decor regenerated.")
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Decor regeneration failed",
      )
    } finally {
      setRegeneratingDecorId(null)
    }
  }

  async function handleRegenerateCharacter(
    characterId: string,
    imagePrompt: string,
  ) {
    setRegeneratingCharacterId(characterId)
    try {
      await patchProject({
        sceneCharacters: [{ id: characterId, imagePrompt }],
      })
      const res = await fetch(
        `/api/ads/projects/${projectId}/frames/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ characterId }),
        },
      )
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Character regeneration failed",
      )
      setDetail(data)
      toast.success("Character regenerated.")
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Character regeneration failed",
      )
    } finally {
      setRegeneratingCharacterId(null)
    }
  }

  async function handleUploadCharacterAvatar(characterId: string, file: File) {
    setUploadingCharacterId(characterId)
    try {
      const form = new FormData()
      form.append("file", file)
      form.append("kind", "character_sheet")
      form.append("label", file.name.replace(/\.[^.]+$/, ""))
      form.append("characterId", characterId)
      const res = await fetch(`/api/ads/projects/${projectId}/assets`, {
        method: "POST",
        body: form,
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(data.error || "Avatar upload failed")
      await fetchDetail(false, false)
      toast.success("Avatar set. Shots will use this exact photo.")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Avatar upload failed")
    } finally {
      setUploadingCharacterId(null)
    }
  }

  async function handleRegenerateShotFrame(
    shotId: string,
    imagePrompts: string[],
  ) {
    setRegeneratingFrameShotId(shotId)
    try {
      await handleSaveShot(shotId, { imagePrompts })
      const res = await fetch(
        `/api/ads/projects/${projectId}/frames/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shotId }),
        },
      )
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Frame regeneration failed",
      )
      setDetail(data)
      toast.success("Shot regenerated.")
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Frame regeneration failed",
      )
    } finally {
      setRegeneratingFrameShotId(null)
    }
  }

  async function handleRegenerateShotVoiceover(
    shotId: string,
    voiceoverText?: string,
  ) {
    setRegeneratingVoiceShotId(shotId)
    try {
      if (voiceoverText !== undefined) {
        await handleSaveShot(shotId, { voiceoverText })
      }
      const res = await fetch(
        `/api/ads/projects/${projectId}/voiceovers/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shotId }),
        },
      )
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Voiceover generation failed",
      )
      setDetail(data)
      toast.success("Voiceover updated & shot duration synced.")
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Voiceover generation failed",
      )
    } finally {
      setRegeneratingVoiceShotId(null)
    }
  }

  async function handleAnimateAllVideos() {
    setStartingVideos(true)
    try {
      const res = await fetch(
        `/api/ads/projects/${projectId}/videos/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      )
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Video generation failed",
      )
      setDetail(data)
      toast.success("Video clips started.")
      setStep(7)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not start videos",
      )
    } finally {
      setStartingVideos(false)
    }
  }

  async function handleRegenerateSingleVideo(
    shotId: string,
    patch: {
      omniMode: AdOmniMode
      durationSec: number
      videoPrompt: string
      audioDirection: string
      seed: number | null
    },
  ) {
    setRegeneratingVideoShotId(shotId)
    try {
      await handleSaveShot(shotId, patch)
      const res = await fetch(
        `/api/ads/projects/${projectId}/videos/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shotId }),
        },
      )
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Clip regeneration failed",
      )
      setDetail(data)
      toast.success("Clip queued.")
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Clip regeneration failed",
      )
    } finally {
      setRegeneratingVideoShotId(null)
    }
  }

  async function handleSaveSoundtrackBrief(brief: string) {
    if (!detail) return
    setSavingPlateId("soundtrack")
    try {
      await patchProject({
        soundBible: {
          ...detail.project.sound_bible,
          musicBedStyle: brief,
        },
      })
    } finally {
      setSavingPlateId(null)
    }
  }

  async function handleGenerateSoundtrack(input: {
    musicBedStyle: string
    durationSec: number
    startSec: number
    volume: number
  }) {
    setGeneratingSoundtrack(true)
    try {
      const res = await fetch(`/api/ads/projects/${projectId}/soundtrack`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          musicBedStyle: input.musicBedStyle,
          durationSec: input.durationSec,
          startSec: input.startSec,
          volume: input.volume,
        }),
      })
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Soundtrack generation failed",
      )
      setDetail(data)
      toast.success("Soundtrack ready.")
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Soundtrack generation failed",
      )
      void fetchDetail(false, false).catch(() => {
        // The failed status is already stored; a refresh miss is non-blocking.
      })
      throw err
    } finally {
      setGeneratingSoundtrack(false)
    }
  }

  async function handleStartRender(mix: {
    durationSec: number
    startSec: number
    volume: number
  }) {
    setRendering(true)
    try {
      const res = await fetch(`/api/ads/projects/${projectId}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          soundtrackDurationSec: mix.durationSec,
          soundtrackStartSec: mix.startSec,
          soundtrackVolume: mix.volume,
        }),
      })
      const data = await readApiJson<AdProjectDetail>(
        res,
        "Final render failed",
      )
      setDetail(data)
      toast.success("Final render started.")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Final render failed")
    } finally {
      setRendering(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-xs text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" />
        Loading workspace...
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="flex flex-col items-start gap-3 py-12">
        <p className="text-sm text-muted-foreground">Campaign not found.</p>
        <Link
          href="/ads"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Back to campaigns
        </Link>
      </div>
    )
  }

  const hasConcept = Boolean(detail.project.concept)
  const allShots = detail.scenes.flatMap((s) => s.shots)
  const hasScenes = allShots.length > 0
  const hasVoice = Boolean(detail.project.settings.voiceId)
  const hasFrames = allShots.some((s) => s.image_status === "ready")
  const hasVideos = allShots.some((s) => s.video_status === "succeeded")
  const hasRender = Boolean(detail.project.final_video_url)

  const selectedLogoUrl =
    detail.assets.find((a) => a.is_selected && a.kind === "brand_logo")
      ?.signed_url ?? null

  function isStepDone(id: number): boolean {
    if (id === 1) return Boolean(detail?.project.brand_brief.brandName)
    if (id === 2) return hasConcept
    if (id === 3) return hasScenes
    if (id === 4) return hasVoice || hasFrames
    if (id === 5) return hasFrames
    if (id === 6) return hasVideos
    if (id === 7) return hasRender
    return hasRender
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 pb-6">
      {/* Unified compact sticky top studio bar */}
      <header className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card/90 px-3 py-2 shadow-2xs ring-1 ring-border/60 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/ads"
            aria-label="Back to campaigns"
            className="flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="max-w-52 truncate text-sm font-semibold tracking-tight sm:max-w-64">
                {detail.project.title}
              </h1>
              <span className="hidden items-center gap-1 rounded-md bg-secondary/80 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex">
                {detail.project.settings.aspectRatio} · ~
                {detail.project.settings.targetDurationSec}s ·{" "}
                {detail.project.settings.language.toUpperCase()}
              </span>
              {hasActiveRemoteJobs ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                  <span className="size-1.5 animate-pulse rounded-full bg-amber-500" />
                  Live
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <nav
          aria-label="Ad workflow steps"
          className="flex items-center gap-0.5 overflow-x-auto rounded-lg bg-secondary/70 p-0.5"
        >
          {STEPS.map((s) => {
            const disabled = s.id >= 4 && !hasScenes
            const active = step === s.id
            const done = !active && isStepDone(s.id)
            return (
              <button
                key={s.id}
                type="button"
                disabled={disabled}
                onClick={() => setStep(s.id)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all",
                  active
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-card/80 hover:text-foreground",
                  disabled && "cursor-not-allowed opacity-40 hover:bg-transparent",
                )}
              >
                <span
                  className={cn(
                    "flex size-4 items-center justify-center rounded-full text-[10px] font-semibold",
                    active
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : done
                        ? "bg-emerald-500/15 text-emerald-700"
                        : "bg-background/80 text-muted-foreground",
                  )}
                >
                  {done ? <CheckIcon className="size-2.5" /> : s.id}
                </span>
                <span>{s.label}</span>
              </button>
            )
          })}
        </nav>
      </header>

      {step === 1 ? (
        <StepBrandAssets
          key={`brand-${detail.assets.length}-${detail.project.updated_at}`}
          projectId={projectId}
          title={detail.project.title}
          brandBrief={detail.project.brand_brief}
          assets={detail.assets}
          saving={saving}
          onSave={handleSaveBrandAndAssets}
          onAssetsChanged={() => fetchDetail(false, false)}
          onNext={() => setStep(2)}
        />
      ) : null}

      {step === 2 ? (
        <StepOptions
          projectId={projectId}
          brandBrief={detail.project.brand_brief}
          settings={detail.project.settings}
          saving={saving}
          generatingConcept={generatingConcept}
          hasExistingConcept={hasConcept}
          onSaveSettings={handleSaveSettings}
          onGenerateConcept={handleGenerateConcept}
          onRecommended={setDetail}
        />
      ) : null}

      {step === 3 ? (
        <StepConcept
          key={`concept-${detail.project.updated_at}`}
          concept={detail.project.concept}
          creativeRecipe={detail.project.creative_recipe}
          assets={detail.assets}
          targetDurationSec={detail.project.settings.targetDurationSec}
          enableEndCard={detail.project.settings.enableEndCard}
          saving={saving}
          generatingConcept={generatingConcept}
          generatingPlan={isGeneratingPlan}
          hasExistingScenes={hasScenes}
          onSaveConcept={handleSaveConcept}
          onRegenerateConcept={(shuffle) =>
            handleGenerateConcept(undefined, { shuffle })
          }
          onGeneratePlanFromConcept={handleGeneratePlanFromConcept}
        />
      ) : null}

      {step === 4 ? (
        <StepScriptShots
          key={`script-${detail.scenes.length}-${detail.project.updated_at}`}
          scenes={detail.scenes}
          decors={detail.decors}
          characters={detail.characters}
          savingShotId={savingShotId}
          savingPlateId={savingPlateId}
          onSaveShot={handleSaveShot}
          onSaveDecorPrompt={handleSaveDecorPrompt}
          onSaveCharacterPrompt={handleSaveCharacterPrompt}
          musicBedStyle={detail.project.sound_bible.musicBedStyle}
          savingSoundtrack={savingPlateId === "soundtrack"}
          onSaveSoundtrackBrief={handleSaveSoundtrackBrief}
          onProceedToVoice={() => setStep(5)}
        />
      ) : null}

      {step === 5 ? (
        <StepVoice
          key={`voice-${detail.project.settings.voiceId}-${detail.project.updated_at}`}
          settings={detail.project.settings}
          scenes={detail.scenes}
          saving={saving}
          savingShotId={savingShotId}
          generatingFrames={generatingFrames}
          onSaveVoiceSettings={async (voicePatch) => {
            await patchProject({
              settings: { ...detail.project.settings, ...voicePatch },
            })
          }}
          onSaveShotVoiceover={async (shotId, voiceoverText) => {
            await handleSaveShot(shotId, { voiceoverText })
          }}
          onGenerateBoardAndVoiceovers={() => handleGenerateAllFrames()}
          onGoToBoard={() => setStep(6)}
        />
      ) : null}

      {step === 6 ? (
        <StepFrames
          scenes={detail.scenes}
          decors={detail.decors}
          characters={detail.characters}
          assets={detail.assets}
          aspectRatio={detail.project.settings.aspectRatio}
          logoUrl={selectedLogoUrl}
          logoPosition={detail.project.settings.logoPosition}
          hasPresenter={detail.project.settings.hasPresenter}
          selectedVoiceName={detail.project.settings.voiceName}
          hasSelectedVoice={Boolean(detail.project.settings.voiceId)}
          generatingFrames={generatingFrames}
          regeneratingShotId={regeneratingFrameShotId}
          regeneratingVoiceShotId={regeneratingVoiceShotId}
          regeneratingDecorId={regeneratingDecorId}
          regeneratingCharacterId={regeneratingCharacterId}
          uploadingCharacterId={uploadingCharacterId}
          startingVideos={startingVideos}
          onGenerateAllFrames={handleGenerateAllFrames}
          onRegenerateDecor={handleRegenerateDecor}
          onRegenerateCharacter={handleRegenerateCharacter}
          onUploadCharacterAvatar={handleUploadCharacterAvatar}
          onRegenerateShotFrame={handleRegenerateShotFrame}
          onRegenerateShotVoiceover={handleRegenerateShotVoiceover}
          onAnimateAllVideos={handleAnimateAllVideos}
        />
      ) : null}

      {step === 7 ? (
        <StepVideos
          scenes={detail.scenes}
          aspectRatio={detail.project.settings.aspectRatio}
          logoUrl={selectedLogoUrl}
          logoPosition={detail.project.settings.logoPosition}
          startingVideos={startingVideos}
          regeneratingShotId={regeneratingVideoShotId}
          onAnimateAllVideos={handleAnimateAllVideos}
          onRegenerateSingleVideo={handleRegenerateSingleVideo}
          onUpdateVolume={async (shotId, audioVolume) => {
            await handleSaveShot(shotId, { audioVolume })
          }}
          onUpdateTransition={async (
            shotId,
            transitionStyle,
            transitionDurationSec,
          ) => {
            await handleSaveShot(shotId, {
              transitionStyle,
              transitionDurationSec,
            })
          }}
          onProceedToRender={() => setStep(8)}
        />
      ) : null}

      {step === 8 ? (
        <StepRender
          title={detail.project.title}
          brandBrief={detail.project.brand_brief}
          settings={detail.project.settings}
          scenes={detail.scenes}
          finalVideoUrl={detail.project.final_video_url}
          latestRenderJob={detail.latestRenderJob}
          rendering={rendering}
          musicBedStyle={detail.project.sound_bible.musicBedStyle}
          soundtrackUrl={detail.project.soundtrack_url}
          soundtrackStatus={detail.project.soundtrack_status}
          soundtrackError={detail.project.soundtrack_error}
          soundtrackPrompt={detail.project.soundtrack_prompt}
          soundtrackDurationSec={detail.project.soundtrack_duration_sec}
          soundtrackStartSec={detail.project.soundtrack_start_sec}
          soundtrackVolume={detail.project.soundtrack_volume}
          generatingSoundtrack={generatingSoundtrack}
          onSaveOverlaySettings={async (patch) => {
            await patchProject({
              settings: { ...detail.project.settings, ...patch.settings },
              soundtrackDurationSec: patch.soundtrackDurationSec,
              soundtrackStartSec: patch.soundtrackStartSec,
              soundtrackVolume: patch.soundtrackVolume,
            })
          }}
          onStartRender={handleStartRender}
          onGenerateSoundtrack={handleGenerateSoundtrack}
        />
      ) : null}
    </div>
  )
}
