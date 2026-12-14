"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { FilmIcon, LayoutGridIcon, SparklesIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function AdsSidebar() {
  const pathname = usePathname()
  const onAds = pathname.startsWith("/ads")

  return (
    <aside className="hidden w-44 shrink-0 flex-col border-r border-border/70 bg-secondary/55 md:flex">
      <div className="flex items-center gap-2 px-3.5 py-3.5">
        <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
          <SparklesIcon className="size-3.5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight">
            Ad Studio
          </p>
        </div>
      </div>
      <nav className="flex flex-col gap-0.5 px-2">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-card/70 hover:text-foreground"
        >
          <LayoutGridIcon className="size-3.5" />
          Modules
        </Link>
        <Link
          href="/ads"
          className={cn(
            "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
            onAds
              ? "bg-card text-foreground shadow-2xs"
              : "text-muted-foreground hover:bg-card/70 hover:text-foreground",
          )}
        >
          <FilmIcon className="size-3.5 text-primary" />
          Campaigns
        </Link>
      </nav>
    </aside>
  )
}
