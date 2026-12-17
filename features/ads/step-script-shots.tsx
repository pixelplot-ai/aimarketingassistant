"use client"

import { useState } from "react"
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClapperboardIcon,
  Loader2Icon,
  MapPinIcon,
  MicIcon,
  Music2Icon,
  PlusIcon,
  SaveIcon,
  Trash2Icon,
  UserIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  AD_JSON2VIDEO_TRANSITION_LABELS,
  AD_JSON2VIDEO_TRANSITION_STYLES,
  type AdTransitionStyle,
} from "@/lib/ads/constants"
import type {
  AdCharacterPlateWithUrl,
  AdDecorPlateWithUrl,
  AdSceneRow,
  AdShotWithUrls,
} from "@/lib/ads/types"
import { cn } from "@/lib/utils"

interface StepScriptShotsProps {
  scenes: Array<AdSceneRow & { shots: AdShotWithUrls[] }>
  decors: AdDecorPlateWithUrl[]
  characters: AdCharacterPlateWithUrl[]
  savingShotId: string | null
  savingPlateId: string | null
  onSaveShot: (
    shotId: string,
    patch: {
      cameraMovement: string
      imagePrompts: string[]
      videoPrompt: string
      audioDirection: string
      voiceoverText: string
      transitionStyle?: AdTransitionStyle
      transitionDurationSec?: number
    },
  ) => Promise<void>
  onSaveDecorPrompt: (decorId: string, imagePrompt: string) => Promise<void>
  onSaveCharacterPrompt: (
    characterId: string,
    imagePrompt: string,
  ) => Promise<void>
  musicBedStyle: string
  savingSoundtrack: boolean
  onSaveSoundtrackBrief: (brief: string) => Promise<void>
  onProceedToVoice: () => void
}

type Selection =
  | { kind: "decor"; id: string }
  | { kind: "character"; id: string }
  | { kind: "shot"; id: string }
  | { kind: "soundtrack" }

function getShotImagePromptLabel(
  omniMode: AdShotWithUrls["omni_mode"],
  index: number,
  total: number,
): string {
  if (omniMode === "reference") {
    return `Reference Image ${index + 1} Prompt`
  }
  return total > 1 ? `Image ${index + 1} Prompt` : "Image Prompt"
}

function initialPromptsForShot(shot: AdShotWithUrls): string[] {
  if (Array.isArray(shot.image_prompts) && shot.image_prompts.length > 0) {
    return shot.image_prompts
  }
  if (shot.omni_mode === "reference") {
    return shot.image_prompt?.trim() ? [shot.image_prompt.trim()] : []
  }
  return [shot.image_prompt]
}

export function StepScriptShots({
  scenes,
  decors,
  characters,
  savingShotId,
  savingPlateId,
  onSaveShot,
  onSaveDecorPrompt,
  onSaveCharacterPrompt,
  musicBedStyle,
  savingSoundtrack,
  onSaveSoundtrackBrief,
  onProceedToVoice,
}: StepScriptShotsProps) {
  const flatShots = scenes.flatMap((scene, sceneIdx) =>
    scene.shots.map((shot) => ({ scene, sceneIdx, shot })),
  )

  const [selection, setSelection] = useState<Selection>(() => {
    if (flatShots[0]) return { kind: "shot", id: flatShots[0].shot.id }
    if (decors[0]) return { kind: "decor", id: decors[0].id }
    if (characters[0]) return { kind: "character", id: characters[0].id }
    return { kind: "shot", id: "" }
  })

  const [shotDrafts, setShotDrafts] = useState<
    Record<
      string,
      {
        cameraMovement: string
        imagePrompts: string[]
        videoPrompt: string
        audioDirection: string
        voiceoverText: string
        transitionStyle: AdTransitionStyle
        transitionDurationSec: number
      }
    >
  >({})
  const [decorDrafts, setDecorDrafts] = useState<Record<string, string>>({})
  const [characterDrafts, setCharacterDrafts] = useState<
    Record<string, string>
  >({})
  const [soundtrackDraft, setSoundtrackDraft] = useState(musicBedStyle)

  const decorById = new Map(decors.map((d) => [d.id, d]))
  const characterById = new Map(characters.map((c) => [c.id, c]))

  function getDraft(shot: AdShotWithUrls) {
    return (
      shotDrafts[shot.id] ?? {
        cameraMovement: shot.camera_movement,
        imagePrompts: initialPromptsForShot(shot),
        videoPrompt: shot.video_prompt,
        audioDirection: shot.audio_direction ?? "",
        voiceoverText: shot.voiceover_text ?? "",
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
    setShotDrafts((prev) => ({
      ...prev,
      [shot.id]: { ...cur, ...patch },
    }))
  }

  function updateImagePromptAt(
    shot: AdShotWithUrls,
    index: number,
    value: string,
  ) {
    const cur = getDraft(shot)
    const next = [...cur.imagePrompts]
    next[index] = value
    updateDraft(shot, { imagePrompts: next })
  }

  const activeDecor =
    selection.kind === "decor"
      ? (decors.find((d) => d.id === selection.id) ?? null)
      : null
  const activeCharacter =
    selection.kind === "character"
      ? (characters.find((c) => c.id === selection.id) ?? null)
      : null
  const activeShotEntryIdx =
    selection.kind === "shot"
      ? flatShots.findIndex((item) => item.shot.id === selection.id)
      : -1
  const activeShotEntry =
    activeShotEntryIdx >= 0 ? flatShots[activeShotEntryIdx] : null

  return (
    <div className="flex flex-col gap-4">
      {/* Compact top bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight">Script</h2>
          <span className="rounded-md bg-secondary/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {decors.length} {decors.length === 1 ? "decor" : "decors"}
            {characters.length > 0
              ? ` · ${characters.length} ${characters.length === 1 ? "character" : "characters"}`
              : ""}{" "}
            · {flatShots.length} {flatShots.length === 1 ? "shot" : "shots"}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={flatShots.length === 0}
          onClick={onProceedToVoice}
        >
          <MicIcon className="mr-1.5 size-3.5" />
          Select Voice
          <ArrowRightIcon className="ml-1 size-3.5" />
        </Button>
      </div>

      {/* Master-Detail Script Studio */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Navigator Rail */}
        <aside className="flex max-h-[calc(100vh-11rem)] flex-col gap-3 overflow-y-auto rounded-xl bg-card p-3 shadow-2xs ring-1 ring-border/60 lg:col-span-4">
          {decors.length > 0 || characters.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Master Plates (Generated First)
              </span>
              {decors.map((d) => {
                const usedIn = scenes
                  .map((s, idx) => (s.decor_id === d.id ? idx + 1 : null))
                  .filter((n): n is number => n !== null)
                const active =
                  selection.kind === "decor" && selection.id === d.id
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelection({ kind: "decor", id: d.id })}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                      active
                        ? "bg-accent/75 font-semibold text-foreground ring-1 ring-primary/40"
                        : "hover:bg-muted/60",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <MapPinIcon className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate">{d.name}</span>
                    </span>
                    {usedIn.length > 0 ? (
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        S{usedIn.join(",")}
                      </span>
                    ) : null}
                  </button>
                )
              })}
              {characters.map((c) => {
                const usedIn = scenes
                  .map((s, idx) =>
                    s.character_ids.includes(c.id) ? idx + 1 : null,
                  )
                  .filter((n): n is number => n !== null)
                const active =
                  selection.kind === "character" && selection.id === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setSelection({ kind: "character", id: c.id })
                    }
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                      active
                        ? "bg-accent/75 font-semibold text-foreground ring-1 ring-primary/40"
                        : "hover:bg-muted/60",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <UserIcon className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate">{c.name}</span>
                    </span>
                    {usedIn.length > 0 ? (
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        S{usedIn.join(",")}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setSelection({ kind: "soundtrack" })}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
              selection.kind === "soundtrack"
                ? "bg-accent/75 font-semibold text-foreground ring-1 ring-primary/40"
                : "hover:bg-muted/60",
            )}
          >
            <Music2Icon className="size-3.5 shrink-0 text-primary" />
            Soundtrack
          </button>

          <div className="flex flex-col gap-2 border-t border-border/60 pt-2.5">
            <span className="px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Scenes &amp; Shots
            </span>
            {scenes.map((scene, sceneIdx) => (
              <div key={scene.id} className="flex flex-col gap-0.5">
                <p className="truncate px-1.5 text-[11px] font-semibold text-muted-foreground">
                  Scene {sceneIdx + 1} · {scene.title}
                </p>
                {scene.shots.map((shot) => {
                  const active =
                    selection.kind === "shot" && selection.id === shot.id
                  return (
                    <button
                      key={shot.id}
                      type="button"
                      onClick={() =>
                        setSelection({ kind: "shot", id: shot.id })
                      }
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                        active
                          ? "bg-accent/75 font-semibold text-foreground ring-1 ring-primary/40"
                          : "hover:bg-muted/60",
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <ClapperboardIcon className="size-3 text-muted-foreground" />
                        Shot #{shot.order_index + 1}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {shot.duration_sec}s
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </aside>

        {/* Right Focused Prompt Editor */}
        <section className="flex flex-col gap-3.5 rounded-xl bg-card p-4 shadow-2xs ring-1 ring-border/60 lg:col-span-8">
          {selection.kind === "soundtrack" ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    <Music2Icon className="size-3.5" />
                    Soundtrack
                  </span>
                  <h3 className="text-sm font-semibold">One bed for the ad</h3>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 px-3 text-xs"
                  disabled={savingSoundtrack}
                  onClick={() => void onSaveSoundtrackBrief(soundtrackDraft)}
                >
                  {savingSoundtrack ? (
                    <Loader2Icon className="mr-1 size-3 animate-spin" />
                  ) : (
                    <SaveIcon className="mr-1 size-3" />
                  )}
                  Save Brief
                </Button>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                English instrumental brief. Clip prompts stay voice and foley
                only. The MP3 is generated on the Render step and plays under
                the whole film.
              </p>
              <Textarea
                rows={8}
                className="text-xs leading-relaxed"
                value={soundtrackDraft}
                onChange={(e) => setSoundtrackDraft(e.target.value)}
              />
            </>
          ) : activeDecor ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    <MapPinIcon className="size-3.5" />
                    Decor Prompt
                  </span>
                  <h3 className="text-sm font-semibold">{activeDecor.name}</h3>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 px-3 text-xs"
                  disabled={savingPlateId === activeDecor.id}
                  onClick={() =>
                    void onSaveDecorPrompt(
                      activeDecor.id,
                      decorDrafts[activeDecor.id] ?? activeDecor.imagePrompt,
                    )
                  }
                >
                  {savingPlateId === activeDecor.id ? (
                    <Loader2Icon className="mr-1 size-3 animate-spin" />
                  ) : (
                    <SaveIcon className="mr-1 size-3" />
                  )}
                  Save Decor
                </Button>
              </div>
              <Textarea
                rows={10}
                className="text-xs leading-relaxed"
                value={decorDrafts[activeDecor.id] ?? activeDecor.imagePrompt}
                onChange={(e) =>
                  setDecorDrafts((prev) => ({
                    ...prev,
                    [activeDecor.id]: e.target.value,
                  }))
                }
              />
            </>
          ) : activeCharacter ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    <UserIcon className="size-3.5" />
                    Character Prompt
                  </span>
                  <h3 className="text-sm font-semibold">
                    {activeCharacter.name}
                  </h3>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 px-3 text-xs"
                  disabled={savingPlateId === activeCharacter.id}
                  onClick={() =>
                    void onSaveCharacterPrompt(
                      activeCharacter.id,
                      characterDrafts[activeCharacter.id] ??
                        activeCharacter.imagePrompt,
                    )
                  }
                >
                  {savingPlateId === activeCharacter.id ? (
                    <Loader2Icon className="mr-1 size-3 animate-spin" />
                  ) : (
                    <SaveIcon className="mr-1 size-3" />
                  )}
                  Save Character
                </Button>
              </div>
              <Textarea
                rows={10}
                className="text-xs leading-relaxed"
                value={
                  characterDrafts[activeCharacter.id] ??
                  activeCharacter.imagePrompt
                }
                onChange={(e) =>
                  setCharacterDrafts((prev) => ({
                    ...prev,
                    [activeCharacter.id]: e.target.value,
                  }))
                }
              />
            </>
          ) : activeShotEntry ? (
            (() => {
              const { scene, sceneIdx, shot } = activeShotEntry
              const draft = getDraft(shot)
              const isSaving = savingShotId === shot.id
              const sceneDecor = scene.decor_id
                ? (decorById.get(scene.decor_id) ?? null)
                : null
              const sceneChars = scene.character_ids
                .map((cid) => characterById.get(cid))
                .filter((c): c is AdCharacterPlateWithUrl => Boolean(c))

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        Scene {sceneIdx + 1} · Shot #{shot.order_index + 1}
                      </span>
                      {sceneDecor ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSelection({ kind: "decor", id: sceneDecor.id })
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-secondary/80 px-2 py-0.5 text-[11px] font-medium hover:bg-accent"
                        >
                          <MapPinIcon className="size-3 text-primary" />
                          {sceneDecor.name}
                        </button>
                      ) : null}
                      {sceneChars.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() =>
                            setSelection({ kind: "character", id: ch.id })
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-secondary/80 px-2 py-0.5 text-[11px] font-medium hover:bg-accent"
                        >
                          <UserIcon className="size-3 text-primary" />
                          {ch.name}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeShotEntryIdx > 0 ? (
                        <div className="flex items-center gap-1 rounded-md bg-secondary/70 px-1.5 py-0.5">
                          <span className="text-[10px] font-medium text-muted-foreground">
                            In:
                          </span>
                          <select
                            aria-label="Scene transition in"
                            className="h-6 rounded border-0 bg-card px-1.5 text-[11px] outline-none"
                            value={draft.transitionStyle}
                            onChange={(e) =>
                              updateDraft(shot, {
                                transitionStyle: e.target
                                  .value as AdTransitionStyle,
                              })
                            }
                          >
                            {AD_JSON2VIDEO_TRANSITION_STYLES.map((st) => (
                              <option key={st} value={st}>
                                {AD_JSON2VIDEO_TRANSITION_LABELS[st]}
                              </option>
                            ))}
                          </select>
                          {draft.transitionStyle !== "cut" ? (
                            <input
                              type="number"
                              aria-label="Transition duration seconds"
                              step={0.05}
                              min={0.2}
                              max={0.8}
                              className="h-6 w-12 rounded border-0 bg-card px-1 text-center text-[11px] outline-none"
                              value={draft.transitionDurationSec}
                              onChange={(e) => {
                                const n = Number(e.target.value)
                                if (Number.isFinite(n)) {
                                  updateDraft(shot, {
                                    transitionDurationSec: Math.min(
                                      0.8,
                                      Math.max(0.2, n),
                                    ),
                                  })
                                }
                              }}
                            />
                          ) : null}
                        </div>
                      ) : null}
                      <button
                        type="button"
                        aria-label="Previous shot"
                        disabled={activeShotEntryIdx <= 0}
                        onClick={() =>
                          setSelection({
                            kind: "shot",
                            id: flatShots[activeShotEntryIdx - 1].shot.id,
                          })
                        }
                        className="rounded-md p-1 text-muted-foreground hover:bg-secondary disabled:opacity-35"
                      >
                        <ChevronLeftIcon className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next shot"
                        disabled={activeShotEntryIdx >= flatShots.length - 1}
                        onClick={() =>
                          setSelection({
                            kind: "shot",
                            id: flatShots[activeShotEntryIdx + 1].shot.id,
                          })
                        }
                        className="rounded-md p-1 text-muted-foreground hover:bg-secondary disabled:opacity-35"
                      >
                        <ChevronRightIcon className="size-4" />
                      </button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="ml-1 h-7 px-3 text-xs"
                        disabled={isSaving}
                        onClick={() =>
                          void onSaveShot(shot.id, {
                            cameraMovement: draft.cameraMovement,
                            imagePrompts: draft.imagePrompts,
                            videoPrompt: draft.videoPrompt,
                            audioDirection: draft.audioDirection,
                            voiceoverText: draft.voiceoverText,
                            transitionStyle: draft.transitionStyle,
                            transitionDurationSec: draft.transitionDurationSec,
                          })
                        }
                      >
                        {isSaving ? (
                          <Loader2Icon className="mr-1 size-3 animate-spin" />
                        ) : (
                          <SaveIcon className="mr-1 size-3" />
                        )}
                        Save Shot
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-[11px] text-muted-foreground">
                      Camera Details
                    </Label>
                    <Textarea
                      rows={2}
                      className="min-h-0 resize-none text-xs leading-relaxed"
                      value={draft.cameraMovement}
                      onChange={(e) =>
                        updateDraft(shot, { cameraMovement: e.target.value })
                      }
                    />
                  </div>

                  {shot.omni_mode === "reference" ? (
                    <div className="flex flex-col gap-2 rounded-lg bg-muted/45 p-2.5 ring-1 ring-border/50">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-semibold text-foreground">
                            Referințe automate către Video:
                          </span>
                          {sceneDecor ? (
                            <span className="inline-flex items-center gap-1 rounded bg-card px-1.5 py-0.5 text-[10px] font-medium ring-1 ring-border/60">
                              <MapPinIcon className="size-2.5 text-primary" />
                              Decor: {sceneDecor.name}
                            </span>
                          ) : null}
                          {shot.include_product_photo ? (
                            <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-medium ring-1 ring-border/60">
                              Poza reală a produsului
                            </span>
                          ) : null}
                          {sceneChars.map((ch) => (
                            <span
                              key={ch.id}
                              className="inline-flex items-center gap-1 rounded bg-card px-1.5 py-0.5 text-[10px] font-medium ring-1 ring-border/60"
                            >
                              <UserIcon className="size-2.5 text-primary" />
                              {ch.name}
                            </span>
                          ))}
                        </div>
                        {draft.imagePrompts.length === 0 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-6 px-2 text-[10px]"
                            onClick={() =>
                              updateDraft(shot, { imagePrompts: [""] })
                            }
                          >
                            <PlusIcon className="mr-1 size-3" />
                            Add Detail Ref Prompt
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px] text-muted-foreground hover:text-destructive"
                            onClick={() =>
                              updateDraft(shot, { imagePrompts: [] })
                            }
                          >
                            <Trash2Icon className="mr-1 size-3" />
                            Remove Detail Ref
                          </Button>
                        )}
                      </div>
                      {draft.imagePrompts.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground">
                          Acest shot folosește direct plăcile de mai sus fără să
                          genereze o imagine extra. Dacă ai un prop/detaliu nou
                          (ex. mănuși, cizme, unealtă) pe care vrei să-l
                          controlezi separat, apasă <em>Add Detail Ref Prompt</em>.
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {draft.imagePrompts.length > 0 ? (
                    <div
                      className={cn(
                        "grid gap-3",
                        draft.imagePrompts.length === 2
                          ? "md:grid-cols-2"
                          : "grid-cols-1",
                      )}
                    >
                      {draft.imagePrompts.map((promptText, idx) => (
                        <div
                          key={`${shot.id}-img-${idx}`}
                          className="flex flex-col gap-1"
                        >
                          <Label className="text-[11px] text-muted-foreground">
                            {shot.omni_mode === "reference"
                              ? "Optional Detail / Prop Reference Prompt"
                              : getShotImagePromptLabel(
                                  shot.omni_mode,
                                  idx,
                                  draft.imagePrompts.length,
                                )}
                          </Label>
                          <Textarea
                            rows={6}
                            className="text-xs leading-relaxed"
                            placeholder={
                              shot.omni_mode === "reference"
                                ? "Descrie un prop/detaliu static (fără blur de mișcare) care nu apare în decorul gol sau portret..."
                                : undefined
                            }
                            value={promptText}
                            onChange={(e) =>
                              updateImagePromptAt(shot, idx, e.target.value)
                            }
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-1">
                    <Label className="text-[11px] text-muted-foreground">
                      Motion Prompt (Foley-Only Video — No Voice)
                    </Label>
                    <Textarea
                      rows={4}
                      className="text-xs leading-relaxed"
                      value={draft.videoPrompt}
                      onChange={(e) =>
                        updateDraft(shot, { videoPrompt: e.target.value })
                      }
                    />
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <Label className="text-[11px] text-muted-foreground">
                        Voiceover (ElevenLabs v4 + [audio tags])
                      </Label>
                      <Textarea
                        rows={2}
                        className="min-h-0 resize-none text-xs leading-relaxed"
                        placeholder="[warmly] Spoken line... (leave blank for silent shot)"
                        value={draft.voiceoverText}
                        onChange={(e) =>
                          updateDraft(shot, { voiceoverText: e.target.value })
                        }
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-[11px] text-muted-foreground">
                        Foley / Ambient (Video Clip — Zero Voice)
                      </Label>
                      <Textarea
                        rows={2}
                        className="min-h-0 resize-none text-xs leading-relaxed"
                        value={draft.audioDirection}
                        onChange={(e) =>
                          updateDraft(shot, { audioDirection: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </>
              )
            })()
          ) : (
            <p className="py-10 text-center text-xs text-muted-foreground">
              Select a decor, character, or shot on the left to edit its
              prompts.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
