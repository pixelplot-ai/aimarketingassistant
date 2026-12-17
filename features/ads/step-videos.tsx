"use client"

import { useState } from "react"
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ClapperboardIcon,
  Loader2Icon,
  MicIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
  Volume2Icon,
} from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ExactLogoOverlay } from "@/features/ads/exact-logo-overlay"
import {
  AD_JSON2VIDEO_TRANSITION_LABELS,
  AD_JSON2VIDEO_TRANSITION_STYLES,
  AD_OMNI_MODE_LABELS,
  AD_OMNI_MODES,
  AD_SHOT_MAX_SEC,
  AD_SHOT_MIN_SEC,
  type AdAspectRatio,
  type AdLogoPosition,
  type AdOmniMode,
  type AdTransitionStyle,
} from "@/lib/ads/constants"
import type { AdSceneRow, AdShotWithUrls } from "@/lib/ads/types"
import { cn } from "@/lib/utils"

interface StepVideosProps {
  scenes: Array<AdSceneRow & { shots: AdShotWithUrls[] }>
  aspectRatio: AdAspectRatio
  logoUrl: string | null
  logoPosition: AdLogoPosition
  startingVideos: boolean
  regeneratingShotId: string | null
  onAnimateAllVideos: () => Promise<void>
  onRegenerateSingleVideo: (
    shotId: string,
    patch: {
      omniMode: AdOmniMode
      durationSec: number
      videoPrompt: string
      audioDirection: string
      seed: number | null
    },
  ) => Promise<void>
  onUpdateVolume: (shotId: string, volume: number) => Promise<void>
  onUpdateTransition: (
    shotId: string,
    transitionStyle: AdTransitionStyle,
    transitionDurationSec: number,
  ) => Promise<void>
  onProceedToRender: () => void
}

export function StepVideos({
  scenes,
  aspectRatio,
  logoUrl,
  logoPosition,
  startingVideos,
  regeneratingShotId,
  onAnimateAllVideos,
  onRegenerateSingleVideo,
  onUpdateVolume,
  onUpdateTransition,
  onProceedToRender,
}: StepVideosProps) {
  const shotsWithScene = scenes.flatMap((scene) =>
    scene.shots.map((shot) => ({ scene, shot })),
  )
  const allShots = shotsWithScene.map((item) => item.shot)
  const [openShotId, setOpenShotId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        omniMode: AdOmniMode
        durationSec: number
        videoPrompt: string
        audioDirection: string
        seed: string
        audioVolume: number
        transitionStyle: AdTransitionStyle
        transitionDurationSec: number
      }
    >
  >({})

  function getDraft(shot: AdShotWithUrls) {
    return (
      drafts[shot.id] ?? {
        omniMode: shot.omni_mode,
        durationSec: shot.duration_sec,
        videoPrompt: shot.video_prompt,
        audioDirection: shot.audio_direction,
        seed: shot.seed != null ? String(shot.seed) : "",
        audioVolume: Number(shot.audio_volume ?? 1),
        transitionStyle: shot.transition_style ?? "fade",
        transitionDurationSec: Number(shot.transition_duration_sec ?? 0.35),
      }
    )
  }

  function updateDraft(
    shot: AdShotWithUrls,
    patch: Partial<ReturnType<typeof getDraft>>,
  ) {
    const cur = getDraft(shot)
    setDrafts((prev) => ({
      ...prev,
      [shot.id]: { ...cur, ...patch },
    }))
  }

  const readyCount = allShots.filter(
    (s) => s.video_status === "succeeded" && Boolean(s.video_url),
  ).length
  const allSucceeded = allShots.length > 0 && readyCount === allShots.length
  const anyProcessing = allShots.some(
    (s) => s.video_status === "queued" || s.video_status === "processing",
  )

  const videoBoxClass =
    aspectRatio === "9:16" ? "aspect-[9/16] max-h-80" : "aspect-video"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight">Video Clips</h2>
          <span className="rounded-md bg-secondary/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {readyCount}/{allShots.length} ready
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 px-2.5 text-xs"
            disabled={startingVideos || anyProcessing}
            onClick={() => void onAnimateAllVideos()}
          >
            {startingVideos || anyProcessing ? (
              <Loader2Icon className="mr-1 size-3 animate-spin" />
            ) : (
              <RefreshCwIcon className="mr-1 size-3" />
            )}
            {anyProcessing ? "Generating..." : "Animate All"}
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-7 px-3 text-xs"
            disabled={!allSucceeded}
            onClick={onProceedToRender}
          >
            <ClapperboardIcon className="mr-1 size-3" />
            Final Render
          </Button>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {shotsWithScene.map(({ scene, shot }, flatIdx) => {
          const draft = getDraft(shot)
          const isBranding = scene.role === "branding"
          const busy =
            regeneratingShotId === shot.id ||
            shot.video_status === "queued" ||
            shot.video_status === "processing"
          const isOpen = openShotId === shot.id

          return (
            <div
              key={shot.id}
              className="flex flex-col gap-2.5 rounded-xl bg-card p-3 shadow-2xs ring-1 ring-border/60"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  Shot {shot.order_index + 1} · {draft.durationSec}s
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize",
                    shot.video_status === "succeeded"
                      ? "bg-emerald-500/15 text-emerald-700"
                      : shot.video_status === "failed"
                        ? "bg-rose-500/15 text-rose-700"
                        : busy
                          ? "bg-amber-500/15 text-amber-700"
                          : "bg-secondary text-muted-foreground",
                  )}
                >
                  {shot.video_status}
                </span>
              </div>

              <div
                className={cn(
                  "relative flex items-center justify-center overflow-hidden rounded-lg bg-[var(--studio-stage)]",
                  videoBoxClass,
                )}
              >
                {shot.video_url ? (
                  <>
                    <video
                      key={shot.video_url}
                      src={shot.video_url}
                      controls
                      playsInline
                      className="h-full w-full object-contain"
                    />
                    {!isBranding ? (
                      <ExactLogoOverlay src={logoUrl} position={logoPosition} />
                    ) : null}
                  </>
                ) : busy ? (
                  <div className="flex flex-col items-center gap-1.5 text-[11px] text-white/75">
                    <Loader2Icon className="size-5 animate-spin" />
                    <span>Generating clip...</span>
                  </div>
                ) : (
                  <span className="text-[11px] text-white/45">Not animated</span>
                )}
              </div>

              {shot.video_error ? (
                <Alert variant="destructive">
                  <AlertDescription className="text-[11px]">
                    {shot.video_error}
                  </AlertDescription>
                </Alert>
              ) : null}

              {/* Slim volume bar + Tune toggle */}
              <div className="flex items-center gap-2">
                <div className="flex flex-1 items-center gap-1.5 rounded-md bg-muted/50 px-2 py-1">
                  <Volume2Icon className="size-3 shrink-0 text-muted-foreground" />
                  <input
                    type="range"
                    aria-label="Clip volume"
                    className="h-1 flex-1 accent-primary"
                    min={0}
                    max={2}
                    step={0.05}
                    value={draft.audioVolume}
                    onChange={(e) =>
                      updateDraft(shot, {
                        audioVolume: Number(e.target.value),
                      })
                    }
                    onMouseUp={() =>
                      void onUpdateVolume(shot.id, draft.audioVolume)
                    }
                    onTouchEnd={() =>
                      void onUpdateVolume(shot.id, draft.audioVolume)
                    }
                  />
                  <span className="w-7 text-right font-mono text-[10px] text-muted-foreground">
                    {draft.audioVolume.toFixed(1)}x
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setOpenShotId(isOpen ? null : shot.id)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <SlidersHorizontalIcon className="size-3" />
                  Tune
                  {isOpen ? (
                    <ChevronUpIcon className="size-3" />
                  ) : (
                    <ChevronDownIcon className="size-3" />
                  )}
                </button>
              </div>

              {shot.voiceover_url ? (
                <div className="flex items-center gap-1.5 rounded-lg bg-muted/45 px-2 py-1 ring-1 ring-border/40">
                  <MicIcon className="size-3 shrink-0 text-primary" />
                  <audio
                    controls
                    preload="none"
                    src={shot.voiceover_url}
                    className="h-6 flex-1"
                  />
                  {shot.voiceover_duration_sec != null ? (
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {Number(shot.voiceover_duration_sec).toFixed(1)}s
                    </span>
                  ) : null}
                </div>
              ) : null}

              {isOpen ? (
                <div className="flex flex-col gap-2 border-t border-border/60 pt-2">
                  {flatIdx > 0 ? (
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="col-span-2 flex flex-col gap-1">
                        <Label className="text-[10px] text-muted-foreground">
                          Transition In (JSON2Video)
                        </Label>
                        <select
                          className="h-7 rounded-md border-0 bg-card px-1.5 text-[11px] outline-none ring-1 ring-border/60"
                          value={draft.transitionStyle}
                          onChange={(e) => {
                            const nextStyle = e.target
                              .value as AdTransitionStyle
                            updateDraft(shot, { transitionStyle: nextStyle })
                            void onUpdateTransition(
                              shot.id,
                              nextStyle,
                              draft.transitionDurationSec,
                            )
                          }}
                        >
                          {AD_JSON2VIDEO_TRANSITION_STYLES.map((st) => (
                            <option key={st} value={st}>
                              {AD_JSON2VIDEO_TRANSITION_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label className="text-[10px] text-muted-foreground">
                          Dur. (s)
                        </Label>
                        <Input
                          type="number"
                          step={0.05}
                          min={0.2}
                          max={0.8}
                          disabled={draft.transitionStyle === "cut"}
                          className="h-7 text-xs"
                          value={draft.transitionDurationSec}
                          onChange={(e) => {
                            const n = Number(e.target.value)
                            if (Number.isFinite(n)) {
                              const clamped = Math.min(0.8, Math.max(0.2, n))
                              updateDraft(shot, {
                                transitionDurationSec: clamped,
                              })
                            }
                          }}
                          onBlur={() =>
                            void onUpdateTransition(
                              shot.id,
                              draft.transitionStyle,
                              draft.transitionDurationSec,
                            )
                          }
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] text-muted-foreground">
                        Duration
                      </Label>
                      <Input
                        type="number"
                        className="h-7 text-xs"
                        min={AD_SHOT_MIN_SEC}
                        max={AD_SHOT_MAX_SEC}
                        step={1}
                        value={draft.durationSec}
                        onChange={(e) => {
                          const next = Number(e.target.value)
                          if (!Number.isFinite(next)) return
                          const max = AD_SHOT_MAX_SEC
                          updateDraft(shot, {
                            durationSec: Math.min(
                              max,
                              Math.max(AD_SHOT_MIN_SEC, Math.round(next)),
                            ),
                          })
                        }}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] text-muted-foreground">
                        Mode
                      </Label>
                      <select
                        className="h-7 rounded-md border-0 bg-card px-1.5 text-[11px] outline-none ring-1 ring-border/60"
                        value={draft.omniMode}
                        onChange={(e) => {
                          const omniMode = e.target.value as AdOmniMode
                          updateDraft(shot, {
                            omniMode,
                            durationSec: Math.min(draft.durationSec, AD_SHOT_MAX_SEC),
                          })
                        }}
                      >
                        {AD_OMNI_MODES.map((m) => (
                          <option key={m} value={m}>
                            {AD_OMNI_MODE_LABELS[m]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-[10px] text-muted-foreground">
                        Seed
                      </Label>
                      <Input
                        type="number"
                        className="h-7 text-xs"
                        placeholder="Auto"
                        value={draft.seed}
                        onChange={(e) =>
                          updateDraft(shot, { seed: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-[10px] text-muted-foreground">
                      Motion Prompt
                    </Label>
                    <Textarea
                      rows={2}
                      className="text-xs"
                      value={draft.videoPrompt}
                      onChange={(e) =>
                        updateDraft(shot, { videoPrompt: e.target.value })
                      }
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-[10px] text-muted-foreground">
                      Audio Direction
                    </Label>
                    <Textarea
                      rows={2}
                      className="text-xs"
                      value={draft.audioDirection}
                      onChange={(e) =>
                        updateDraft(shot, { audioDirection: e.target.value })
                      }
                    />
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 text-xs"
                    disabled={busy}
                    onClick={() => {
                      const seedNum = draft.seed.trim()
                        ? Number(draft.seed.trim())
                        : null
                      void onRegenerateSingleVideo(shot.id, {
                        omniMode: draft.omniMode,
                        durationSec: draft.durationSec,
                        videoPrompt: draft.videoPrompt,
                        audioDirection: draft.audioDirection,
                        seed:
                          seedNum != null && Number.isInteger(seedNum)
                            ? seedNum
                            : null,
                      })
                    }}
                  >
                    {busy ? (
                      <Loader2Icon className="mr-1 size-3 animate-spin" />
                    ) : (
                      <RefreshCwIcon className="mr-1 size-3" />
                    )}
                    Regenerate Clip
                  </Button>
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
