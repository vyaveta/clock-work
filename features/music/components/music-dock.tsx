"use client"

import { useState } from "react"
import { usePathname } from "next/navigation"
import {
  ChevronDownIcon,
  GripVerticalIcon,
  HeadphonesIcon,
  PauseIcon,
  PlayIcon,
  SkipForwardIcon,
  XIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { useFocusTimer } from "@/features/learning/components/focus-timer"
import { useDraggable } from "@/features/media/components/use-draggable"
import { cn } from "@/lib/utils"
import { MusicPanel } from "./music-panel"
import { skip, stopMusic, toggleMusic, useMusic } from "./music-player"

const SEEN = "music-seen"
const CORNER = { right: 16, bottom: 16 }

/** The workflow editor has a header of its own, full of buttons. */
const EDITOR = /^\/workflows\/./

/**
 * Where it sits until it is dragged: in the bar at the top, beside Pika, where the header keeps room for it. The editor
 * has none there, so it goes beside the button that adds a step. A phone's header has no room either, so there it is at
 * the edge, above where a page has a field to write in or buttons that stay. The player with a track is wider, and needs
 * a wide screen for the top; otherwise it stays in the bottom corner.
 */
function startPlace(width: number, player: boolean, editor: boolean) {
  if (width < (player ? 1152 : 640) && (player || !editor))
    return player ? CORNER : { right: 8, bottom: 96 }
  if (editor) return { right: 64, top: 70 }
  // The bar's own buttons grow with the text size.
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  return { right: Math.round(15 * rem), top: 7 }
}

/**
 * The music. It is offered at the top right of every page, and once something is chosen it plays on while the pages
 * change, until closed. It can be dragged anywhere, and stays there. For browser-only rendering.
 */
export function MusicDock() {
  const music = useMusic()
  const pathname = usePathname()
  const { timer } = useFocusTimer()
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN) === "yes")
  const editor = EDITOR.test(pathname)
  // The focus timer's own pill sits in the same corner on its plan's page.
  const pill = timer && pathname === `/campaigns/learning/${timer.planId}`
  // Where a file is talked about, the next question is typed down there.
  const talk = /^\/campaigns\/learning\/files\/./.test(pathname)
  const track = music.index >= 0 ? music.queue[music.index] : undefined
  const { style, box, handle } = useDraggable(
    "music-place",
    (width) => startPlace(width, track !== undefined && !open, editor),
    pill || talk ? 100 : 0
  )

  const show = () => {
    setOpen(true)
    setSeen(true)
    localStorage.setItem(SEEN, "yes")
  }

  return (
    <div ref={box} data-pika="frame free" className="fixed z-40" style={style}>
      {open ? (
        <div
          role="region"
          aria-label="Focus music"
          className="w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl"
        >
          <div
            {...handle}
            aria-label="Move the music player: drag, or use the arrow keys"
            className="flex cursor-grab touch-none items-center gap-2 border-b py-1.5 pr-2 pl-3 select-none active:cursor-grabbing"
          >
            <HeadphonesIcon className="size-4 text-primary" />
            <p className="flex-1 text-sm font-semibold">Focus music</p>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Make the music player smaller"
              onClick={() => setOpen(false)}
            >
              <ChevronDownIcon />
            </Button>
          </div>
          <div className="max-h-[calc(100vh-7rem)] overflow-y-auto">
            <MusicPanel music={music} />
          </div>
        </div>
      ) : track ? (
        <div className="flex items-center gap-0.5 rounded-full border bg-popover py-1 pr-1 pl-1 text-popover-foreground shadow-lg">
          <div
            {...handle}
            aria-label="Move the music player: drag, or use the arrow keys"
            className="cursor-grab touch-none rounded-full p-1 active:cursor-grabbing"
          >
            <GripVerticalIcon className="size-4 text-muted-foreground" />
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={music.playing ? "Pause the music" : "Play the music"}
            onClick={toggleMusic}
          >
            {music.playing ? <PauseIcon /> : <PlayIcon />}
          </Button>
          <button
            type="button"
            onClick={show}
            title="Open the music player"
            className="w-36 min-w-0 px-1 text-left"
          >
            <span className="block truncate text-xs font-medium">
              {track.title}
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {track.artist}
            </span>
          </button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Next track"
            onClick={() => skip(1)}
          >
            <SkipForwardIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Close the music"
            onClick={stopMusic}
          >
            <XIcon />
          </Button>
        </div>
      ) : (
        <button
          type="button"
          {...handle}
          onClick={show}
          title="Open the music player, or drag to move it"
          className={cn(
            "flex cursor-grab touch-none items-center gap-2 rounded-full border bg-popover py-2.5 pr-4 pl-3.5 text-sm font-medium text-popover-foreground shadow-lg transition-colors select-none hover:border-primary/60 active:cursor-grabbing",
            !seen && "border-primary/60 ring-4 ring-primary/20",
            "max-lg:px-3"
          )}
        >
          <HeadphonesIcon className="size-4 text-primary" />
          <span className={"max-lg:sr-only"}>Focus music</span>
          {!seen && (
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inline-flex size-full rounded-full bg-primary opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2 rounded-full bg-primary" />
            </span>
          )}
        </button>
      )}
    </div>
  )
}
