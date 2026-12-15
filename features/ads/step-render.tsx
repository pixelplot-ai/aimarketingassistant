"use client"

import { useEffect, useRef, useState } from "react"
import {
  CheckCircle2Icon,
  ClapperboardIcon,
  DownloadIcon,
  FilmIcon,
  Loader2Icon,
  Music2Icon,
} from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  AD_END_CARD_DURATION_SEC,
  AD_LOGO_POSITIONS,
  AD_SOUNDTRACK_VOLUME_PERCENT,
  type AdLogoPosition,
} from "@/lib/ads/constants"
import type { AdSettings, BrandBrief } from "@/lib/ads/schemas"
import type {
  AdRenderJobWithUrl,
  AdSceneRow,
  AdShotWithUrls,
} from "@/lib/ads/types"
import { cn } from "@/lib/utils"

interface StepRenderProps {
  title: string
  brandBrief: BrandBrief
  settings: AdSettings
  scenes: Array<AdSceneRow & { shots: AdShotWithUrls[] }>
  finalVideoUrl: string | null
  latestRenderJob: AdRenderJobWithUrl | null
  rendering: boolean
  musicBedStyle: string
  soundtrackUrl: string | null
  soundtrackStatus: "pending" | "generating" | "ready" | "failed"
  soundtrackError: string | null
  soundtrackPrompt: string | null
  soundtrackDurationSec: number | null
  soundtrackStartSec: number
  soundtrackVolume: number
  generatingSoundtrack: boolean
  onSaveOverlaySettings: (patch: {
    settings: Partial<AdSettings>
    soundtrackDurationSec: number
    soundtrackStartSec: number
    soundtrackVolume: number
  }) => Promise<void>
  onStartRender: (mix: {
    durationSec: number
    startSec: number
    volume: number
  }) => Promise<void>
  onGenerateSoundtrack: (input: {
    musicBedStyle: string
    durationSec: number
    startSec: number
    volume: number
  }) => Promise<void>
}

export function StepRender({
  title,
  brandBrief,
  settings: initialSettings,
  scenes,
  finalVideoUrl,
  latestRenderJob,
  rendering,
  musicBedStyle,
  soundtrackUrl,
  soundtrackStatus,
  soundtrackError,
  soundtrackPrompt,
  soundtrackDurationSec,
  soundtrackStartSec,
  soundtrackVolume,
  generatingSoundtrack,
  onSaveOverlaySettings,
  onStartRender,
  onGenerateSoundtrack,
}: StepRenderProps) {
  const [musicDraft, setMusicDraft] = useState<string | null>(null)
  const musicBrief = musicDraft ?? musicBedStyle
  const [logoPosition, setLogoPosition] = useState<AdLogoPosition>(
    initialSettings.logoPosition,
  )
  const [enableSubtitles, setEnableSubtitles] = useState(
    initialSettings.enableSubtitles,
  )
  const [enableEndCard, setEnableEndCard] = useState(
    initialSettings.enableEndCard,
  )
  const [offerText, setOfferText] = useState(initialSettings.offerText)
  const [ctaText, setCtaText] = useState(initialSettings.ctaText)

  const allShots = scenes.flatMap((s) => s.shots)
  const hasBrandingScene = scenes.some((s) => s.role === "branding")
  const allClipsReady =
    allShots.length > 0 &&
    allShots.every((s) => s.video_status === "succeeded" && Boolean(s.video_path))
  const totalShotsSec = allShots.reduce((sum, s) => sum + s.duration_sec, 0)
  const finalSec =
    totalShotsSec +
    (enableEndCard && !hasBrandingScene ? AD_END_CARD_DURATION_SEC : 0)
  const [playDuration, setPlayDuration] = useState(
    soundtrackDurationSec && soundtrackDurationSec > 0
      ? soundtrackDurationSec
      : finalSec,
  )
  const [playFrom, setPlayFrom] = useState(soundtrackStartSec)
  const [playVolume, setPlayVolume] = useState(
    soundtrackVolume ?? AD_SOUNDTRACK_VOLUME_PERCENT,
  )
  const soundtrackRef = useRef<HTMLAudioElement>(null)

  const isJobRunning =
    rendering ||
    latestRenderJob?.status === "queued" ||
    latestRenderJob?.status === "processing"

  const videoUrl = latestRenderJob?.output_url || finalVideoUrl
  const soundtrackReady = soundtrackStatus === "ready" && Boolean(soundtrackUrl)

  useEffect(() => {
    const audio = soundtrackRef.current
    if (!audio) return
    const next = Math.min(1, Math.max(0, playVolume / 100))
    if (Math.abs(audio.volume - next) > 0.01) audio.volume = next
  }, [playVolume, soundtrackUrl])
  const soundtrackStale =
    soundtrackReady &&
    Boolean(soundtrackPrompt) &&
    musicBrief.trim() !== soundtrackPrompt?.trim()

  async function handleRenderClick() {
    await onSaveOverlaySettings({
      settings: {
        logoPosition,
        enableSubtitles,
        enableEndCard,
        offerText,
        ctaText,
      },
      soundtrackDurationSec: playDuration,
      soundtrackStartSec: playFrom,
      soundtrackVolume: playVolume,
    })
    await onStartRender({
      durationSec: playDuration,
      startSec: playFrom,
      volume: playVolume,
    })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Compact Export Settings */}
      <section className="flex flex-col gap-3.5 rounded-xl bg-card p-4 shadow-2xs ring-1 ring-border/60 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight">
            Final Assembly
          </h2>
          <span className="rounded-md bg-secondary/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {initialSettings.aspectRatio === "9:16"
              ? "1080×1920"
              : "1920×1080"}{" "}
            · {finalSec}s
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <Label className="text-[11px] text-muted-foreground">
            Logo Overlay
          </Label>
          <div className="flex gap-1 rounded-lg bg-secondary/70 p-0.5">
            {AD_LOGO_POSITIONS.map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => setLogoPosition(pos as AdLogoPosition)}
                className={cn(
                  "flex-1 rounded-md px-2 py-1 text-[11px] font-medium capitalize transition-colors",
                  logoPosition === pos
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {pos === "none" ? "Off" : pos.replace("-", " ")}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label className="text-[11px] text-muted-foreground">
              End-Card Offer
            </Label>
            <Input
              className="h-8 text-xs"
              value={offerText}
              placeholder={brandBrief.priceText || "Optional"}
              onChange={(e) => setOfferText(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[11px] text-muted-foreground">
              End-Card CTA
            </Label>
            <Input
              className="h-8 text-xs"
              value={ctaText}
              placeholder="Comandă acum"
              onChange={(e) => setCtaText(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            role="switch"
            aria-checked={enableSubtitles}
            onClick={() => setEnableSubtitles((v) => !v)}
            className="flex items-center justify-between rounded-lg bg-muted/45 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/75"
          >
            <span className="font-medium">Auto-Subtitles</span>
            <span
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                enableSubtitles ? "bg-primary" : "bg-border",
              )}
            >
              <span
                className={cn(
                  "inline-block size-3.5 rounded-full bg-card shadow-xs transition-transform",
                  enableSubtitles ? "translate-x-4.5" : "translate-x-1",
                )}
              />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={enableEndCard}
            onClick={() => setEnableEndCard((v) => !v)}
            className="flex items-center justify-between rounded-lg bg-muted/45 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/75"
          >
            <span className="font-medium">
              Brand End-Card ({AD_END_CARD_DURATION_SEC}s)
            </span>
            <span
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                enableEndCard ? "bg-primary" : "bg-border",
              )}
            >
              <span
                className={cn(
                  "inline-block size-3.5 rounded-full bg-card shadow-xs transition-transform",
                  enableEndCard ? "translate-x-4.5" : "translate-x-1",
                )}
              />
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-border/60 pt-3">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[11px] text-muted-foreground">
              Soundtrack
            </Label>
            <span className="text-[10px] text-muted-foreground">
              One bed under the whole ad
            </span>
          </div>
          <Textarea
            rows={4}
            className="min-h-0 resize-none text-xs leading-relaxed"
            value={musicBrief}
            placeholder="Instrumental brief in English: instruments, tempo, how the energy moves."
            onChange={(e) => setMusicDraft(e.target.value)}
          />
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[11px] text-muted-foreground">
                Starts at (sec)
              </Label>
              <Input
                className="h-8 text-xs"
                type="number"
                min={0}
                max={600}
                step={0.5}
                value={playFrom}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  if (Number.isFinite(next)) {
                    setPlayFrom(Math.min(600, Math.max(0, next)))
                  }
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[11px] text-muted-foreground">
                Duration (sec)
              </Label>
              <Input
                className="h-8 text-xs"
                type="number"
                min={1}
                max={180}
                step={0.5}
                value={playDuration}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  if (Number.isFinite(next)) {
                    setPlayDuration(Math.min(180, Math.max(1, next)))
                  }
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[11px] text-muted-foreground">
                Volume {Math.round(playVolume)}
              </Label>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label="Soundtrack volume"
                className="h-8 w-full accent-primary"
                value={Math.round(playVolume)}
                onChange={(e) => setPlayVolume(Number(e.target.value))}
              />
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            The file stays whole. Render seeks to this second, plays for this
            duration, and mixes at this volume (0–100). Voice stays clearer
            around 30. A requested length over 30s can still come back longer
            from Lyria.
          </p>
          {soundtrackReady && soundtrackUrl ? (
            <audio
              ref={soundtrackRef}
              key={soundtrackUrl}
              src={soundtrackUrl}
              controls
              preload="metadata"
              className="h-8 w-full"
              onVolumeChange={() => {
                const audio = soundtrackRef.current
                if (!audio) return
                const next = Math.round(audio.volume * 100)
                setPlayVolume((current) => (current === next ? current : next))
              }}
              onPlay={() => {
                const audio = soundtrackRef.current
                if (!audio) return
                audio.volume = Math.min(1, Math.max(0, playVolume / 100))
                const end = playFrom + playDuration
                if (audio.currentTime < playFrom || audio.currentTime >= end) {
                  audio.currentTime = playFrom
                }
              }}
              onTimeUpdate={() => {
                const audio = soundtrackRef.current
                if (!audio) return
                if (audio.currentTime >= playFrom + playDuration) {
                  audio.pause()
                }
              }}
            />
          ) : null}
          {soundtrackStale ? (
            <p className="text-[11px] text-amber-700">
              The brief changed. Regenerate the MP3 before the next render.
            </p>
          ) : null}
          {soundtrackError && soundtrackStatus === "failed" ? (
            <p className="text-[11px] text-destructive">{soundtrackError}</p>
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="flex-1"
              disabled={generatingSoundtrack || allShots.length === 0}
              onClick={() => {
                void onGenerateSoundtrack({
                  musicBedStyle: musicBrief,
                  durationSec: playDuration,
                  startSec: playFrom,
                  volume: playVolume,
                })
                  .then(() => setMusicDraft(null))
                  .catch(() => {
                    // The parent already surfaced the error.
                  })
              }}
            >
              {generatingSoundtrack ? (
                <>
                  <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                  Writing music...
                </>
              ) : (
                <>
                  <Music2Icon className="mr-1.5 size-3.5" />
                  {soundtrackReady ? "Regenerate MP3" : "Generate MP3"}
                </>
              )}
            </Button>
            {soundtrackReady && soundtrackUrl ? (
              <a
                href={soundtrackUrl}
                download={`${title.replace(/[^a-zA-Z0-9-_]+/g, "-").toLowerCase() || "ad"}-soundtrack.mp3`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ size: "sm", variant: "secondary" })}
              >
                <DownloadIcon className="size-3.5" />
              </a>
            ) : null}
          </div>
        </div>

        {!allClipsReady ? (
          <Alert>
            <AlertDescription className="text-xs">
              Finish generating all clips in Video step before rendering.
            </AlertDescription>
          </Alert>
        ) : null}

        {latestRenderJob?.error ? (
          <Alert variant="destructive">
            <AlertDescription className="text-xs">
              {latestRenderJob.error}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="mt-auto pt-2">
          <Button
            type="button"
            className="w-full"
            size="sm"
            disabled={!allClipsReady || isJobRunning}
            onClick={() => void handleRenderClick()}
          >
            {isJobRunning ? (
              <>
                <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                Rendering MP4...
              </>
            ) : (
              <>
                <ClapperboardIcon className="mr-1.5 size-3.5" />
                {videoUrl ? "Re-render Final Ad" : "Render Final Ad"}
              </>
            )}
          </Button>
        </div>
      </section>

      {/* Right: Cinema Screening Stage */}
      <section className="flex flex-col gap-3 rounded-xl bg-card p-4 shadow-2xs ring-1 ring-border/60 lg:col-span-7">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {videoUrl ? (
              <CheckCircle2Icon className="size-4 text-emerald-600" />
            ) : (
              <FilmIcon className="size-4 text-muted-foreground" />
            )}
            <h3 className="text-sm font-semibold tracking-tight">
              {videoUrl ? "Final Ad Ready" : "Preview Stage"}
            </h3>
          </div>
          {videoUrl ? (
            <a
              href={videoUrl}
              download={`${title.replace(/[^a-zA-Z0-9-_]+/g, "-").toLowerCase() || "ad"}.mp4`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ size: "sm" })}
            >
              <DownloadIcon className="mr-1.5 size-3.5" />
              Download MP4
            </a>
          ) : null}
        </div>

        <div className="flex min-h-80 flex-1 items-center justify-center overflow-hidden rounded-lg bg-[var(--studio-stage)] p-3">
          {videoUrl ? (
            <video
              key={videoUrl}
              src={videoUrl}
              controls
              playsInline
              className={cn(
                "rounded-md",
                initialSettings.aspectRatio === "9:16"
                  ? "aspect-[9/16] max-h-[30rem]"
                  : "aspect-video w-full max-w-2xl",
              )}
            />
          ) : isJobRunning ? (
            <div className="flex flex-col items-center gap-2 text-xs text-white/75">
              <Loader2Icon className="size-6 animate-spin" />
              <span>Assembling {allShots.length} clips into Full HD MP4...</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-center text-xs text-white/55">
              <FilmIcon className="size-7 text-white/35" />
              <p>
                {allShots.length} clips ({totalShotsSec}s) ready to assemble
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
