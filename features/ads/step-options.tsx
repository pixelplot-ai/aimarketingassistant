"use client"

import { useEffect, useState } from "react"
import { Loader2Icon, SparklesIcon, StarIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  AD_ASPECT_RATIOS,
  AD_CREATIVE_APPROACH_META,
  AD_CREATIVE_APPROACHES,
  AD_CREATIVE_STYLE_META,
  AD_CREATIVE_STYLES,
  AD_LANGUAGES,
  AD_LOGO_POSITIONS,
  AD_MAX_DURATION_SEC,
  AD_MIN_DURATION_SEC,
  AD_RESOLUTIONS,
  approachesForStyle,
  stylesForApproach,
  suggestCreativePair,
  type AdAspectRatio,
  type AdCreativeApproach,
  type AdCreativeStyle,
  type AdLogoPosition,
  type AdResolution,
} from "@/lib/ads/constants"
import type { AdSettings, BrandBrief } from "@/lib/ads/schemas"
import type { AdProjectDetail } from "@/lib/ads/types"
import { selectClassName } from "@/lib/organizer/tasks"
import { cn } from "@/lib/utils"

interface StepOptionsProps {
  projectId: string
  brandBrief: BrandBrief
  settings: AdSettings
  saving: boolean
  generatingConcept: boolean
  hasExistingConcept: boolean
  onSaveSettings: (settings: AdSettings) => Promise<void>
  onGenerateConcept: (settings: AdSettings) => Promise<void>
  onRecommended: (detail: AdProjectDetail) => void
}

export function StepOptions({
  projectId,
  brandBrief,
  settings: initialSettings,
  saving,
  generatingConcept,
  hasExistingConcept,
  onSaveSettings,
  onGenerateConcept,
  onRecommended,
}: StepOptionsProps) {
  const seeded = initialSettings.recommendation ?? suggestCreativePair(brandBrief)
  const [settings, setSettings] = useState<AdSettings>({
    ...initialSettings,
    creativeStyle: initialSettings.recommendation
      ? initialSettings.creativeStyle
      : seeded.creativeStyle,
    creativeApproach: initialSettings.recommendation
      ? initialSettings.creativeApproach
      : seeded.creativeApproach,
    recommendation: seeded,
  })
  const recommendation = settings.recommendation

  useEffect(() => {
    if (initialSettings.recommendation) return
    const controller = new AbortController()
    let active = true
    async function loadRecommendation() {
      try {
        const res = await fetch(`/api/ads/projects/${projectId}/recommend`, {
          method: "POST",
          signal: controller.signal,
        })
        const data = (await res.json()) as AdProjectDetail & { error?: string }
        if (!res.ok) throw new Error(data.error || "Recommendation failed")
        if (!active) return
        const next = data.project.settings
        setSettings(next)
        onRecommended(data)
      } catch (err) {
        if (controller.signal.aborted || !active) return
        console.error(err)
      }
    }
    void loadRecommendation()
    return () => {
      active = false
      controller.abort()
    }
  }, [initialSettings.recommendation, onRecommended, projectId])

  function selectStyle(style: AdCreativeStyle) {
    setSettings((current) => {
      const allowed = approachesForStyle(style)
      const recommendedApproach = current.recommendation?.creativeApproach
      const nextApproach = allowed.includes(current.creativeApproach)
        ? current.creativeApproach
        : recommendedApproach && allowed.includes(recommendedApproach)
          ? recommendedApproach
          : allowed[0]
      return {
        ...current,
        creativeStyle: style,
        creativeApproach: nextApproach,
      }
    })
  }

  function selectApproach(approach: AdCreativeApproach) {
    setSettings((current) => {
      const allowed = stylesForApproach(approach)
      const recommendedStyle = current.recommendation?.creativeStyle
      const nextStyle = allowed.includes(current.creativeStyle)
        ? current.creativeStyle
        : recommendedStyle && allowed.includes(recommendedStyle)
          ? recommendedStyle
          : allowed[0]
      return {
        ...current,
        creativeApproach: approach,
        creativeStyle: nextStyle,
      }
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Slim format toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-card px-4 py-2.5 shadow-2xs ring-1 ring-border/60">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            Format
          </span>
          <div className="flex rounded-lg bg-secondary/80 p-0.5 text-xs">
            {AD_ASPECT_RATIOS.map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() =>
                  setSettings((p) => ({
                    ...p,
                    aspectRatio: ratio as AdAspectRatio,
                  }))
                }
                className={cn(
                  "rounded-md px-2.5 py-0.5 font-medium transition-colors",
                  settings.aspectRatio === ratio
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {ratio === "9:16" ? "9:16 Vertical" : "16:9 Wide"}
              </button>
            ))}
          </div>
        </div>

        <div className="h-4 w-px bg-border/70" />

        <div className="flex items-center gap-2">
          <Label
            htmlFor="opt-duration"
            className="text-[11px] text-muted-foreground"
          >
            Target
          </Label>
          <div className="flex items-center gap-1">
            <Input
              id="opt-duration"
              type="number"
              className="h-7 w-14 text-center text-xs"
              min={AD_MIN_DURATION_SEC}
              max={AD_MAX_DURATION_SEC}
              value={settings.targetDurationSec}
              onChange={(e) => {
                const val = Number(e.target.value)
                if (Number.isFinite(val)) {
                  setSettings((p) => ({
                    ...p,
                    targetDurationSec: Math.min(
                      AD_MAX_DURATION_SEC,
                      Math.max(AD_MIN_DURATION_SEC, Math.round(val)),
                    ),
                  }))
                }
              }}
            />
            <span className="text-xs text-muted-foreground">sec</span>
          </div>
        </div>

        <div className="h-4 w-px bg-border/70" />

        <div className="flex items-center gap-2">
          <Label
            htmlFor="opt-language"
            className="text-[11px] text-muted-foreground"
          >
            Language
          </Label>
          <select
            id="opt-language"
            className={`${selectClassName} h-7 w-32 text-xs`}
            value={settings.language}
            onChange={(e) =>
              setSettings((p) => ({ ...p, language: e.target.value }))
            }
          >
            {AD_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <div className="h-4 w-px bg-border/70" />

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            Quality
          </span>
          <div className="flex rounded-lg bg-secondary/80 p-0.5 text-xs">
            {AD_RESOLUTIONS.map((res) => (
              <button
                key={res}
                type="button"
                onClick={() =>
                  setSettings((p) => ({
                    ...p,
                    resolution: res as AdResolution,
                  }))
                }
                className={cn(
                  "rounded-md px-2 py-0.5 font-medium transition-colors",
                  settings.resolution === res
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {res}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 2-column split */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Creative Direction & Approach */}
        <section className="flex flex-col gap-4 rounded-xl bg-card p-4 shadow-2xs ring-1 ring-border/60 lg:col-span-7">
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold tracking-tight">
                Creative Direction
              </h2>
              {recommendation?.reason ? (
                <span className="truncate text-[11px] text-muted-foreground">
                  {recommendation.reason}
                </span>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {AD_CREATIVE_STYLES.map((style, idx) => {
                const meta = AD_CREATIVE_STYLE_META[style]
                const active = settings.creativeStyle === style
                const recommended = recommendation?.creativeStyle === style
                const isLastOdd =
                  AD_CREATIVE_STYLES.length % 2 === 1 &&
                  idx === AD_CREATIVE_STYLES.length - 1
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => selectStyle(style)}
                    className={cn(
                      "flex flex-col items-start rounded-lg px-3 py-2.5 text-left transition-all",
                      isLastOdd && "sm:col-span-2",
                      active
                        ? "bg-accent/70 ring-1.5 ring-primary"
                        : "bg-muted/45 hover:bg-muted/80",
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold">{meta.label}</span>
                      {recommended ? <RecommendedTag /> : null}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                      {meta.description}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border/60 pt-3.5">
            <h2 className="text-sm font-semibold tracking-tight">
              Story Approach
            </h2>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {AD_CREATIVE_APPROACHES.map((approach) => {
                const meta = AD_CREATIVE_APPROACH_META[approach]
                const active = settings.creativeApproach === approach
                const recommended =
                  recommendation?.creativeApproach === approach
                const fits = meta.styles.includes(settings.creativeStyle)
                return (
                  <button
                    key={approach}
                    type="button"
                    onClick={() => selectApproach(approach)}
                    className={cn(
                      "flex flex-col items-start rounded-lg px-2.5 py-2 text-left transition-all",
                      active
                        ? "bg-accent/70 ring-1.5 ring-primary"
                        : fits
                          ? "bg-muted/45 hover:bg-muted/80"
                          : "bg-muted/25 opacity-65 hover:opacity-100",
                    )}
                  >
                    <span className="flex w-full flex-wrap items-center justify-between gap-1">
                      <span className="text-xs font-semibold">{meta.label}</span>
                      {recommended ? <RecommendedTag /> : null}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                      {meta.description}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* Right: Messaging, Toggles & Notes */}
        <section className="flex flex-col gap-3.5 rounded-xl bg-card p-4 shadow-2xs ring-1 ring-border/60 lg:col-span-5">
          <h2 className="text-sm font-semibold tracking-tight">
            Messaging &amp; Production
          </h2>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="opt-offer"
                className="text-[11px] text-muted-foreground"
              >
                Offer / Promo (optional)
              </Label>
              <Input
                id="opt-offer"
                className="h-8 text-xs"
                placeholder="-20% la prima comandă"
                value={settings.offerText}
                onChange={(e) =>
                  setSettings((p) => ({ ...p, offerText: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="opt-cta"
                className="text-[11px] text-muted-foreground"
              >
                Call to Action
              </Label>
              <Input
                id="opt-cta"
                className="h-8 text-xs"
                placeholder="Comandă acum"
                value={settings.ctaText}
                onChange={(e) =>
                  setSettings((p) => ({ ...p, ctaText: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <StudioToggleRow
              label="Include Presenter"
              hint="Generate a consistent character across scenes"
              checked={settings.hasPresenter}
              onChange={(checked) =>
                setSettings((p) => ({ ...p, hasPresenter: checked }))
              }
            />
            {settings.hasPresenter ? (
              <Input
                id="opt-presenter"
                className="h-8 text-xs"
                placeholder="Presenter appearance (optional, e.g. woman late 20s, warm smile)"
                value={settings.presenterDescription}
                onChange={(e) =>
                  setSettings((p) => ({
                    ...p,
                    presenterDescription: e.target.value,
                  }))
                }
              />
            ) : null}
            <StudioToggleRow
              label="Auto-Subtitles"
              hint="Transcribed from native Omni audio"
              checked={settings.enableSubtitles}
              onChange={(checked) =>
                setSettings((p) => ({ ...p, enableSubtitles: checked }))
              }
            />
            <StudioToggleRow
              label="Brand End-Card (3–4s)"
              hint="Final branding scene with centered logo & short slogan"
              checked={settings.enableEndCard}
              onChange={(checked) =>
                setSettings((p) => ({ ...p, enableEndCard: checked }))
              }
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label className="text-[11px] text-muted-foreground">
              Logo Overlay
            </Label>
            <div className="flex flex-wrap gap-1 rounded-lg bg-secondary/70 p-0.5">
              {AD_LOGO_POSITIONS.map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() =>
                    setSettings((p) => ({
                      ...p,
                      logoPosition: pos as AdLogoPosition,
                    }))
                  }
                  className={cn(
                    "flex-1 rounded-md px-2 py-1 text-[11px] font-medium capitalize transition-colors",
                    settings.logoPosition === pos
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {pos === "none" ? "Off" : pos.replace("-", " ")}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <Label
              htmlFor="opt-notes"
              className="text-[11px] text-muted-foreground"
            >
              Creative Notes (optional)
            </Label>
            <Textarea
              id="opt-notes"
              rows={2}
              className="min-h-0 resize-none text-xs"
              placeholder="Specific hook idea or constraint..."
              value={settings.creativeNotes}
              onChange={(e) =>
                setSettings((p) => ({ ...p, creativeNotes: e.target.value }))
              }
            />
          </div>
        </section>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={saving || generatingConcept}
          onClick={() => void onSaveSettings(settings)}
        >
          Save
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={saving || generatingConcept}
          onClick={() => void onGenerateConcept(settings)}
        >
          {generatingConcept ? (
            <>
              <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
              Drafting concept...
            </>
          ) : (
            <>
              <SparklesIcon className="mr-1.5 size-3.5" />
              {hasExistingConcept ? "Regenerate Concept" : "Generate Concept"}
            </>
          )}
        </Button>
      </div>
    </div>
  )
}

function StudioToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-3 rounded-lg bg-muted/45 px-3 py-2 text-left transition-colors hover:bg-muted/75"
    >
      <div className="min-w-0">
        <p className="text-xs font-medium">{label}</p>
        <p className="truncate text-[11px] text-muted-foreground">{hint}</p>
      </div>
      <span
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
          checked ? "bg-primary" : "bg-border",
        )}
      >
        <span
          className={cn(
            "inline-block size-3.5 rounded-full bg-card shadow-xs transition-transform",
            checked ? "translate-x-4.5" : "translate-x-1",
          )}
        />
      </span>
    </button>
  )
}

function RecommendedTag() {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
      <StarIcon className="size-2.5 fill-amber-500 text-amber-500" />
      Recommended
    </span>
  )
}
