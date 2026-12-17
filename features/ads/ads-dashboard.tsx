"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRightIcon,
  FilmIcon,
  GlobeIcon,
  Loader2Icon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { AdProjectStatus } from "@/lib/ads/constants"
import type { AdSettings, BrandBrief } from "@/lib/ads/schemas"

interface ProjectListItem {
  id: string
  title: string
  source_url: string | null
  status: AdProjectStatus
  brand_brief: Partial<BrandBrief> | null
  settings: Partial<AdSettings> | null
  final_video_path: string | null
  created_at: string
  updated_at: string
}

const STATUS_STYLE: Record<AdProjectStatus, { dot: string; text: string }> = {
  draft: { dot: "bg-slate-400", text: "text-slate-600" },
  extracted: { dot: "bg-sky-500", text: "text-sky-700" },
  scripting: { dot: "bg-amber-500", text: "text-amber-700" },
  scripted: { dot: "bg-indigo-500", text: "text-indigo-700" },
  storyboarding: { dot: "bg-amber-500", text: "text-amber-700" },
  animating: { dot: "bg-violet-500", text: "text-violet-700" },
  rendering: { dot: "bg-cyan-500", text: "text-cyan-700" },
  completed: { dot: "bg-emerald-500", text: "text-emerald-700" },
  failed: { dot: "bg-rose-500", text: "text-rose-700" },
}

export function AdsDashboard() {
  const router = useRouter()
  const [projects, setProjects] = useState<ProjectListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [sourceUrl, setSourceUrl] = useState("")
  const [title, setTitle] = useState("")

  useEffect(() => {
    let cancelled = false
    async function run() {
      try {
        const res = await fetch("/api/ads/projects")
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Failed to load campaigns")
        if (!cancelled) setProjects(data.projects ?? [])
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err instanceof Error ? err.message : "Failed to load campaigns",
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [])

  async function handleCreate(e: React.FormEvent, skipUrl = false) {
    e.preventDefault()
    if (!skipUrl && !sourceUrl.trim()) {
      toast.error("Paste a product or service URL, or start manually.")
      return
    }

    setCreating(true)
    try {
      const res = await fetch("/api/ads/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceUrl: skipUrl ? "" : sourceUrl.trim(),
          title: title.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Could not create campaign")

      if (Array.isArray(data.warnings)) {
        for (const warning of data.warnings) {
          toast.warning(warning)
        }
      }

      toast.success(
        skipUrl
          ? "Blank campaign created."
          : "Brand and product data extracted.",
      )
      router.push(`/ads/${data.projectId}`)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create campaign",
      )
    } finally {
      setCreating(false)
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/ads/projects/${id}`, { method: "DELETE" })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "Delete failed")
      }
      setProjects((prev) => prev.filter((p) => p.id !== id))
      toast.success("Campaign deleted.")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed")
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">Ad Studio</h1>
        <span className="text-xs text-muted-foreground">
          {projects.length} {projects.length === 1 ? "campaign" : "campaigns"}
        </span>
      </div>

      {/* Compact inline creation bar */}
      <form
        onSubmit={(e) => void handleCreate(e, false)}
        className="flex flex-col gap-2.5 rounded-xl bg-card p-3 shadow-xs ring-1 ring-border/60 md:flex-row md:items-center"
      >
        <div className="relative flex-1">
          <GlobeIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="ad-source-url"
            type="url"
            aria-label="Product or Service URL"
            placeholder="Paste product or service URL to auto-extract brand & photos..."
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            disabled={creating}
            className="h-9 border-0 bg-muted/50 pl-9 text-sm shadow-none focus-visible:bg-card focus-visible:ring-1"
          />
        </div>
        <Input
          id="ad-title"
          aria-label="Campaign name"
          placeholder="Name (optional)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={creating}
          className="h-9 border-0 bg-muted/50 text-sm shadow-none focus-visible:bg-card focus-visible:ring-1 md:w-44"
        />
        <div className="flex items-center gap-1.5">
          <Button type="submit" size="sm" disabled={creating} className="h-9 px-4">
            {creating ? (
              <>
                <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                Extracting...
              </>
            ) : (
              <>
                <PlusIcon className="mr-1.5 size-3.5" />
                New Campaign
              </>
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={creating}
            onClick={(e) => void handleCreate(e, true)}
            className="h-9 text-xs text-muted-foreground hover:text-foreground"
          >
            Start blank
          </Button>
        </div>
      </form>

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-xs text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" />
          Loading campaigns...
        </div>
      ) : projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl bg-card/60 py-14 text-center ring-1 ring-border/50">
          <FilmIcon className="mb-2.5 size-7 text-muted-foreground/70" />
          <p className="text-sm font-medium">No campaigns yet</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Paste a link above or start blank to create your first video ad.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => {
            const st = STATUS_STYLE[project.status] ?? STATUS_STYLE.draft
            return (
              <div
                key={project.id}
                className="group flex flex-col justify-between rounded-xl bg-card p-3.5 shadow-2xs ring-1 ring-border/60 transition-all hover:shadow-sm hover:ring-primary/35"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/ads/${project.id}`}
                    className="min-w-0 flex-1"
                  >
                    <p className="truncate text-sm font-semibold tracking-tight group-hover:text-primary">
                      {project.title || "Untitled Ad"}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {project.brand_brief?.brandName ||
                        project.source_url ||
                        "Manual brief"}
                    </p>
                  </Link>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted/70 px-2 py-0.5 text-[11px] font-medium capitalize ${st.text}`}
                  >
                    <span className={`size-1.5 rounded-full ${st.dot}`} />
                    {project.status}
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <span>{project.settings?.aspectRatio || "9:16"}</span>
                    <span className="opacity-40">·</span>
                    <span>~{project.settings?.targetDurationSec || 20}s</span>
                    <span className="opacity-40">·</span>
                    <span>
                      {(project.settings?.language || "ro").toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Delete campaign"
                      onClick={() => void handleDelete(project.id)}
                      className="rounded-md p-1.5 text-muted-foreground/70 opacity-0 transition-all hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 focus:opacity-100"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                    <Link
                      href={`/ads/${project.id}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-secondary/70 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                    >
                      Open
                      <ArrowRightIcon className="size-3" />
                    </Link>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
