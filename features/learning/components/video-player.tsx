"use client"

import { useLayoutEffect, useRef } from "react"
import {
  ExternalLinkIcon,
  PictureInPicture2Icon,
  PlayIcon,
  RepeatIcon,
  XIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { thumbnailUrl, watchUrl } from "@/features/youtube/config"
import { timecode } from "../lib/video"
import type { TopicVideo } from "../types"
import {
  leavePage,
  minimiseVideo,
  playInPage,
  seekVideo,
  setVideoLoop,
  setVideoSpeed,
  showInPage,
  useVideoState,
  videoKey,
  videoTime,
} from "./video-session"

/** Slower than normal is what practising an instrument or a language needs. */
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5]

/**
 * Where a saved video is watched on the page. The player itself belongs to the app (video-session.ts), so it can
 * carry on in a corner when this goes away. This gives it a place and its controls.
 */
export function VideoPlayer({
  planId,
  video,
  picked,
  onPlayHere,
  onMinimise,
}: {
  planId: string
  video: TopicVideo
  /** It was chosen, not just the one offered first: it may take over from a video playing in the corner. */
  picked: boolean
  onPlayHere: () => void
  /** Called after the video has gone to the corner. */
  onMinimise: () => void
}) {
  const state = useVideoState()
  const area = useRef<HTMLDivElement>(null)
  const key = videoKey(planId, video)
  const latest = useRef(video)
  useLayoutEffect(() => {
    latest.current = video
  })

  // A layout effect, so the frame is moved out before the page takes this area away.
  useLayoutEffect(() => {
    const node = area.current!
    return () => leavePage(node)
  }, [])
  useLayoutEffect(() => {
    showInPage(area.current!, planId, latest.current, picked)
  }, [planId, key, picked])

  const held = state.open?.key === key
  const here = held && state.docked
  const inCorner = held && !state.docked
  // This area has no player: another video is in the corner, or that one was closed while this waited.
  const without = !held && !(state.open && state.docked)
  const another = without && state.open !== null
  const ready = here && state.ready
  const problem = here ? state.problem : ""
  const { loop } = state
  const startAt = here ? (state.open?.startAt ?? 0) : 0

  return (
    <div className="space-y-2">
      <div className="relative aspect-video min-h-52 w-full overflow-hidden rounded-lg bg-black">
        <div ref={area} className="size-full" />
        {!inCorner && !without && !ready && !problem && (
          <Skeleton className="absolute inset-0" />
        )}
        {(inCorner || without) && (
          <div className="absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail, shown as it is */}
            <img
              src={thumbnailUrl(video.videoId)}
              alt=""
              className="size-full object-cover opacity-40"
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-white">
              {(inCorner || another) && (
                <p>
                  {inCorner
                    ? "Playing in the mini player."
                    : "Another video is in the mini player."}
                </p>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  onPlayHere()
                  playInPage(area.current!, planId, video)
                }}
              >
                <PlayIcon />
                {inCorner
                  ? "Bring it here"
                  : another
                    ? "Watch this one"
                    : "Watch this video"}
              </Button>
            </div>
          </div>
        )}
        {problem && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black p-4 text-center text-sm text-white">
            <p>{problem}</p>
            <Button size="sm" variant="secondary" asChild>
              <a
                href={watchUrl(video.videoId, startAt)}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLinkIcon />
                Open on YouTube
              </a>
            </Button>
          </div>
        )}
      </div>

      {startAt > 0 && !state.played && (
        <p className="text-xs text-muted-foreground">
          Carries on from {timecode(startAt)}.{" "}
          <button
            type="button"
            className="underline underline-offset-2"
            disabled={!ready}
            onClick={() => seekVideo(0)}
          >
            Play from the start
          </button>
        </p>
      )}

      <div
        data-pika="free"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div
          role="group"
          aria-label="Playback speed"
          className="flex items-center gap-0.5"
        >
          {SPEEDS.map((value) => (
            <Button
              key={value}
              size="xs"
              variant={here && state.speed === value ? "secondary" : "ghost"}
              aria-pressed={here && state.speed === value}
              disabled={!ready}
              onClick={() => setVideoSpeed(value)}
            >
              {value}×
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <RepeatIcon className="size-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">Repeat a part</span>
          <Button
            size="xs"
            variant="outline"
            disabled={!ready}
            onClick={() => setVideoLoop({ from: Math.floor(videoTime()) })}
          >
            {!here || loop.from === undefined
              ? "Start here"
              : `From ${timecode(loop.from)}`}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={!ready || loop.from === undefined}
            onClick={() => {
              const to = Math.ceil(videoTime())
              if (loop.from !== undefined && to > loop.from + 1)
                setVideoLoop({ ...loop, to })
            }}
          >
            {!here || loop.to === undefined
              ? "End here"
              : `To ${timecode(loop.to)}`}
          </Button>
          {here && loop.from !== undefined && (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Stop repeating"
              onClick={() => setVideoLoop({})}
            >
              <XIcon />
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Button
          size="sm"
          variant="outline"
          disabled={!ready}
          onClick={() => {
            minimiseVideo()
            onMinimise()
          }}
        >
          <PictureInPicture2Icon />
          Mini player
        </Button>
        <span>Keeps playing in a corner while you use other pages.</span>
      </div>
    </div>
  )
}
