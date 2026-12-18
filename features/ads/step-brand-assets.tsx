"use client"

import { useRef, useState } from "react"
import {
  ArrowRightIcon,
  CheckIcon,
  ImagePlusIcon,
  Loader2Icon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  AD_ASSET_KIND_LABELS,
  AD_ASSET_KINDS,
  type AdAssetKind,
} from "@/lib/ads/constants"
import type { BrandBrief } from "@/lib/ads/schemas"
import type { AdAssetWithUrl } from "@/lib/ads/types"
import { selectClassName } from "@/lib/organizer/tasks"
import { cn } from "@/lib/utils"

interface StepBrandAssetsProps {
  projectId: string
  title: string
  brandBrief: BrandBrief
  assets: AdAssetWithUrl[]
  saving: boolean
  onSave: (payload: {
    title: string
    brandBrief: BrandBrief
    assetUpdates: Array<{
      id: string
      kind: AdAssetKind
      label: string
      isSelected: boolean
    }>
  }) => Promise<void>
  onAssetsChanged: () => Promise<void>
  onNext: () => void
}

export function StepBrandAssets({
  projectId,
  title: initialTitle,
  brandBrief: initialBrief,
  assets: allAssets,
  saving,
  onSave,
  onAssetsChanged,
  onNext,
}: StepBrandAssetsProps) {
  const visibleAssets = allAssets.filter((a) => a.kind !== "character_sheet")
  const avatarAssets = allAssets.filter((a) => a.kind === "character_sheet")

  const [title, setTitle] = useState(initialTitle)
  const [brief, setBrief] = useState<BrandBrief>(initialBrief)
  const [newBenefit, setNewBenefit] = useState("")
  const [uploading, setUploading] = useState(false)
  const [uploadKind, setUploadKind] = useState<AdAssetKind>("product_packshot")
  const [assetEdits, setAssetEdits] = useState<
    Record<string, { kind: AdAssetKind; label: string; isSelected: boolean }>
  >(() =>
    Object.fromEntries(
      allAssets.map((a) => [
        a.id,
        { kind: a.kind, label: a.label, isSelected: a.is_selected },
      ]),
    ),
  )

  const fileInputRef = useRef<HTMLInputElement>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  function getAssetState(asset: AdAssetWithUrl) {
    return (
      assetEdits[asset.id] ?? {
        kind: asset.kind,
        label: asset.label,
        isSelected: asset.is_selected,
      }
    )
  }

  function patchAssetLocal(
    asset: AdAssetWithUrl,
    patch: Partial<{ kind: AdAssetKind; label: string; isSelected: boolean }>,
  ) {
    const current = getAssetState(asset)
    setAssetEdits((prev) => ({
      ...prev,
      [asset.id]: { ...current, ...patch },
    }))
  }

  function addBenefit() {
    const trimmed = newBenefit.trim()
    if (!trimmed) return
    if (brief.keyBenefits.length >= 6) {
      toast.error("Maximum 6 key benefits.")
      return
    }
    setBrief((prev) => ({
      ...prev,
      keyBenefits: [...prev.keyBenefits, trimmed],
    }))
    setNewBenefit("")
  }

  function removeBenefit(idx: number) {
    setBrief((prev) => ({
      ...prev,
      keyBenefits: prev.keyBenefits.filter((_, i) => i !== idx),
    }))
  }

  async function uploadFiles(files: File[], kind: AdAssetKind) {
    if (files.length === 0) return
    setUploading(true)
    try {
      for (const file of files) {
        const form = new FormData()
        form.append("file", file)
        form.append("kind", kind)
        form.append("label", file.name.replace(/\.[^.]+$/, ""))
        const res = await fetch(`/api/ads/projects/${projectId}/assets`, {
          method: "POST",
          body: form,
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Upload failed")
      }
      toast.success(
        kind === "character_sheet"
          ? "Avatar saved. The ad uses this exact photo."
          : `Uploaded ${files.length} image(s).`,
      )
      await onAssetsChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploading(false)
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ""
    await uploadFiles(files, uploadKind)
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ""
    await uploadFiles(files, "character_sheet")
  }

  async function handleDeleteAsset(assetId: string) {
    try {
      const res = await fetch(
        `/api/ads/projects/${projectId}/assets?assetId=${encodeURIComponent(assetId)}`,
        { method: "DELETE" },
      )
      if (!res.ok) throw new Error("Failed to remove image")
      await onAssetsChanged()
      toast.success("Image removed.")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove image")
    }
  }

  async function handleSave(advance: boolean) {
    const assetUpdates = allAssets.map((a) => ({
      id: a.id,
      ...getAssetState(a),
    }))
    await onSave({ title, brandBrief: brief, assetUpdates })
    if (advance) onNext()
  }

  const selectedCount = visibleAssets.filter(
    (a) => getAssetState(a).isSelected,
  ).length

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Compact Brand Brief */}
        <section className="flex flex-col gap-3.5 rounded-xl bg-card p-4 shadow-2xs ring-1 ring-border/60 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-tight">
              Brand &amp; Offer
            </h2>
            <div className="flex rounded-lg bg-secondary/80 p-0.5 text-xs">
              {(["product", "service"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() =>
                    setBrief((p) => ({ ...p, offeringType: type }))
                  }
                  className={cn(
                    "rounded-md px-2.5 py-0.5 font-medium capitalize transition-colors",
                    brief.offeringType === type
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="brief-campaign-title"
                className="text-[11px] text-muted-foreground"
              >
                Campaign
              </Label>
              <Input
                id="brief-campaign-title"
                className="h-8 text-xs"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="brief-brand"
                className="text-[11px] text-muted-foreground"
              >
                Brand
              </Label>
              <Input
                id="brief-brand"
                className="h-8 text-xs"
                value={brief.brandName}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, brandName: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="brief-product"
                className="text-[11px] text-muted-foreground"
              >
                Product / Service
              </Label>
              <Input
                id="brief-product"
                className="h-8 text-xs"
                value={brief.productName}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, productName: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="brief-category"
                className="text-[11px] text-muted-foreground"
              >
                Category
              </Label>
              <Input
                id="brief-category"
                className="h-8 text-xs"
                placeholder="Skincare, Coffee..."
                value={brief.category}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, category: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="brief-price"
                className="text-[11px] text-muted-foreground"
              >
                Price (optional)
              </Label>
              <Input
                id="brief-price"
                className="h-8 text-xs"
                placeholder="Optional"
                value={brief.priceText}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, priceText: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="brief-website"
                className="text-[11px] text-muted-foreground"
              >
                Website
              </Label>
              <Input
                id="brief-website"
                className="h-8 text-xs"
                placeholder="brand.com"
                value={brief.websiteDisplay}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, websiteDisplay: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <Label
              htmlFor="brief-summary"
              className="text-[11px] text-muted-foreground"
            >
              Summary
            </Label>
            <Textarea
              id="brief-summary"
              rows={2}
              className="min-h-0 resize-none text-xs"
              value={brief.summary}
              onChange={(e) =>
                setBrief((p) => ({ ...p, summary: e.target.value }))
              }
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="brief-audience"
                className="text-[11px] text-muted-foreground"
              >
                Audience
              </Label>
              <Input
                id="brief-audience"
                className="h-8 text-xs"
                value={brief.targetAudience}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, targetAudience: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="brief-tone"
                className="text-[11px] text-muted-foreground"
              >
                Tone
              </Label>
              <Input
                id="brief-tone"
                className="h-8 text-xs"
                placeholder="Warm, modern, bold..."
                value={brief.brandTone}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, brandTone: e.target.value }))
                }
              />
            </div>
          </div>

          {/* Colors + Key Benefits compact row */}
          <div className="grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-12">
            <div className="flex flex-col gap-1.5 sm:col-span-5">
              <Label className="text-[11px] text-muted-foreground">
                Brand Palette
              </Label>
              <div className="flex items-center gap-2">
                <label className="flex flex-1 items-center gap-1.5 rounded-lg bg-muted/50 px-2 py-1">
                  <input
                    id="brief-primary-color"
                    type="color"
                    className="size-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    value={brief.primaryColor}
                    onChange={(e) =>
                      setBrief((p) => ({ ...p, primaryColor: e.target.value }))
                    }
                  />
                  <input
                    type="text"
                    aria-label="Primary color hex"
                    className="w-full bg-transparent! font-mono text-xs outline-none"
                    value={brief.primaryColor}
                    onChange={(e) =>
                      setBrief((p) => ({ ...p, primaryColor: e.target.value }))
                    }
                  />
                </label>
                <label className="flex flex-1 items-center gap-1.5 rounded-lg bg-muted/50 px-2 py-1">
                  <input
                    id="brief-accent-color"
                    type="color"
                    className="size-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    value={brief.accentColor}
                    onChange={(e) =>
                      setBrief((p) => ({ ...p, accentColor: e.target.value }))
                    }
                  />
                  <input
                    type="text"
                    aria-label="Accent color hex"
                    className="w-full bg-transparent! font-mono text-xs outline-none"
                    value={brief.accentColor}
                    onChange={(e) =>
                      setBrief((p) => ({ ...p, accentColor: e.target.value }))
                    }
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 sm:col-span-7">
              <Label className="text-[11px] text-muted-foreground">
                Key Benefits ({brief.keyBenefits.length}/6)
              </Label>
              <div className="flex flex-wrap gap-1">
                {brief.keyBenefits.map((benefit, idx) => (
                  <span
                    key={`${benefit}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-md bg-secondary/90 px-2 py-0.5 text-[11px] font-medium"
                  >
                    {benefit}
                    <button
                      type="button"
                      aria-label="Remove benefit"
                      onClick={() => removeBenefit(idx)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="size-2.5" />
                    </button>
                  </span>
                ))}
              </div>
              {brief.keyBenefits.length < 6 ? (
                <div className="flex gap-1.5">
                  <Input
                    className="h-7 text-xs"
                    placeholder="Add benefit + Enter..."
                    value={newBenefit}
                    onChange={(e) => setNewBenefit(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addBenefit()
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-2 text-xs"
                    onClick={addBenefit}
                  >
                    <PlusIcon className="size-3" />
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {/* Right: Visual Assets Panel */}
        <section className="flex flex-col gap-3 rounded-xl bg-card p-4 shadow-2xs ring-1 ring-border/60 lg:col-span-5">
          <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold tracking-tight">Avatar</h2>
                <p className="text-[11px] text-muted-foreground">
                  Your photo is the face. It is not redrawn.
                </p>
              </div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => void handleAvatarUpload(e)}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={uploading}
                onClick={() => avatarInputRef.current?.click()}
              >
                {uploading ? (
                  <Loader2Icon className="mr-1 size-3 animate-spin" />
                ) : (
                  <ImagePlusIcon className="mr-1 size-3" />
                )}
                Upload avatar
              </Button>
            </div>
            {avatarAssets.length > 0 ? (
              <div className="flex gap-2 overflow-x-auto">
                {avatarAssets.map((asset) => {
                  const state = getAssetState(asset)
                  return (
                    <div key={asset.id} className="group relative size-16 shrink-0">
                      {asset.signed_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={asset.signed_url}
                          alt={state.label || "Avatar"}
                          className={cn(
                            "size-16 rounded-md object-cover",
                            state.isSelected ? "ring-2 ring-primary" : "opacity-50",
                          )}
                          onClick={() =>
                            patchAssetLocal(asset, {
                              isSelected: !state.isSelected,
                            })
                          }
                        />
                      ) : null}
                      <button
                        type="button"
                        aria-label="Remove avatar"
                        onClick={() => void handleDeleteAsset(asset.id)}
                        className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-card/90 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100"
                      >
                        <Trash2Icon className="size-2.5" />
                      </button>
                    </div>
                  )
                })}
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">
                Product &amp; Logo Assets
              </h2>
              <p className="text-[11px] text-muted-foreground">
                {selectedCount} active · Logo is overlaid unaltered
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Upload image role"
                className={`${selectClassName} h-7 w-32 text-[11px]`}
                value={uploadKind}
                onChange={(e) => setUploadKind(e.target.value as AdAssetKind)}
              >
                {AD_ASSET_KINDS.filter((k) => k !== "character_sheet").map(
                  (kind) => (
                    <option key={kind} value={kind}>
                      {AD_ASSET_KIND_LABELS[kind]}
                    </option>
                  ),
                )}
              </select>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => void handleFileUpload(e)}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? (
                  <Loader2Icon className="mr-1 size-3 animate-spin" />
                ) : (
                  <ImagePlusIcon className="mr-1 size-3" />
                )}
                Upload
              </Button>
            </div>
          </div>

          {visibleAssets.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg bg-muted/40 py-10 text-center">
              <ImagePlusIcon className="mb-2 size-6 text-muted-foreground/60" />
              <p className="text-xs font-medium">No assets uploaded</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Add product angles &amp; brand logo.
              </p>
            </div>
          ) : (
            <div className="grid max-h-[430px] grid-cols-2 gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-3">
              {visibleAssets.map((asset) => {
                const state = getAssetState(asset)
                return (
                  <div
                    key={asset.id}
                    className={cn(
                      "group flex flex-col gap-1.5 rounded-lg p-1.5 transition-all",
                      state.isSelected
                        ? "bg-accent/45 ring-1 ring-primary/45"
                        : "bg-muted/40 opacity-60 hover:opacity-85",
                    )}
                  >
                    <div className="relative aspect-square overflow-hidden rounded-md bg-[var(--studio-stage)]">
                      {asset.signed_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={asset.signed_url}
                          alt={state.label || asset.kind}
                          className="h-full w-full cursor-pointer object-contain p-1"
                          onClick={() =>
                            patchAssetLocal(asset, {
                              isSelected: !state.isSelected,
                            })
                          }
                        />
                      ) : null}
                      <button
                        type="button"
                        aria-label={state.isSelected ? "Exclude" : "Include"}
                        onClick={() =>
                          patchAssetLocal(asset, {
                            isSelected: !state.isSelected,
                          })
                        }
                        className={cn(
                          "absolute left-1.5 top-1.5 flex size-5 items-center justify-center rounded-full shadow-xs transition-colors",
                          state.isSelected
                            ? "bg-primary text-primary-foreground"
                            : "bg-card/90 text-muted-foreground",
                        )}
                      >
                        <CheckIcon className="size-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete image"
                        onClick={() => void handleDeleteAsset(asset.id)}
                        className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-card/90 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                      >
                        <Trash2Icon className="size-3" />
                      </button>
                    </div>
                    <select
                      aria-label="Asset role"
                      className="h-6 w-full rounded border-0 bg-card px-1.5 text-[11px] outline-none ring-1 ring-border/60"
                      value={state.kind}
                      onChange={(e) =>
                        patchAssetLocal(asset, {
                          kind: e.target.value as AdAssetKind,
                        })
                      }
                    >
                      {AD_ASSET_KINDS.filter((k) => k !== "character_sheet").map(
                        (kind) => (
                          <option key={kind} value={kind}>
                            {AD_ASSET_KIND_LABELS[kind]}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* Compact action bar */}
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={saving}
          onClick={() => void handleSave(false)}
        >
          Save
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={saving}
          onClick={() => void handleSave(true)}
        >
          {saving ? (
            <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
          ) : null}
          Continue to Style
          <ArrowRightIcon className="ml-1.5 size-3.5" />
        </Button>
      </div>
    </div>
  )
}
