"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowRightIcon,
  CheckIcon,
  Loader2Icon,
  MicIcon,
  PlayIcon,
  RefreshCwIcon,
  SaveIcon,
  SearchIcon,
  SparklesIcon,
  SquareIcon,
  Volume2Icon,
} from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  countSpokenWords,
  detectVoiceEmotion,
  filterVoicesByEmotionAndGender,
  getVoicePrimaryLanguage,
  getVoicesForSelectedLanguage,
  hasElevenLabsAudioTag,
  isPrimaryVoiceForLanguage,
  isStudioQualityVoice,
  sortVoicesForV3Preference,
  type ElevenLabsVoice,
} from "@/lib/ads/elevenlabs"
import type { AdSettings } from "@/lib/ads/schemas"
import type { AdSceneRow, AdShotWithUrls } from "@/lib/ads/types"
import { cn } from "@/lib/utils"

interface StepVoiceProps {
  settings: AdSettings
  scenes: Array<AdSceneRow & { shots: AdShotWithUrls[] }>
  saving: boolean
  savingShotId: string | null
  generatingFrames: boolean
  onSaveVoiceSettings: (patch: {
    voiceId: string
    voiceName: string
    voiceVolume: number
  }) => Promise<void>
  onSaveShotVoiceover: (shotId: string, voiceoverText: string) => Promise<void>
  onGenerateBoardAndVoiceovers: () => Promise<void>
  onGoToBoard: () => void
}

const GENDER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
] as const

const EMOTION_OPTIONS = [
  { value: "all", label: "Any tone" },
  { value: "professional", label: "Professional" },
  { value: "calm", label: "Calm" },
  { value: "friendly", label: "Warm / Friendly" },
  { value: "energetic", label: "Energetic" },
  { value: "serious", label: "Serious" },
  { value: "playful", label: "Playful" },
] as const

export function StepVoice({
  settings,
  scenes,
  saving,
  savingShotId,
  generatingFrames,
  onSaveVoiceSettings,
  onSaveShotVoiceover,
  onGenerateBoardAndVoiceovers,
  onGoToBoard,
}: StepVoiceProps) {
  const [voices, setVoices] = useState<ElevenLabsVoice[]>([])
  const [loadingVoices, setLoadingVoices] = useState(true)
  const [voicesError, setVoicesError] = useState<string | null>(null)

  const [selectedVoiceId, setSelectedVoiceId] = useState(settings.voiceId || "")
  const [selectedVoiceName, setSelectedVoiceName] = useState(
    settings.voiceName || "",
  )
  const [voiceVolume, setVoiceVolume] = useState(
    Number.isFinite(settings.voiceVolume) ? settings.voiceVolume : 100,
  )

  const [search, setSearch] = useState("")
  const [gender, setGender] = useState<string>("all")
  const [emotion, setEmotion] = useState<string>("all")
  const [languageFilter, setLanguageFilter] = useState<string>(
    settings.language || "ro",
  )

  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null)
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const objectUrlRef = useRef<string | null>(null)

  const [lineDrafts, setLineDrafts] = useState<Record<string, string>>({})

  const flatShots = useMemo(
    () =>
      scenes.flatMap((scene, sceneIdx) =>
        scene.shots.map((shot) => ({ scene, sceneIdx, shot })),
      ),
    [scenes],
  )

  const spokenShotsCount = flatShots.filter(
    ({ shot }) => (lineDrafts[shot.id] ?? shot.voiceover_text).trim().length > 0,
  ).length

  async function loadVoices() {
    setLoadingVoices(true)
    setVoicesError(null)
    try {
      const res = await fetch("/api/ads/voices")
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Failed to load ElevenLabs voices")
      }
      setVoices(sortVoicesForV3Preference((data.voices ?? []) as ElevenLabsVoice[]))
    } catch (err) {
      setVoicesError(
        err instanceof Error ? err.message : "Could not load ElevenLabs voices",
      )
    } finally {
      setLoadingVoices(false)
    }
  }

  useEffect(() => {
    void loadVoices()
    return () => {
      audioRef.current?.pause()
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    }
  }, [])

  const filteredVoices = useMemo(() => {
    const byLang = getVoicesForSelectedLanguage(voices, languageFilter)
    const byMeta = filterVoicesByEmotionAndGender(byLang, emotion, gender)
    const q = search.trim().toLowerCase()
    if (!q) return byMeta
    return byMeta.filter((v) => {
      const haystack = [
        v.name,
        v.description,
        v.labels?.accent,
        v.labels?.gender,
        v.labels?.use_case,
        getVoicePrimaryLanguage(v),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [voices, languageFilter, emotion, gender, search])

  function stopPreview() {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }
    setPlayingVoiceId(null)
  }

  async function handlePreviewVoice(voice: ElevenLabsVoice, useLiveV4: boolean) {
    if (playingVoiceId === voice.voice_id && !useLiveV4) {
      stopPreview()
      return
    }
    stopPreview()

    if (!useLiveV4 && voice.preview_url) {
      const audio = new Audio(voice.preview_url)
      audioRef.current = audio
      setPlayingVoiceId(voice.voice_id)
      audio.onended = () => setPlayingVoiceId(null)
      audio.onerror = () => {
        setPlayingVoiceId(null)
        toast.error("Could not play sample preview.")
      }
      await audio.play().catch(() => setPlayingVoiceId(null))
      return
    }

    setPreviewLoadingId(voice.voice_id)
    try {
      const firstSpoken = flatShots
        .map(({ shot }) => (lineDrafts[shot.id] ?? shot.voiceover_text).trim())
        .find(Boolean)
      const res = await fetch("/api/ads/voices/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceId: voice.voice_id,
          language: settings.language,
          creativeStyle: settings.creativeStyle,
          text: firstSpoken,
        }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || "Live preview failed")
      }
      const blob = await res.blob()
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
      const url = URL.createObjectURL(blob)
      objectUrlRef.current = url
      const audio = new Audio(url)
      audioRef.current = audio
      setPlayingVoiceId(voice.voice_id)
      audio.onended = () => setPlayingVoiceId(null)
      await audio.play()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Preview failed")
      setPlayingVoiceId(null)
    } finally {
      setPreviewLoadingId(null)
    }
  }

  async function persistDirtyChanges(): Promise<boolean> {
    if (spokenShotsCount > 0 && !selectedVoiceId) {
      toast.error("Select an ElevenLabs voice before continuing.")
      return false
    }

    if (
      selectedVoiceId !== settings.voiceId ||
      selectedVoiceName !== settings.voiceName ||
      voiceVolume !== settings.voiceVolume
    ) {
      await onSaveVoiceSettings({
        voiceId: selectedVoiceId,
        voiceName: selectedVoiceName,
        voiceVolume,
      })
    }

    const dirtyShots = flatShots.filter(({ shot }) => {
      const draft = lineDrafts[shot.id]
      return draft !== undefined && draft.trim() !== (shot.voiceover_text || "").trim()
    })

    for (const { shot } of dirtyShots) {
      await onSaveShotVoiceover(shot.id, lineDrafts[shot.id] ?? "")
    }
    return true
  }

  async function handleSaveOnly() {
    try {
      await persistDirtyChanges()
    } catch {
      // Errors toasted by handlers
    }
  }

  async function handleGenerateBoard() {
    try {
      const ok = await persistDirtyChanges()
      if (!ok) return
      await onGenerateBoardAndVoiceovers()
    } catch {
      // Errors toasted by handlers
    }
  }

  const busy = saving || generatingFrames || savingShotId !== null

  return (
    <div className="flex flex-col gap-4">
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight">
            Voiceover (ElevenLabs v4)
          </h2>
          <span className="rounded-md bg-secondary/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {spokenShotsCount} / {flatShots.length} shots with voice ·{" "}
            {settings.language.toUpperCase()}
          </span>
          {selectedVoiceName ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              <MicIcon className="size-3" />
              {selectedVoiceName}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void handleSaveOnly()}
          >
            <SaveIcon className="mr-1.5 size-3.5" />
            Save Voice
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              void (async () => {
                const ok = await persistDirtyChanges()
                if (ok) onGoToBoard()
              })()
            }}
          >
            Go to Board
            <ArrowRightIcon className="ml-1 size-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy || (spokenShotsCount > 0 && !selectedVoiceId)}
            onClick={() => void handleGenerateBoard()}
          >
            {generatingFrames ? (
              <>
                <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                Generating Board &amp; VO...
              </>
            ) : (
              <>
                <SparklesIcon className="mr-1.5 size-3.5" />
                Generate Board &amp; Voiceovers
              </>
            )}
          </Button>
        </div>
      </div>

      {voicesError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2 text-xs">
            <span>{voicesError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-6 px-2 text-[11px]"
              onClick={() => void loadVoices()}
            >
              <RefreshCwIcon className="mr-1 size-3" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: ElevenLabs Voice Picker */}
        <section className="flex flex-col gap-3 rounded-xl bg-card p-3.5 shadow-2xs ring-1 ring-border/60 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold">Select ElevenLabs Voice</h3>
              <p className="text-[11px] text-muted-foreground">
                Video clips stay foley-only. ElevenLabs v4 generates continuous
                voiceover per shot and sizes each shot to round(MP3 + 1s).
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={loadingVoices}
              onClick={() => void loadVoices()}
            >
              <RefreshCwIcon
                className={cn("size-3.5", loadingVoices && "animate-spin")}
              />
            </Button>
          </div>

          {/* Filters */}
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="relative sm:col-span-2">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search voice name or accent..."
                className="h-7 pl-8 text-xs"
              />
            </div>
            <select
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="h-7 rounded-md border-0 bg-secondary/70 px-2 text-xs outline-none ring-1 ring-border/60"
            >
              <option value={settings.language}>
                Ad lang ({settings.language.toUpperCase()})
              </option>
              <option value="all">All languages</option>
            </select>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="h-7 rounded-md border-0 bg-secondary/70 px-2 text-xs outline-none ring-1 ring-border/60"
            >
              {GENDER_OPTIONS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {EMOTION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setEmotion(opt.value)}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                    emotion === opt.value
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary/70 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <Volume2Icon className="size-3.5 text-muted-foreground" />
              <Label className="text-[11px] text-muted-foreground">
                VO Vol
              </Label>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={voiceVolume}
                onChange={(e) => setVoiceVolume(Number(e.target.value))}
                className="h-1 w-20 accent-primary"
              />
              <span className="w-8 font-mono text-[10px] text-muted-foreground">
                {voiceVolume}%
              </span>
            </div>
          </div>

          {/* Voice list */}
          <div className="flex max-h-[calc(100vh-22rem)] flex-col gap-1.5 overflow-y-auto pr-1">
            {loadingVoices ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" />
                Loading ElevenLabs voices...
              </div>
            ) : filteredVoices.length === 0 ? (
              <p className="py-10 text-center text-xs text-muted-foreground">
                No voices match your filters. Try switching to All languages.
              </p>
            ) : (
              filteredVoices.map((voice) => {
                const isSelected = selectedVoiceId === voice.voice_id
                const isPlaying = playingVoiceId === voice.voice_id
                const isLoadingLive = previewLoadingId === voice.voice_id
                const isNative = isPrimaryVoiceForLanguage(
                  voice,
                  settings.language,
                )
                const isStudio = isStudioQualityVoice(voice)
                const tone = detectVoiceEmotion(voice)
                return (
                  <div
                    key={voice.voice_id}
                    onClick={() => {
                      setSelectedVoiceId(voice.voice_id)
                      setSelectedVoiceName(voice.name)
                    }}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-lg p-2.5 transition-all",
                      isSelected
                        ? "bg-primary/8 ring-1 ring-primary"
                        : "bg-muted/35 hover:bg-muted/65",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold">
                          {voice.name}
                        </span>
                        {isSelected ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                            <CheckIcon className="size-2.5" />
                            Selected
                          </span>
                        ) : null}
                        {isNative ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                            Native {settings.language.toUpperCase()}
                          </span>
                        ) : null}
                        {isStudio ? (
                          <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            Studio
                          </span>
                        ) : null}
                        {voice.labels?.gender ? (
                          <span className="text-[10px] capitalize text-muted-foreground">
                            {voice.labels.gender}
                          </span>
                        ) : null}
                        {tone ? (
                          <span className="text-[10px] capitalize text-muted-foreground">
                            · {tone}
                          </span>
                        ) : null}
                      </div>
                      {voice.description ? (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                          {voice.description}
                        </p>
                      ) : null}
                    </div>
                    <div
                      className="flex shrink-0 items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {voice.preview_url ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px]"
                          title="Play ElevenLabs sample"
                          onClick={() => void handlePreviewVoice(voice, false)}
                        >
                          {isPlaying && !isLoadingLive ? (
                            <SquareIcon className="size-3" />
                          ) : (
                            <PlayIcon className="size-3" />
                          )}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="h-7 px-2 text-[11px]"
                        disabled={isLoadingLive}
                        title={`Test first ad line in ${settings.language.toUpperCase()} with eleven_v4`}
                        onClick={() => void handlePreviewVoice(voice, true)}
                      >
                        {isLoadingLive ? (
                          <Loader2Icon className="size-3 animate-spin" />
                        ) : (
                          "Test v4"
                        )}
                      </Button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </section>

        {/* Right: Editable per-shot voiceover script with [audio tags] */}
        <section className="flex flex-col gap-3 rounded-xl bg-card p-3.5 shadow-2xs ring-1 ring-border/60 lg:col-span-6">
          <div>
            <h3 className="text-xs font-semibold">
              Voiceover Lines per Shot (with ElevenLabs Audio Tags)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Use English bracket cues like <code>[warmly]</code>,{" "}
              <code>[curious]</code>, <code>[reassuring]</code>. Leave empty for
              pure foley shots. Generated MP3s are chained via neighbor context
              and automatically set each shot&apos;s duration to{" "}
              <code>round(mp3 + 1s)</code>.
            </p>
          </div>

          <div className="flex max-h-[calc(100vh-20rem)] flex-col gap-2.5 overflow-y-auto pr-1">
            {flatShots.map(({ scene, sceneIdx, shot }) => {
              const value = lineDrafts[shot.id] ?? shot.voiceover_text ?? ""
              const words = countSpokenWords(value)
              const hasTag = hasElevenLabsAudioTag(value)
              const isDirty =
                lineDrafts[shot.id] !== undefined &&
                lineDrafts[shot.id].trim() !== (shot.voiceover_text || "").trim()
              return (
                <div
                  key={shot.id}
                  className="flex flex-col gap-1.5 rounded-lg bg-muted/35 p-2.5 ring-1 ring-border/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold">
                        S{sceneIdx + 1} · Shot {shot.order_index + 1}
                      </span>
                      <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                        {scene.role}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {shot.duration_sec}s
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {value.trim() ? (
                        <>
                          <span className="text-[10px] text-muted-foreground">
                            {words} {words === 1 ? "word" : "words"}
                          </span>
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 text-[10px] font-medium",
                              hasTag
                                ? "bg-emerald-500/15 text-emerald-700"
                                : "bg-amber-500/15 text-amber-700",
                            )}
                          >
                            {hasTag ? "Tag OK" : "No [tag]"}
                          </span>
                        </>
                      ) : (
                        <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          Foley only (silent VO)
                        </span>
                      )}
                      {isDirty ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-6 px-2 text-[10px]"
                          disabled={savingShotId === shot.id}
                          onClick={() =>
                            void onSaveShotVoiceover(shot.id, value)
                          }
                        >
                          Save
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <Textarea
                    rows={2}
                    className="min-h-0 resize-none bg-card text-xs leading-relaxed"
                    placeholder="[warmly] Spoken voiceover line... (leave blank for foley-only shot)"
                    value={value}
                    onChange={(e) =>
                      setLineDrafts((prev) => ({
                        ...prev,
                        [shot.id]: e.target.value,
                      }))
                    }
                  />
                  {shot.voiceover_url ? (
                    <div className="flex items-center gap-2 pt-0.5">
                      <audio
                        controls
                        preload="none"
                        src={shot.voiceover_url}
                        className="h-7 flex-1"
                      />
                      {shot.voiceover_duration_sec != null ? (
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          {Number(shot.voiceover_duration_sec).toFixed(1)}s MP3
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
