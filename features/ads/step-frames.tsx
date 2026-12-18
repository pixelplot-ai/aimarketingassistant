"use client"

import { useRef, useState } from "react"
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronUpIcon,
  FilmIcon,
  ImagePlusIcon,
  Loader2Icon,
  MapPinIcon,
  MicIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  UserIcon,
  XIcon,
} from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ExactLogoOverlay } from "@/features/ads/exact-logo-overlay"
import {
  AD_OMNI_MODE_LABELS,
  type AdAspectRatio,
  type AdLogoPosition,
} from "@/lib/ads/constants"
import type {
  AdAssetWithUrl,
  AdCharacterPlateWithUrl,
  AdDecorPlateWithUrl,
  AdSceneRow,
  AdShotWithUrls,
} from "@/lib/ads/types"
import { cn } from "@/lib/utils"

interface StepFramesProps {
  scenes: Array<AdSceneRow & { shots: AdShotWithUrls[] }>
  decors: AdDecorPlateWithUrl[]
  characters: AdCharacterPlateWithUrl[]
  assets: AdAssetWithUrl[]
  aspectRatio: AdAspectRatio
  logoUrl: string | null
  logoPosition: AdLogoPosition
  hasPresenter: boolean
  selectedVoiceName?: string
  hasSelectedVoice: boolean
  generatingFrames: boolean
  regeneratingShotId: string | null
  regeneratingVoiceShotId: string | null
  regeneratingDecorId: string | null
  regeneratingCharacterId: string | null
  startingVideos: boolean
  onGenerateAllFrames: (options?: {
    regenerateDecors?: boolean
    regenerateCharacters?: boolean
    regenerateCharacterSheet?: boolean
  }) => Promise<void>
  onRegenerateDecor: (decorId: string, imagePrompt: string) => Promise<void>
  onRegenerateCharacter: (
    characterId: string,
    imagePrompt: string,
  ) => Promise<void>
  onUploadCharacterAvatar: (characterId: string, file: File) => Promise<void>
  uploadingCharacterId: string | null
  onRegenerateShotFrame: (
    shotId: string,
    imagePrompts: string[],
  ) => Promise<void>
  onRegenerateShotVoiceover: (
    shotId: string,
    voiceoverText?: string,
  ) => Promise<void>
  onAnimateAllVideos: () => Promise<void>
}

type ActivePlateDrawer =
  | { kind: "decor"; id: string }
  | { kind: "character"; id: string }
  | null

export function StepFrames({
  scenes,
  decors,
  characters,
  assets,
  aspectRatio,
  logoUrl,
  logoPosition,
  hasPresenter,
  selectedVoiceName,
  hasSelectedVoice,
  generatingFrames,
  regeneratingShotId,
  regeneratingVoiceShotId,
  regeneratingDecorId,
  regeneratingCharacterId,
  startingVideos,
  onGenerateAllFrames,
  onRegenerateDecor,
  onRegenerateCharacter,
  onUploadCharacterAvatar,
  uploadingCharacterId,
  onRegenerateShotFrame,
  onRegenerateShotVoiceover,
  onAnimateAllVideos,
}: StepFramesProps) {
  const [promptEdits, setPromptEdits] = useState<Record<string, string[]>>({})
  const [voEdits, setVoEdits] = useState<Record<string, string>>({})
  const [decorPromptEdits, setDecorPromptEdits] = useState<
    Record<string, string>
  >({})
  const [charPromptEdits, setCharPromptEdits] = useState<
    Record<string, string>
  >({})
  const [openShotId, setOpenShotId] = useState<string | null>(null)
  const [activePlate, setActivePlate] = useState<ActivePlateDrawer>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const decorById = new Map(decors.map((d) => [d.id, d]))
  const characterById = new Map(characters.map((c) => [c.id, c]))

  const shotsWithScene = scenes.flatMap((scene, sceneIdx) =>
    scene.shots.map((shot) => ({ scene, sceneIdx, shot })),
  )
  const allShots = shotsWithScene.map((item) => item.shot)

  const legacyCharacterSheet = assets.find((a) => a.kind === "character_sheet")
  const referenceAssets = assets.filter(
    (asset) =>
      asset.is_selected &&
      asset.kind !== "character_sheet" &&
      Boolean(asset.signed_url),
  )

  const readyShotsCount = allShots.filter(
    (s) => s.image_status === "ready" || Boolean(s.start_frame_url),
  ).length

  const hasBrandingScene = scenes.some((s) => s.role === "branding")
  const hasSelectedBrandLogo = Boolean(logoUrl)

  const allFramesReady =
    allShots.length > 0 &&
    allShots.every((shot) => {
      if (shot.omni_mode === "first_frame") {
        return Boolean(shot.start_frame_url)
      }
      return shot.image_status === "ready" || Boolean(shot.start_frame_url)
    })

  const frameBoxClass =
    aspectRatio === "9:16" ? "aspect-[9/16] max-h-72" : "aspect-video"

  const drawerDecor =
    activePlate?.kind === "decor"
      ? (decorById.get(activePlate.id) ?? null)
      : null
  const drawerChar =
    activePlate?.kind === "character"
      ? (characterById.get(activePlate.id) ?? null)
      : null

  return (
    <div className="flex flex-col gap-4">
      {/* Compact top bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight">Storyboard</h2>
          <span className="rounded-md bg-secondary/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {readyShotsCount}/{allShots.length} shots ready
            {decors.length > 0 ? ` · ${decors.length} decors` : ""}
            {characters.length > 0 ? ` · ${characters.length} characters` : ""}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-xs"
            disabled={generatingFrames}
            onClick={() => void onGenerateAllFrames()}
          >
            {generatingFrames ? (
              <Loader2Icon className="mr-1 size-3 animate-spin" />
            ) : (
              <RefreshCwIcon className="mr-1 size-3" />
            )}
            Regenerate Shots
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 px-2.5 text-xs"
            disabled={generatingFrames}
            onClick={() =>
              void onGenerateAllFrames({
                regenerateDecors: true,
                regenerateCharacters: true,
              })
            }
          >
            <SparklesIcon className="mr-1 size-3" />
            Regenerate All
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-7 px-3 text-xs"
            disabled={!allFramesReady || startingVideos || generatingFrames}
            onClick={() => void onAnimateAllVideos()}
          >
            {startingVideos ? (
              <>
                <Loader2Icon className="mr-1 size-3 animate-spin" />
                Starting...
              </>
            ) : (
              <>
                <FilmIcon className="mr-1 size-3" />
                Animate Videos
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Warning if branding scene exists without an uploaded/selected Brand Logo */}
      {hasBrandingScene && !hasSelectedBrandLogo ? (
        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900">
          <AlertDescription className="text-xs">
            Scena finală <strong>Brand End-Card</strong> nu are un fișier{" "}
            <strong>Brand Logo</strong> selectat. Încarcă sau marchează logo-ul
            oficial ca <em>Brand Logo</em> în pasul <strong>1. Brand</strong>{" "}
            înainte de generare, ca Nano Banana 3 să copieze exact logo-ul tău.
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Compact Horizontal Master Plates + Product Strip */}
      {(decors.length > 0 ||
        characters.length > 0 ||
        referenceAssets.length > 0 ||
        (hasPresenter && legacyCharacterSheet?.signed_url)) && (
        <div className="flex flex-col gap-2.5 rounded-xl bg-card p-3 shadow-2xs ring-1 ring-border/60">
          <div className="flex flex-wrap items-center gap-3 overflow-x-auto pb-0.5">
            {decors.map((decor) => {
              const usedIn = scenes
                .map((s, idx) => (s.decor_id === decor.id ? idx + 1 : null))
                .filter((n): n is number => n !== null)
              const busy =
                generatingFrames ||
                regeneratingDecorId === decor.id ||
                decor.imageStatus === "generating"
              const selected =
                activePlate?.kind === "decor" && activePlate.id === decor.id
              return (
                <button
                  key={decor.id}
                  type="button"
                  onClick={() =>
                    setActivePlate(
                      selected ? null : { kind: "decor", id: decor.id },
                    )
                  }
                  className={cn(
                    "group flex shrink-0 items-center gap-2 rounded-lg p-1.5 pr-2.5 text-left transition-all",
                    selected
                      ? "bg-accent/75 ring-1 ring-primary/50"
                      : "bg-muted/45 hover:bg-muted/80",
                  )}
                >
                  <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[var(--studio-stage)]">
                    {decor.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={decor.imageUrl}
                        alt={decor.name}
                        className="h-full w-full object-cover"
                      />
                    ) : busy ? (
                      <Loader2Icon className="size-4 animate-spin text-white/70" />
                    ) : (
                      <MapPinIcon className="size-4 text-white/40" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-xs font-semibold">
                      <MapPinIcon className="size-3 text-primary" />
                      <span className="max-w-28 truncate">{decor.name}</span>
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {usedIn.length > 0 ? `S${usedIn.join(",")} · ` : ""}
                      {decor.imageStatus === "ready" ? "Edit" : decor.imageStatus}
                    </p>
                  </div>
                </button>
              )
            })}

            {characters.map((ch) => {
              const usedIn = scenes
                .map((s, idx) =>
                  s.character_ids.includes(ch.id) ? idx + 1 : null,
                )
                .filter((n): n is number => n !== null)
              const busy =
                generatingFrames ||
                regeneratingCharacterId === ch.id ||
                ch.imageStatus === "generating"
              const selected =
                activePlate?.kind === "character" && activePlate.id === ch.id
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    setActivePlate(
                      selected ? null : { kind: "character", id: ch.id },
                    )
                  }
                  className={cn(
                    "group flex shrink-0 items-center gap-2 rounded-lg p-1.5 pr-2.5 text-left transition-all",
                    selected
                      ? "bg-accent/75 ring-1 ring-primary/50"
                      : "bg-muted/45 hover:bg-muted/80",
                  )}
                >
                  <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[var(--studio-stage)]">
                    {ch.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={ch.imageUrl}
                        alt={ch.name}
                        className="h-full w-full object-cover"
                      />
                    ) : busy ? (
                      <Loader2Icon className="size-4 animate-spin text-white/70" />
                    ) : (
                      <UserIcon className="size-4 text-white/40" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-xs font-semibold">
                      <UserIcon className="size-3 text-primary" />
                      <span className="max-w-28 truncate">{ch.name}</span>
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {usedIn.length > 0 ? `S${usedIn.join(",")} · ` : ""}
                      {ch.imageSource === "upload"
                        ? "Your avatar"
                        : ch.imageStatus === "ready"
                          ? "Edit"
                          : ch.imageStatus}
                    </p>
                  </div>
                </button>
              )
            })}

            {characters.length === 0 &&
            hasPresenter &&
            legacyCharacterSheet?.signed_url ? (
              <div className="flex shrink-0 items-center gap-2 rounded-lg bg-muted/45 p-1.5 pr-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={legacyCharacterSheet.signed_url}
                  alt="Presenter"
                  className="size-11 rounded-md bg-[var(--studio-stage)] object-cover"
                />
                <div className="text-xs">
                  <p className="font-semibold">Presenter</p>
                  <button
                    type="button"
                    className="text-[10px] text-primary hover:underline"
                    disabled={generatingFrames}
                    onClick={() =>
                      void onGenerateAllFrames({
                        regenerateCharacterSheet: true,
                      })
                    }
                  >
                    Regenerate
                  </button>
                </div>
              </div>
            ) : null}

            {referenceAssets.length > 0 ? (
              <div className="ml-auto flex shrink-0 items-center gap-1.5 border-l border-border/60 pl-3">
                <span className="text-[10px] font-medium text-muted-foreground">
                  Brand/Product
                </span>
                {referenceAssets.slice(0, 5).map((asset) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={asset.id}
                    src={asset.signed_url ?? ""}
                    alt={asset.label || asset.kind}
                    title={asset.label || asset.kind}
                    className="size-8 rounded-md bg-[var(--studio-stage)] object-contain p-0.5"
                  />
                ))}
              </div>
            ) : null}
          </div>

          {/* Expandable Inline Editor Drawer ONLY when a Decor or Character plate is clicked */}
          {drawerDecor ? (
            <div className="grid gap-3 border-t border-border/60 pt-3 md:grid-cols-12">
              <div className="flex items-center justify-center overflow-hidden rounded-lg bg-[var(--studio-stage)] md:col-span-4">
                {drawerDecor.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={drawerDecor.imageUrl}
                    alt={drawerDecor.name}
                    className="max-h-48 w-full object-contain"
                  />
                ) : (
                  <span className="py-10 text-xs text-white/60">
                    Not generated
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 md:col-span-8">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    Decor: {drawerDecor.name}
                  </span>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => setActivePlate(null)}
                    className="rounded p-1 text-muted-foreground hover:bg-secondary"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </div>
                {drawerDecor.imageError ? (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">
                      {drawerDecor.imageError}
                    </AlertDescription>
                  </Alert>
                ) : null}
                <Textarea
                  rows={4}
                  className="text-xs"
                  value={
                    decorPromptEdits[drawerDecor.id] ?? drawerDecor.imagePrompt
                  }
                  onChange={(e) =>
                    setDecorPromptEdits((prev) => ({
                      ...prev,
                      [drawerDecor.id]: e.target.value,
                    }))
                  }
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-3 text-xs"
                    disabled={
                      generatingFrames || regeneratingDecorId === drawerDecor.id
                    }
                    onClick={() =>
                      void onRegenerateDecor(
                        drawerDecor.id,
                        decorPromptEdits[drawerDecor.id] ??
                          drawerDecor.imagePrompt,
                      )
                    }
                  >
                    {regeneratingDecorId === drawerDecor.id ? (
                      <Loader2Icon className="mr-1 size-3 animate-spin" />
                    ) : (
                      <RefreshCwIcon className="mr-1 size-3" />
                    )}
                    Regenerate Decor
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {drawerChar ? (
            <div className="grid gap-3 border-t border-border/60 pt-3 md:grid-cols-12">
              <div className="flex items-center justify-center overflow-hidden rounded-lg bg-[var(--studio-stage)] md:col-span-3">
                {drawerChar.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={drawerChar.imageUrl}
                    alt={drawerChar.name}
                    className="max-h-48 w-full object-contain"
                  />
                ) : (
                  <span className="py-10 text-xs text-white/60">
                    Not generated
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 md:col-span-9">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    Character: {drawerChar.name}
                  </span>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => setActivePlate(null)}
                    className="rounded p-1 text-muted-foreground hover:bg-secondary"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </div>
                {drawerChar.imageError ? (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">
                      {drawerChar.imageError}
                    </AlertDescription>
                  </Alert>
                ) : null}
                <Textarea
                  rows={4}
                  className="text-xs"
                  value={
                    charPromptEdits[drawerChar.id] ?? drawerChar.imagePrompt
                  }
                  onChange={(e) =>
                    setCharPromptEdits((prev) => ({
                      ...prev,
                      [drawerChar.id]: e.target.value,
                    }))
                  }
                />
                <div className="flex justify-end gap-1.5">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ""
                      if (!file) return
                      void onUploadCharacterAvatar(drawerChar.id, file)
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-3 text-xs"
                    disabled={
                      generatingFrames || uploadingCharacterId === drawerChar.id
                    }
                    onClick={() => avatarInputRef.current?.click()}
                  >
                    {uploadingCharacterId === drawerChar.id ? (
                      <Loader2Icon className="mr-1 size-3 animate-spin" />
                    ) : (
                      <ImagePlusIcon className="mr-1 size-3" />
                    )}
                    Upload avatar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-3 text-xs"
                    disabled={
                      generatingFrames ||
                      regeneratingCharacterId === drawerChar.id
                    }
                    onClick={() =>
                      void onRegenerateCharacter(
                        drawerChar.id,
                        charPromptEdits[drawerChar.id] ??
                          drawerChar.imagePrompt,
                      )
                    }
                  >
                    {regeneratingCharacterId === drawerChar.id ? (
                      <Loader2Icon className="mr-1 size-3 animate-spin" />
                    ) : (
                      <RefreshCwIcon className="mr-1 size-3" />
                    )}
                    Regenerate Character
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Visual-first Shot Contact Sheet */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {shotsWithScene.map(({ scene, sceneIdx, shot }) => {
          const sceneDecor = scene.decor_id
            ? (decorById.get(scene.decor_id) ?? null)
            : null
          const sceneChars = scene.character_ids
            .map((cid) => characterById.get(cid))
            .filter((c): c is AdCharacterPlateWithUrl => Boolean(c))

          const initialPrompts =
            Array.isArray(shot.image_prompts) && shot.image_prompts.length > 0
              ? shot.image_prompts
              : shot.image_prompt?.trim()
                ? [shot.image_prompt]
                : []
          const edits = promptEdits[shot.id] ?? initialPrompts
          const usesDirectRefs =
            shot.omni_mode === "reference" && edits.length === 0
          const frameUrls =
            Array.isArray(shot.generated_frame_urls) &&
            shot.generated_frame_urls.length > 0
              ? shot.generated_frame_urls
              : [shot.start_frame_url, shot.end_frame_url].filter(
                  (u): u is string => Boolean(u),
                )
          const busy =
            generatingFrames ||
            regeneratingShotId === shot.id ||
            shot.image_status === "generating"
          const isOpen = openShotId === shot.id

          return (
            <div
              key={shot.id}
              className="flex flex-col gap-2.5 rounded-xl bg-card p-3 shadow-2xs ring-1 ring-border/60"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="text-xs font-semibold">
                    S{sceneIdx + 1} · Shot {shot.order_index + 1}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {shot.duration_sec}s
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-secondary/80 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {AD_OMNI_MODE_LABELS[shot.omni_mode]}
                  </span>
                  {shot.image_status === "ready" ? (
                    <CheckCircle2Icon className="size-3.5 text-emerald-600" />
                  ) : null}
                </div>
              </div>

              {/* Matte Cinema Stage */}
              <div
                className={cn(
                  "grid gap-1.5",
                  edits.length >= 2 ? "grid-cols-2" : "grid-cols-1",
                )}
              >
                {usesDirectRefs ? (
                  <div
                    className={cn(
                      "relative flex items-center justify-center overflow-hidden rounded-lg bg-[var(--studio-stage)]",
                      frameBoxClass,
                    )}
                  >
                    {sceneDecor?.imageUrl ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={sceneDecor.imageUrl}
                          alt={sceneDecor.name}
                          className="h-full w-full object-contain"
                        />
                      </>
                    ) : (
                      <span className="px-3 text-center text-[11px] text-white/60">
                        Uses Scene Decor + Product / Character Refs
                      </span>
                    )}
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                      Direct Refs (Decor + Assets)
                    </span>
                  </div>
                ) : (
                  edits.map((_, idx) => {
                    const url = frameUrls[idx] ?? null
                    const label =
                      shot.omni_mode === "reference" ? "Detail Ref" : null
                    return (
                      <div
                        key={`${shot.id}-frame-${idx}`}
                        className={cn(
                          "relative flex items-center justify-center overflow-hidden rounded-lg bg-[var(--studio-stage)]",
                          frameBoxClass,
                        )}
                      >
                        {url ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={url}
                              alt={`Shot ${shot.order_index + 1}`}
                              className="h-full w-full object-contain"
                            />
                            {shot.omni_mode !== "reference" &&
                            scene.role !== "branding" ? (
                              <ExactLogoOverlay
                                src={logoUrl}
                                position={logoPosition}
                              />
                            ) : null}
                          </>
                        ) : busy ? (
                          <Loader2Icon className="size-5 animate-spin text-white/70" />
                        ) : (
                          <span className="text-[11px] text-white/45">
                            Pending
                          </span>
                        )}
                        {label ? (
                          <span className="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                            {label}
                          </span>
                        ) : null}
                      </div>
                    )
                  })
                )}
              </div>

              {/* Subtle anchor tags + collapsible prompt toggle */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  {sceneDecor ? (
                    <span className="inline-flex max-w-28 items-center gap-0.5 truncate rounded bg-muted/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      <MapPinIcon className="size-2.5 shrink-0 text-primary" />
                      <span className="truncate">{sceneDecor.name}</span>
                    </span>
                  ) : null}
                  {sceneChars.map((ch) => (
                    <span
                      key={ch.id}
                      className="inline-flex max-w-24 items-center gap-0.5 truncate rounded bg-muted/70 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                    >
                      <UserIcon className="size-2.5 shrink-0 text-primary" />
                      <span className="truncate">{ch.name}</span>
                    </span>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setOpenShotId(isOpen ? null : shot.id)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <SlidersHorizontalIcon className="size-3" />
                    Prompt
                    {isOpen ? (
                      <ChevronUpIcon className="size-3" />
                    ) : (
                      <ChevronDownIcon className="size-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Regenerate shot"
                    disabled={busy}
                    onClick={() => void onRegenerateShotFrame(shot.id, edits)}
                    className="inline-flex items-center gap-1 rounded-md bg-secondary/80 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-primary hover:text-primary-foreground disabled:opacity-45"
                  >
                    {busy ? (
                      <Loader2Icon className="size-3 animate-spin" />
                    ) : (
                      <RefreshCwIcon className="size-3" />
                    )}
                  </button>
                </div>
              </div>

              {/* Voiceover strip (ElevenLabs MP3 + auto duration sync) */}
              {shot.voiceover_text?.trim() || shot.voiceover_url ? (
                <div className="flex flex-col gap-1.5 rounded-lg bg-muted/45 p-2 ring-1 ring-border/40">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-foreground">
                      <MicIcon className="size-3 text-primary" />
                      {selectedVoiceName || "ElevenLabs VO"}
                      {shot.voiceover_duration_sec != null ? (
                        <span className="rounded bg-emerald-500/15 px-1 py-0.2 font-mono text-[10px] font-medium text-emerald-700">
                          {Number(shot.voiceover_duration_sec).toFixed(1)}s →{" "}
                          {shot.duration_sec}s
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      disabled={
                        !hasSelectedVoice ||
                        regeneratingVoiceShotId === shot.id ||
                        generatingFrames
                      }
                      onClick={() =>
                        void onRegenerateShotVoiceover(
                          shot.id,
                          voEdits[shot.id],
                        )
                      }
                      title="Generate / regenerate ElevenLabs voiceover for this shot"
                      className="inline-flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-primary hover:text-primary-foreground disabled:opacity-45"
                    >
                      {regeneratingVoiceShotId === shot.id ||
                      shot.voiceover_status === "generating" ? (
                        <Loader2Icon className="size-2.5 animate-spin" />
                      ) : (
                        <RefreshCwIcon className="size-2.5" />
                      )}
                      VO
                    </button>
                  </div>
                  {shot.voiceover_url ? (
                    <audio
                      controls
                      preload="none"
                      src={shot.voiceover_url}
                      className="h-7 w-full"
                    />
                  ) : (
                    <p className="line-clamp-2 text-[10px] text-muted-foreground">
                      {shot.voiceover_text}
                    </p>
                  )}
                  {shot.voiceover_error ? (
                    <p className="text-[10px] text-destructive">
                      {shot.voiceover_error}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {shot.image_error ? (
                <Alert variant="destructive">
                  <AlertDescription className="text-[11px]">
                    {shot.image_error}
                  </AlertDescription>
                </Alert>
              ) : null}

              {isOpen ? (
                <div className="flex flex-col gap-2 border-t border-border/60 pt-2">
                  <div className="flex flex-col gap-1">
                    <Label className="text-[10px] text-muted-foreground">
                      Voiceover Text (ElevenLabs + [audio tags])
                    </Label>
                    <Textarea
                      rows={2}
                      className="text-xs"
                      value={voEdits[shot.id] ?? shot.voiceover_text ?? ""}
                      onChange={(e) =>
                        setVoEdits((prev) => ({
                          ...prev,
                          [shot.id]: e.target.value,
                        }))
                      }
                    />
                  </div>
                  {edits.map((promptText, idx) => (
                    <div
                      key={`${shot.id}-edit-${idx}`}
                      className="flex flex-col gap-1"
                    >
                      <Label className="text-[10px] text-muted-foreground">
                        {shot.omni_mode === "reference"
                          ? `Ref ${idx + 1} Prompt`
                          : "Image Prompt"}
                      </Label>
                      <Textarea
                        rows={3}
                        className="text-xs"
                        value={promptText}
                        onChange={(e) => {
                          const next = [...edits]
                          next[idx] = e.target.value
                          setPromptEdits((prev) => ({
                            ...prev,
                            [shot.id]: next,
                          }))
                        }}
                      />
                    </div>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 text-xs"
                    disabled={busy}
                    onClick={() => void onRegenerateShotFrame(shot.id, edits)}
                  >
                    {busy ? (
                      <Loader2Icon className="mr-1 size-3 animate-spin" />
                    ) : (
                      <RefreshCwIcon className="mr-1 size-3" />
                    )}
                    Save &amp; Regenerate Shot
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
