import type { AdLogoPosition } from "@/lib/ads/constants"
import { cn } from "@/lib/utils"

export function ExactLogoOverlay({
  src,
  position,
}: {
  src: string | null
  position: AdLogoPosition
}) {
  if (!src || position === "none") return null

  return (
    // The file is placed on top. It is never redrawn by the image or video model.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={cn(
        "pointer-events-none absolute z-10 w-[18%] max-w-24 object-contain drop-shadow-sm",
        position === "top-left" && "left-[6%] top-[8%]",
        position === "bottom-right" && "bottom-[8%] right-[6%]",
        position === "top-right" && "right-[6%] top-[8%]",
      )}
    />
  )
}
