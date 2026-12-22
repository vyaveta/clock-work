import { thumbnailUrl } from "@/features/youtube/config"
import { cn } from "@/lib/utils"

/** A video's picture, with how much of it has been watched along the bottom. */
export function VideoThumb({
  videoId,
  percent = 0,
  className,
}: {
  videoId: string
  percent?: number
  className?: string
}) {
  return (
    <span
      className={cn(
        "relative block aspect-video w-28 shrink-0 overflow-hidden rounded-md bg-muted",
        className
      )}
    >
      {/* YouTube's own picture, already the right size. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbnailUrl(videoId)}
        alt=""
        loading="lazy"
        className="size-full object-cover"
      />
      {percent > 0 && (
        <span className="absolute inset-x-0 bottom-0 h-1 bg-black/60">
          <span
            className="block h-full bg-primary"
            style={{ width: `${percent}%` }}
          />
        </span>
      )}
    </span>
  )
}
