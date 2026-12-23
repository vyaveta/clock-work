"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { GripVerticalIcon, Maximize2Icon, XIcon } from "lucide-react"
import { DismissableLayer } from "radix-ui/internal"
import { Button } from "@/components/ui/button"
import { useDraggable } from "@/features/media/components/use-draggable"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { useFocusTimer } from "./focus-timer"
import { keepPlan } from "./use-plan"
import { useToday } from "./use-today"
import {
  closeVideo,
  setVideoCorner,
  setVideoEnvironment,
  useVideoState,
} from "./video-session"

/**
 * The video box in the corner: where a video goes when it is minimised or its page is left while it plays. It stays
 * on screen while it plays, as YouTube requires, and can be dragged anywhere. For browser-only rendering.
 */
export function MiniVideo() {
  const state = useVideoState()
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const today = useToday()
  const { timer } = useFocusTimer()
  const pathname = usePathname()
  const params = useSearchParams()
  const { style, box, handle, dragging } = useDraggable("video-box", {
    right: 16,
    bottom: 88,
  })

  // The player outlives the pages, so what it needs from them is handed to it from here.
  useEffect(() => {
    setVideoEnvironment({
      today,
      timing: Boolean(timer?.startedAt),
      saved: (planId, video, plan) => {
        queryClient.setQueryData(
          trpc.learning.videos.queryKey({ planId }),
          (old) =>
            old?.map((item) =>
              item.topicId === video.topicId && item.videoId === video.videoId
                ? video
                : item
            )
        )
        if (plan) keepPlan(queryClient, trpc, plan)
      },
    })
  })

  const open = state.open
  const floating = open !== null && !state.docked

  const lesson = () => {
    if (!open) return "/campaigns/learning"
    const path = `/campaigns/learning/${open.planId}`
    const query = new URLSearchParams({
      topic: open.video.topicId,
      panel: "videos",
      video: open.video.videoId,
    })
    const tab = pathname === path ? params.get("tab") : null
    if (tab) query.set("tab", tab)
    return `${path}?${query}`
  }

  return (
    // A "branch" is not outside a dialog: using the box does not close the panel or dialog underneath.
    <DismissableLayer.Branch
      role="region"
      aria-label="Mini video player"
      data-pika="frame free"
      className={cn(
        "pointer-events-auto fixed z-60 w-89 max-w-[calc(100vw-1rem)] rounded-xl shadow-2xl",
        !floating && "hidden"
      )}
      style={style}
    >
      {/* The border is in here so that the size measured for dragging is the whole box. */}
      <div
        ref={box}
        className="overflow-hidden rounded-xl border bg-popover text-popover-foreground"
      >
        <div
          {...handle}
          aria-label="Move the mini player: drag, or use the arrow keys"
          className="flex cursor-grab touch-none items-center gap-1 py-1 pr-1 pl-2 select-none active:cursor-grabbing"
        >
          <GripVerticalIcon className="size-4 shrink-0 text-muted-foreground" />
          <p className="min-w-0 flex-1 truncate text-xs font-medium">
            {open?.video.title}
          </p>
          {/* These stay in the page while the box is hidden: a dialog decides whether a click was outside it after the
              click has run, and a button that had removed itself would count as outside and close the dialog. */}
          {/* A link, so the workflow editor can ask about unsaved changes first. */}
          <Button size="icon-xs" variant="ghost" asChild>
            <Link
              href={lesson()}
              aria-label="Open in the lesson"
              title="Open in the lesson"
            >
              <Maximize2Icon />
            </Link>
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Close the video"
            title="Close"
            onClick={closeVideo}
          >
            <XIcon />
          </Button>
        </div>
        {/* The player's frame is moved in here. Dragging over a frame would lose the pointer. */}
        <div
          ref={setVideoCorner}
          className={cn(
            "h-50 w-full bg-black",
            dragging && "pointer-events-none"
          )}
        />
        {state.problem && (
          <p className="p-2 text-xs text-destructive">{state.problem}</p>
        )}
      </div>
    </DismissableLayer.Branch>
  )
}
