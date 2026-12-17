"use client"

import { useState } from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  Loader2Icon,
  MapPinIcon,
  MicIcon,
  PlusIcon,
  SaveIcon,
  ShuffleIcon,
  SparklesIcon,
  Trash2Icon,
  UserIcon,
  XIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  AD_CONCEPT_OMNI_MODE_LABELS,
  AD_CONCEPT_OMNI_MODES,
  AD_END_CARD_DURATION_SEC,
  AD_OMNI_MAX_REF_IMAGES,
  AD_SCENE_PACINGS,
  AD_SCENE_ROLES,
  AD_SHOT_CONCEPT_MAX_SEC,
  AD_SHOT_MIN_SEC,
  type AdConceptOmniMode,
  type AdScenePacing,
  type AdSceneRole,
} from "@/lib/ads/constants"
import type {
  AdConcept,
  AdConceptCharacter,
  AdConceptDecor,
  AdConceptScene,
  AdConceptShot,
  AdCreativeRecipe,
} from "@/lib/ads/schemas"
import type { AdAssetWithUrl } from "@/lib/ads/types"
import { selectClassName } from "@/lib/organizer/tasks"
import { cn } from "@/lib/utils"

interface StepConceptProps {
  concept: AdConcept | null
  creativeRecipe: AdCreativeRecipe | null
  assets: AdAssetWithUrl[]
  targetDurationSec: number
  enableEndCard: boolean
  saving: boolean
  generatingConcept: boolean
  generatingPlan: boolean
  hasExistingScenes: boolean
  onSaveConcept: (concept: AdConcept) => Promise<void>
  onRegenerateConcept: (shuffle?: boolean) => Promise<void>
  onGeneratePlanFromConcept: (concept: AdConcept) => Promise<void>
}

function makeLocalId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function defaultShot(
  defaultRefIds: string[],
  hasProductPhotos: boolean,
): AdConceptShot {
  return {
    id: makeLocalId("shot"),
    beat: "",
    spokenLine: "",
    durationSec: 4,
    omniMode: "first_frame",
    includeProductPhoto: hasProductPhotos,
    refAssetIds: hasProductPhotos ? defaultRefIds : [],
  }
}

function defaultDecor(index: number): AdConceptDecor {
  return {
    id: makeLocalId("decor"),
    name: `Decor ${index + 1}`,
    description: "",
  }
}

function defaultCharacter(index: number): AdConceptCharacter {
  return {
    id: makeLocalId("char"),
    name: `Personaj ${index + 1}`,
    description: "",
  }
}

function defaultScene(
  index: number,
  defaultRefIds: string[],
  hasProductPhotos: boolean,
  decorId: string | null,
): AdConceptScene {
  return {
    id: makeLocalId("scene"),
    title: `Scene ${index + 1}`,
    role: "benefit",
    pacing: "medium",
    summary: "",
    decorId,
    characterIds: [],
    shots: [defaultShot(defaultRefIds, hasProductPhotos)],
  }
}

export function StepConcept({
  concept: initialConcept,
  creativeRecipe,
  assets,
  targetDurationSec,
  enableEndCard,
  saving,
  generatingConcept,
  generatingPlan,
  hasExistingScenes,
  onSaveConcept,
  onRegenerateConcept,
  onGeneratePlanFromConcept,
}: StepConceptProps) {
  const referenceAssets = assets.filter(
    (a) =>
      a.is_selected && a.kind !== "brand_logo" && a.kind !== "character_sheet",
  )
  const hasProductPhotos = referenceAssets.length > 0
  const defaultRefIds = referenceAssets.slice(0, 3).map((a) => a.id)

  const [concept, setConcept] = useState<AdConcept>(() => {
    if (initialConcept) {
      const decors =
        initialConcept.decors && initialConcept.decors.length > 0
          ? initialConcept.decors
          : [defaultDecor(0)]
      const characters = initialConcept.characters ?? []
      const fallbackDecorId = decors[0]?.id ?? null

      return {
        ...initialConcept,
        creativeAngle: initialConcept.creativeAngle ?? "",
        fullVoiceover: initialConcept.fullVoiceover ?? "",
        closingSlogan: initialConcept.closingSlogan ?? "",
        structureSummary: "",
        decors,
        characters,
        scenes: initialConcept.scenes.map((scene) => {
          const isBranding = scene.role === "branding"
          return {
            ...scene,
            decorId: isBranding ? null : (scene.decorId ?? fallbackDecorId),
            characterIds: isBranding ? [] : (scene.characterIds ?? []),
            shots: scene.shots.map((shot) => {
              const showProduct =
                isBranding || !hasProductPhotos
                  ? false
                  : shot.includeProductPhoto
              return {
                ...shot,
                spokenLine: shot.spokenLine ?? "",
                includeProductPhoto: showProduct,
                refAssetIds: showProduct ? shot.refAssetIds : [],
              }
            }),
          }
        }),
      }
    }
    const firstDecor = defaultDecor(0)
    return {
      title: "New Ad Concept",
      creativeAngle: "",
      fullVoiceover: "",
      closingSlogan: "",
      overview: "",
      structureSummary: "",
      decors: [firstDecor],
      characters: [],
      scenes: [defaultScene(0, defaultRefIds, hasProductPhotos, firstDecor.id)],
    }
  })

  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    () => concept.scenes[0]?.id ?? "",
  )

  const activeSceneIdx = Math.max(
    0,
    concept.scenes.findIndex((s) => s.id === selectedSceneId),
  )
  const activeScene = concept.scenes[activeSceneIdx] ?? concept.scenes[0]

  const totalScenes = concept.scenes.length
  const totalShots = concept.scenes.reduce((sum, s) => sum + s.shots.length, 0)
  const shotsDurationSum = concept.scenes.reduce(
    (sum, s) => sum + s.shots.reduce((acc, sh) => acc + sh.durationSec, 0),
    0,
  )
  const hasBrandingScene = concept.scenes.some((s) => s.role === "branding")
  const extraEndCardSec =
    enableEndCard && !hasBrandingScene ? AD_END_CARD_DURATION_SEC : 0
  const approxFinalSec = shotsDurationSum + extraEndCardSec

  function updateScene(
    sceneId: string,
    patch: Partial<Omit<AdConceptScene, "id" | "shots">>,
  ) {
    setConcept((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene) => {
        if (scene.id !== sceneId) return scene
        const next = { ...scene, ...patch }
        if (patch.role === "branding") {
          return {
            ...next,
            pacing: "slow",
            decorId: null,
            characterIds: [],
            shots: next.shots.slice(0, 1).map((sh) => ({
              ...sh,
              durationSec: Math.min(4, Math.max(3, sh.durationSec)),
              omniMode: "first_frame",
              includeProductPhoto: false,
              refAssetIds: [],
            })),
          }
        }
        return next
      }),
    }))
  }

  function addScene() {
    const nonBranding = concept.scenes.filter((s) => s.role !== "branding")
    const lastDecorId =
      nonBranding[nonBranding.length - 1]?.decorId ??
      concept.decors[0]?.id ??
      null
    const created = defaultScene(
      concept.scenes.length,
      defaultRefIds,
      hasProductPhotos,
      lastDecorId,
    )
    setConcept((prev) => {
      const brandingIdx = prev.scenes.findIndex((s) => s.role === "branding")
      if (brandingIdx >= 0) {
        const next = [...prev.scenes]
        next.splice(brandingIdx, 0, created)
        return { ...prev, scenes: next }
      }
      return { ...prev, scenes: [...prev.scenes, created] }
    })
    setSelectedSceneId(created.id)
  }

  function deleteScene(sceneId: string) {
    if (concept.scenes.length <= 1) return
    const nextScenes = concept.scenes.filter((s) => s.id !== sceneId)
    setConcept((prev) => ({
      ...prev,
      scenes: prev.scenes.filter((s) => s.id !== sceneId),
    }))
    if (selectedSceneId === sceneId && nextScenes[0]) {
      setSelectedSceneId(nextScenes[0].id)
    }
  }

  function createDecorForScene(sceneId: string) {
    const nextDecor = defaultDecor(concept.decors.length)
    setConcept((prev) => ({
      ...prev,
      decors: [...prev.decors, nextDecor],
      scenes: prev.scenes.map((s) =>
        s.id === sceneId ? { ...s, decorId: nextDecor.id } : s,
      ),
    }))
  }

  function updateDecor(
    decorId: string,
    patch: Partial<Omit<AdConceptDecor, "id">>,
  ) {
    setConcept((prev) => ({
      ...prev,
      decors: prev.decors.map((d) =>
        d.id === decorId ? { ...d, ...patch } : d,
      ),
    }))
  }

  function createCharacterForScene(sceneId: string) {
    const nextChar = defaultCharacter(concept.characters.length)
    setConcept((prev) => ({
      ...prev,
      characters: [...prev.characters, nextChar],
      scenes: prev.scenes.map((s) =>
        s.id === sceneId
          ? {
              ...s,
              characterIds: [...s.characterIds, nextChar.id].slice(0, 4),
            }
          : s,
      ),
    }))
  }

  function updateCharacter(
    characterId: string,
    patch: Partial<Omit<AdConceptCharacter, "id">>,
  ) {
    setConcept((prev) => ({
      ...prev,
      characters: prev.characters.map((c) =>
        c.id === characterId ? { ...c, ...patch } : c,
      ),
    }))
  }

  function toggleSceneCharacter(sceneId: string, characterId: string) {
    setConcept((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene) => {
        if (scene.id !== sceneId) return scene
        const exists = scene.characterIds.includes(characterId)
        const nextIds = exists
          ? scene.characterIds.filter((id) => id !== characterId)
          : [...scene.characterIds, characterId].slice(0, 4)
        return { ...scene, characterIds: nextIds }
      }),
    }))
  }

  function deleteCharacterGlobally(characterId: string) {
    setConcept((prev) => ({
      ...prev,
      characters: prev.characters.filter((c) => c.id !== characterId),
      scenes: prev.scenes.map((s) => ({
        ...s,
        characterIds: s.characterIds.filter((id) => id !== characterId),
      })),
    }))
  }

  function addShot(sceneId: string) {
    setConcept((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene) =>
        scene.id === sceneId
          ? {
              ...scene,
              shots: [
                ...scene.shots,
                defaultShot(defaultRefIds, hasProductPhotos),
              ],
            }
          : scene,
      ),
    }))
  }

  function deleteShot(sceneId: string, shotId: string) {
    setConcept((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene) =>
        scene.id === sceneId
          ? { ...scene, shots: scene.shots.filter((sh) => sh.id !== shotId) }
          : scene,
      ),
    }))
  }

  function updateShot(
    sceneId: string,
    shotId: string,
    patch: Partial<Omit<AdConceptShot, "id">>,
  ) {
    setConcept((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene) =>
        scene.id === sceneId
          ? {
              ...scene,
              shots: scene.shots.map((sh) => {
                if (sh.id !== shotId) return sh
                const next = { ...sh, ...patch }
                if (patch.includeProductPhoto === false) {
                  next.refAssetIds = []
                } else if (
                  (patch.includeProductPhoto === true ||
                    patch.omniMode === "reference") &&
                  next.includeProductPhoto &&
                  next.refAssetIds.length === 0 &&
                  defaultRefIds.length > 0
                ) {
                  next.refAssetIds = defaultRefIds
                }
                return next
              }),
            }
          : scene,
      ),
    }))
  }

  function toggleShotRef(sceneId: string, shot: AdConceptShot, assetId: string) {
    const exists = shot.refAssetIds.includes(assetId)
    const next = exists
      ? shot.refAssetIds.filter((id) => id !== assetId)
      : [...shot.refAssetIds, assetId].slice(0, AD_OMNI_MAX_REF_IMAGES)
    updateShot(sceneId, shot.id, { refAssetIds: next })
  }

  function getSceneNumbersUsingDecor(decorId: string): number[] {
    return concept.scenes
      .map((s, idx) => (s.decorId === decorId ? idx + 1 : null))
      .filter((n): n is number => n !== null)
  }

  function getSceneNumbersUsingCharacter(characterId: string): number[] {
    return concept.scenes
      .map((s, idx) => (s.characterIds.includes(characterId) ? idx + 1 : null))
      .filter((n): n is number => n !== null)
  }

  if (!initialConcept && generatingConcept) {
    return (
      <div className="flex items-center gap-2 py-12 text-xs text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" />
        Generating concept...
      </div>
    )
  }

  const isBrandingActive = activeScene?.role === "branding"
  const activeDecor =
    activeScene && !isBrandingActive
      ? (concept.decors.find((d) => d.id === activeScene.decorId) ?? null)
      : null
  const decorSceneNums = activeDecor
    ? getSceneNumbersUsingDecor(activeDecor.id)
    : []
  const attachedCharacters =
    activeScene && !isBrandingActive
      ? concept.characters.filter((c) =>
          activeScene.characterIds.includes(c.id),
        )
      : []

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Story Bar + Subtle Creative Recipe Chips + Shuffle Angle */}
      <section className="flex flex-col gap-2 rounded-xl bg-card p-3.5 shadow-2xs ring-1 ring-border/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="text-sm font-semibold tracking-tight">Ad Story</h2>
            <span className="rounded-md bg-secondary/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {totalScenes} {totalScenes === 1 ? "scene" : "scenes"} ·{" "}
              {totalShots} {totalShots === 1 ? "shot" : "shots"} ·{" "}
              {approxFinalSec}s · target ~{targetDurationSec}s
            </span>
            {creativeRecipe ? (
              <span
                title={concept.creativeAngle || creativeRecipe.playbook.title}
                className="hidden items-center gap-1 rounded-md bg-accent/70 px-2 py-0.5 text-[11px] font-medium text-accent-foreground xl:inline-flex"
              >
                <span>{creativeRecipe.hook.shortLabel}</span>
                <span className="opacity-45">·</span>
                <span>{creativeRecipe.narrativeDevice.shortLabel}</span>
                <span className="opacity-45">·</span>
                <span>{creativeRecipe.audioStyle.shortLabel}</span>
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2.5 text-xs"
              disabled={generatingConcept || generatingPlan}
              onClick={() => void onRegenerateConcept(true)}
            >
              {generatingConcept ? (
                <Loader2Icon className="mr-1 size-3 animate-spin" />
              ) : (
                <ShuffleIcon className="mr-1 size-3" />
              )}
              Shuffle Angle
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 px-2.5 text-xs"
              disabled={saving || generatingPlan || totalShots === 0}
              onClick={() => void onSaveConcept(concept)}
            >
              {saving ? (
                <Loader2Icon className="mr-1 size-3 animate-spin" />
              ) : (
                <SaveIcon className="mr-1 size-3" />
              )}
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 px-3 text-xs"
              disabled={saving || generatingPlan || totalShots === 0}
              onClick={() => void onGeneratePlanFromConcept(concept)}
            >
              {generatingPlan ? (
                <>
                  <Loader2Icon className="mr-1 size-3 animate-spin" />
                  Writing Script...
                </>
              ) : (
                <>
                  <SparklesIcon className="mr-1 size-3" />
                  {hasExistingScenes ? "Regenerate Script" : "Generate Script"}
                </>
              )}
            </Button>
          </div>
        </div>
        <Textarea
          id="concept-overview"
          aria-label="Ad narrative story arc"
          rows={4}
          className="min-h-0 resize-y border-0 bg-muted/45 text-xs leading-relaxed shadow-none focus-visible:bg-card focus-visible:ring-1"
          placeholder="Acțiunea cap-coadă: unde începe, ce se întâmplă în fiecare locație, cum intră produsul și cum se încheie..."
          value={concept.overview}
          onChange={(e) =>
            setConcept((prev) => ({
              ...prev,
              overview: e.target.value,
              structureSummary: "",
            }))
          }
        />
      </section>

      {/* Master-Detail Split: Scene Rail + Focused Scene Editor */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Rail: Scenes list + Shared Decors/Characters overview */}
        <aside className="flex flex-col gap-3 rounded-xl bg-card p-3 shadow-2xs ring-1 ring-border/60 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-tight">Scenes</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-[11px] text-primary hover:bg-accent"
              onClick={addScene}
            >
              <PlusIcon className="mr-1 size-3" />
              Add Scene
            </Button>
          </div>

          <div className="flex flex-col gap-1">
            {concept.scenes.map((scene, idx) => {
              const sec = scene.shots.reduce((s, sh) => s + sh.durationSec, 0)
              const isBrand = scene.role === "branding"
              const decor = isBrand
                ? null
                : concept.decors.find((d) => d.id === scene.decorId)
              const isSelected = activeScene?.id === scene.id
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => setSelectedSceneId(scene.id)}
                  className={cn(
                    "flex flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-all",
                    isSelected
                      ? "bg-accent/75 text-foreground ring-1 ring-primary/40"
                      : "hover:bg-muted/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold">
                      {idx + 1}. {scene.title || `Scene ${idx + 1}`}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {scene.shots.length}sh · {sec}s
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span
                      className={cn(
                        "uppercase",
                        isBrand && "font-semibold text-primary",
                      )}
                    >
                      {scene.role}
                    </span>
                    {isBrand ? (
                      <>
                        <span className="opacity-40">·</span>
                        <span className="truncate">Logo central + slogan</span>
                      </>
                    ) : decor ? (
                      <>
                        <span className="opacity-40">·</span>
                        <span className="truncate">{decor.name}</span>
                      </>
                    ) : null}
                  </div>
                </button>
              )
            })}
          </div>

          <div className="mt-1 flex flex-col gap-2 border-t border-border/60 pt-2.5">
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                Decors:
              </span>
              {concept.decors.map((d) => {
                const nums = getSceneNumbersUsingDecor(d.id)
                return (
                  <span
                    key={d.id}
                    className="inline-flex items-center gap-1 rounded-md bg-secondary/80 px-1.5 py-0.5 text-[10px] font-medium"
                  >
                    <MapPinIcon className="size-2.5 text-primary" />
                    <span className="max-w-28 truncate">{d.name}</span>
                    {nums.length > 0 ? (
                      <span className="text-muted-foreground">
                        S{nums.join(",")}
                      </span>
                    ) : null}
                  </span>
                )
              })}
            </div>
            {concept.characters.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                  Characters:
                </span>
                {concept.characters.map((c) => {
                  const nums = getSceneNumbersUsingCharacter(c.id)
                  return (
                    <span
                      key={c.id}
                      className="inline-flex items-center gap-1 rounded-md bg-secondary/80 px-1.5 py-0.5 text-[10px] font-medium"
                    >
                      <UserIcon className="size-2.5 text-primary" />
                      <span className="max-w-28 truncate">{c.name}</span>
                      {nums.length > 0 ? (
                        <span className="text-muted-foreground">
                          S{nums.join(",")}
                        </span>
                      ) : null}
                    </span>
                  )
                })}
              </div>
            ) : null}
          </div>
        </aside>

        {/* Right Stage: Active Scene Editor */}
        {activeScene ? (
          <section className="flex flex-col gap-3.5 rounded-xl bg-card p-4 shadow-2xs ring-1 ring-border/60 lg:col-span-8">
            {/* Scene header row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  Scene {activeSceneIdx + 1}
                </span>
                <Input
                  aria-label="Scene title"
                  className="h-8 max-w-64 flex-1 text-xs font-medium"
                  value={activeScene.title}
                  onChange={(e) =>
                    updateScene(activeScene.id, { title: e.target.value })
                  }
                />
                <select
                  aria-label="Scene role"
                  className={`${selectClassName} h-8 w-28 text-xs`}
                  value={activeScene.role}
                  onChange={(e) =>
                    updateScene(activeScene.id, {
                      role: e.target.value as AdSceneRole,
                    })
                  }
                >
                  {AD_SCENE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role.toUpperCase()}
                    </option>
                  ))}
                </select>
                {!isBrandingActive ? (
                  <select
                    aria-label="Scene pacing"
                    className={`${selectClassName} h-8 w-24 text-xs`}
                    value={activeScene.pacing}
                    onChange={(e) =>
                      updateScene(activeScene.id, {
                        pacing: e.target.value as AdScenePacing,
                      })
                    }
                  >
                    {AD_SCENE_PACINGS.map((pacing) => (
                      <option key={pacing} value={pacing}>
                        {pacing}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous scene"
                  disabled={activeSceneIdx <= 0}
                  onClick={() =>
                    setSelectedSceneId(concept.scenes[activeSceneIdx - 1].id)
                  }
                  className="rounded-md p-1 text-muted-foreground hover:bg-secondary disabled:opacity-35"
                >
                  <ChevronLeftIcon className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next scene"
                  disabled={activeSceneIdx >= concept.scenes.length - 1}
                  onClick={() =>
                    setSelectedSceneId(concept.scenes[activeSceneIdx + 1].id)
                  }
                  className="rounded-md p-1 text-muted-foreground hover:bg-secondary disabled:opacity-35"
                >
                  <ChevronRightIcon className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="Delete scene"
                  disabled={concept.scenes.length <= 1}
                  onClick={() => deleteScene(activeScene.id)}
                  className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-35"
                >
                  <Trash2Icon className="size-3.5" />
                </button>
              </div>
            </div>

            <Input
              className="h-8 text-xs"
              placeholder="Narrative role & transition to next scene..."
              value={activeScene.summary}
              onChange={(e) =>
                updateScene(activeScene.id, { summary: e.target.value })
              }
            />

            {/* Branding End-Card notice OR Decor & Characters pickers */}
            {isBrandingActive ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-accent/55 px-3 py-2 text-xs">
                <span className="font-semibold text-accent-foreground">
                  Brand End-Card · 3–4s · Logo central + mesaj scurt
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Cameră fixă · doar lumină discretă în fundal
                </span>
              </div>
            ) : (
              <div className="grid gap-3 rounded-lg bg-muted/45 p-3 md:grid-cols-2">
                {/* Decor */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1 text-xs font-semibold">
                      <MapPinIcon className="size-3.5 text-primary" />
                      Decor
                      {decorSceneNums.length > 1 ? (
                        <span className="rounded bg-primary/12 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                          S{decorSceneNums.join(",")}
                        </span>
                      ) : null}
                    </span>
                    <div className="flex items-center gap-1">
                      <select
                        aria-label="Select decor"
                        className="h-6 max-w-36 rounded border-0 bg-card px-1.5 text-[11px] outline-none ring-1 ring-border/60"
                        value={activeScene.decorId ?? ""}
                        onChange={(e) =>
                          updateScene(activeScene.id, {
                            decorId: e.target.value || null,
                          })
                        }
                      >
                        {concept.decors.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name || "Decor"}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => createDecorForScene(activeScene.id)}
                        className="rounded-md bg-card px-1.5 py-0.5 text-[11px] font-medium text-primary ring-1 ring-border/60 hover:bg-accent"
                      >
                        + New
                      </button>
                    </div>
                  </div>
                  {activeDecor ? (
                    <>
                      <Input
                        className="h-7 text-xs"
                        placeholder="Decor name..."
                        value={activeDecor.name}
                        onChange={(e) =>
                          updateDecor(activeDecor.id, { name: e.target.value })
                        }
                      />
                      <Textarea
                        rows={2}
                        className="min-h-0 resize-none text-xs"
                        placeholder="Concrete space, architectural details, props, surfaces, lighting..."
                        value={activeDecor.description}
                        onChange={(e) =>
                          updateDecor(activeDecor.id, {
                            description: e.target.value,
                          })
                        }
                      />
                    </>
                  ) : null}
                </div>

                {/* Characters */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1 text-xs font-semibold">
                      <UserIcon className="size-3.5 text-primary" />
                      Characters
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {concept.characters.map((ch) => {
                        const on = activeScene.characterIds.includes(ch.id)
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() =>
                              toggleSceneCharacter(activeScene.id, ch.id)
                            }
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors",
                              on
                                ? "bg-primary text-primary-foreground"
                                : "bg-card text-muted-foreground ring-1 ring-border/60 hover:text-foreground",
                            )}
                          >
                            {ch.name || "Personaj"}
                          </button>
                        )
                      })}
                      <button
                        type="button"
                        onClick={() => createCharacterForScene(activeScene.id)}
                        className="rounded-md bg-card px-1.5 py-0.5 text-[11px] font-medium text-primary ring-1 ring-border/60 hover:bg-accent"
                      >
                        + New
                      </button>
                    </div>
                  </div>

                  {attachedCharacters.length === 0 ? (
                    <p className="py-3 text-[11px] text-muted-foreground">
                      No character in this scene. Click + New or pick an
                      existing character to reuse across scenes.
                    </p>
                  ) : (
                    <div className="flex max-h-32 flex-col gap-1.5 overflow-y-auto pr-0.5">
                      {attachedCharacters.map((ch) => (
                        <div key={ch.id} className="flex flex-col gap-1">
                          <div className="flex items-center gap-1">
                            <Input
                              className="h-7 flex-1 text-xs"
                              placeholder="Character name..."
                              value={ch.name}
                              onChange={(e) =>
                                updateCharacter(ch.id, { name: e.target.value })
                              }
                            />
                            <button
                              type="button"
                              onClick={() => deleteCharacterGlobally(ch.id)}
                              aria-label="Delete character"
                              className="rounded p-1 text-muted-foreground hover:text-destructive"
                            >
                              <XIcon className="size-3.5" />
                            </button>
                          </div>
                          <Textarea
                            rows={2}
                            className="min-h-0 resize-none text-xs"
                            placeholder="Age, features, hair, wardrobe..."
                            value={ch.description}
                            onChange={(e) =>
                              updateCharacter(ch.id, {
                                description: e.target.value,
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Shots list */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  {isBrandingActive
                    ? "End-Card Lockup"
                    : `Shots (${activeScene.shots.length})`}
                </Label>
                {!isBrandingActive ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px] text-primary hover:bg-accent"
                    onClick={() => addShot(activeScene.id)}
                  >
                    <PlusIcon className="mr-1 size-3" />
                    Add Shot
                  </Button>
                ) : null}
              </div>

              {activeScene.shots.length === 0 ? (
                <div className="rounded-lg bg-muted/40 p-4 text-center text-xs text-muted-foreground">
                  No shots yet. Click Add Shot above.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {activeScene.shots.map((shot, shotIdx) => (
                    <div
                      key={shot.id}
                      className="flex flex-col gap-2 rounded-lg bg-muted/35 p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold">
                          {isBrandingActive
                            ? "Closing Card"
                            : `Shot ${shotIdx + 1}`}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!isBrandingActive ? (
                            <select
                              aria-label="Shot type"
                              className="h-7 rounded-md border-0 bg-card px-2 text-[11px] outline-none ring-1 ring-border/60"
                              value={shot.omniMode}
                              onChange={(e) =>
                                updateShot(activeScene.id, shot.id, {
                                  omniMode: e.target.value as AdConceptOmniMode,
                                })
                              }
                            >
                              {AD_CONCEPT_OMNI_MODES.map((mode) => (
                                <option key={mode} value={mode}>
                                  {AD_CONCEPT_OMNI_MODE_LABELS[mode]}
                                </option>
                              ))}
                            </select>
                          ) : null}

                          <div className="flex items-center gap-1 rounded-md bg-card px-1.5 py-0.5 ring-1 ring-border/60">
                            <input
                              type="number"
                              aria-label="Shot duration"
                              className="w-8 bg-transparent! text-center text-[11px] font-medium outline-none"
                              min={AD_SHOT_MIN_SEC}
                              max={
                                isBrandingActive ? 4 : AD_SHOT_CONCEPT_MAX_SEC
                              }
                              value={shot.durationSec}
                              onChange={(e) => {
                                const n = Number(e.target.value)
                                if (!Number.isFinite(n)) return
                                const maxSec = isBrandingActive
                                  ? 4
                                  : AD_SHOT_CONCEPT_MAX_SEC
                                updateShot(activeScene.id, shot.id, {
                                  durationSec: Math.min(
                                    maxSec,
                                    Math.max(AD_SHOT_MIN_SEC, Math.round(n)),
                                  ),
                                })
                              }}
                            />
                            <span className="text-[10px] text-muted-foreground">
                              s
                            </span>
                          </div>

                          {!isBrandingActive ? (
                            <>
                              <button
                                type="button"
                                disabled={!hasProductPhotos}
                                onClick={() =>
                                  updateShot(activeScene.id, shot.id, {
                                    includeProductPhoto:
                                      !shot.includeProductPhoto,
                                  })
                                }
                                className={cn(
                                  "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                                  !hasProductPhotos
                                    ? "cursor-not-allowed bg-muted text-muted-foreground opacity-50"
                                    : shot.includeProductPhoto
                                      ? "bg-primary/12 text-primary ring-1 ring-primary/35"
                                      : "bg-card text-muted-foreground ring-1 ring-border/60",
                                )}
                              >
                                {hasProductPhotos
                                  ? shot.includeProductPhoto
                                    ? "Product: ON"
                                    : "Product: OFF"
                                  : "No product photo"}
                              </button>

                              <button
                                type="button"
                                aria-label="Delete shot"
                                onClick={() =>
                                  deleteShot(activeScene.id, shot.id)
                                }
                                className="rounded p-1 text-muted-foreground hover:text-destructive"
                              >
                                <Trash2Icon className="size-3.5" />
                              </button>
                            </>
                          ) : null}
                        </div>
                      </div>

                      {isBrandingActive ? (
                        <Input
                          className="h-8 text-xs"
                          placeholder="Short closing slogan under centered logo (3–6 words)..."
                          value={shot.beat}
                          onChange={(e) =>
                            updateShot(activeScene.id, shot.id, {
                              beat: e.target.value,
                            })
                          }
                        />
                      ) : (
                        <Textarea
                          rows={2}
                          className="min-h-0 resize-none text-xs leading-relaxed"
                          placeholder="Concrete physical action visible on screen (2–3 sentences)..."
                          value={shot.beat}
                          onChange={(e) =>
                            updateShot(activeScene.id, shot.id, {
                              beat: e.target.value,
                            })
                          }
                        />
                      )}

                      <div className="relative flex items-center">
                        <MicIcon className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
                        <Input
                          className="h-7 pl-8 text-xs"
                          placeholder={
                            isBrandingActive
                              ? "Closing voiceover: Brand Name + slogan..."
                              : "Voiceover / spoken line (leave blank for pure foley/music)..."
                          }
                          value={shot.spokenLine ?? ""}
                          onChange={(e) =>
                            updateShot(activeScene.id, shot.id, {
                              spokenLine: e.target.value,
                            })
                          }
                        />
                      </div>

                      {!isBrandingActive &&
                      shot.omniMode === "reference" &&
                      referenceAssets.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {referenceAssets.map((asset) => {
                            const selected = shot.refAssetIds.includes(asset.id)
                            return (
                              <button
                                key={asset.id}
                                type="button"
                                onClick={() =>
                                  toggleShotRef(activeScene.id, shot, asset.id)
                                }
                                className={cn(
                                  "flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition-colors",
                                  selected
                                    ? "bg-accent font-medium text-foreground ring-1 ring-primary/40"
                                    : "bg-card text-muted-foreground ring-1 ring-border/60",
                                )}
                              >
                                {asset.signed_url ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={asset.signed_url}
                                    alt={asset.label || asset.kind}
                                    className="size-4 rounded object-cover"
                                  />
                                ) : null}
                                <span className="max-w-24 truncate">
                                  {asset.label || asset.kind}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}
