"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ExternalLinkIcon, RepeatIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { watchUrl } from "@/features/youtube/config"
import {
  addRanges,
  playedBetween,
  resumeAt,
  timecode,
  type Range,
} from "../lib/video"
import type { LearningPlan, TopicVideo, WatchReport } from "../types"
import { sendWatch } from "./api"
import { useFocusTimer } from "./focus-timer"
import {
  PLAYER_STATE,
  loadYouTube,
  playerProblem,
  type YouTubePlayer,
} from "./youtube-api"

const LOOK_EVERY_MS = 250
const SEND_EVERY_MS = 10_000
/** Slower than normal is what practising an instrument or a language needs. */
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5]

/** The part being repeated, in seconds. */
type Loop = { from?: number; to?: number }

export type VideoSaved = (video: TopicVideo, plan: LearningPlan | null) => void

/**
 * A saved video, played here. It carries on from where it stopped, and reports what was actually played: skipping
 * ahead does not count. The last report is sent as the player goes away.
 */
export function VideoPlayer({
  planId,
  video,
  today,
  onPlay,
  onSaved,
}: {
  planId: string
  video: TopicVideo
  today: string
  onPlay: () => void
  onSaved: VideoSaved
}) {
  // What the video was like when it was opened. Later reports must not restart the player.
  const [opened] = useState(() => ({ ...video, startAt: resumeAt(video) }))
  const [ready, setReady] = useState(false)
  const [played, setPlayed] = useState(false)
  const [problem, setProblem] = useState("")
  const [speed, setSpeed] = useState(1)
  const [loop, setLoop] = useState<Loop>({})
  const { timer } = useFocusTimer()

  const box = useRef<HTMLDivElement>(null)
  const player = useRef<YouTubePlayer | null>(null)
  const latest = useRef({ today, timing: false, loop, onPlay, onSaved })
  useEffect(() => {
    const timing = Boolean(timer?.startedAt)
    latest.current = { today, timing, loop, onPlay, onSaved }
  })

  // A layout effect, so the player can still be asked where it is while it is being taken down.
  useLayoutEffect(() => {
    const container = box.current!
    const { topicId, videoId, round } = opened
    let gone = false
    let made: YouTubePlayer | null = null
    // What the next report will say, and what the last look at the player saw.
    let ranges: Range[] = []
    let seconds = 0
    let position = opened.position
    let duration = opened.duration
    let unsent = false
    let started = false
    let last: { time: number; at: number } | null = null
    let sentAt = 0
    let repeatedAt = 0

    const look = () => {
      if (!made || !last) return
      const now = { time: made.getCurrentTime(), at: Date.now() }
      if (!Number.isFinite(now.time)) return
      const rate = made.getPlaybackRate() || 1
      const range = playedBetween(last, now, rate)
      duration = made.getDuration() || duration
      if (range) {
        ranges = addRanges(ranges, [range])
        // Not while the focus timer runs: it is counting this time already.
        if (!latest.current.timing)
          seconds += Math.min(
            (now.at - last.at) / 1000,
            (range[1] - range[0]) / rate
          )
        unsent = true
      }
      position = now.time
      last = now
    }

    // A jump made while paused is not announced, so a player at rest is asked where it is.
    const rest = () => {
      if (!made || !started || last) return
      const time = made.getCurrentTime()
      if (Number.isFinite(time) && Math.abs(time - position) > 1) {
        position = time
        unsent = true
      }
    }

    const send = () => {
      const { today } = latest.current
      if (!unsent || !today) return
      const report: WatchReport = {
        planId,
        topicId,
        videoId,
        round,
        position,
        duration,
        ranges,
        seconds: Math.min(seconds, 600),
        today,
      }
      ranges = []
      seconds = 0
      unsent = false
      sentAt = Date.now()
      sendWatch(report).then(
        (saved) => saved && latest.current.onSaved(saved.video, saved.plan),
        () => {
          // Not delivered: it goes with the next one.
          ranges = addRanges(ranges, report.ranges)
          seconds += report.seconds
          unsent = true
        }
      )
    }

    const changed = (state: number) => {
      if (!made) return
      if (state === PLAYER_STATE.playing) {
        last = { time: made.getCurrentTime(), at: Date.now() }
        position = last.time
        duration = made.getDuration() || duration
        if (!started) {
          started = true
          unsent = true
          sentAt = Date.now()
          setPlayed(true)
          latest.current.onPlay()
        }
        return
      }
      look()
      last = null
      const { paused, ended } = PLAYER_STATE
      if (!started || (state !== paused && state !== ended)) return
      position = state === ended ? duration : made.getCurrentTime()
      unsent = true
      send()
      const { from } = latest.current.loop
      if (state === ended && from !== undefined) {
        made.seekTo(from, true)
        made.playVideo()
      }
    }

    const interval = window.setInterval(() => {
      if (!made) return
      if (!last) {
        rest()
        if (Date.now() - sentAt >= SEND_EVERY_MS) send()
        return
      }
      look()
      const { from, to } = latest.current.loop
      // The place reported lags a moment behind a jump, so a jump is not asked for twice.
      if (
        from !== undefined &&
        to !== undefined &&
        position >= to &&
        Date.now() - repeatedAt > 1000
      ) {
        repeatedAt = Date.now()
        made.seekTo(from, true)
      }
      if (Date.now() - sentAt >= SEND_EVERY_MS) send()
    }, LOOK_EVERY_MS)

    const hidden = () => {
      if (document.visibilityState !== "hidden") return
      look()
      rest()
      send()
    }
    document.addEventListener("visibilitychange", hidden)

    // YouTube swaps this element for its frame, so it is made here and not by React.
    const element = document.createElement("div")
    container.append(element)
    loadYouTube().then(
      (YT) => {
        if (gone) return
        made = new YT.Player(element, {
          videoId,
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: {
            start: opened.startAt,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (gone) return
              player.current = made
              setReady(true)
            },
            onStateChange: (event) => changed(event.data),
            onPlaybackRateChange: (event) => setSpeed(event.data),
            onError: (event) => setProblem(playerProblem(event.data)),
          },
        })
      },
      () => {
        if (!gone)
          setProblem(
            "The YouTube player could not load. An ad blocker may be stopping it."
          )
      }
    )

    return () => {
      gone = true
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", hidden)
      look()
      rest()
      send()
      player.current = null
      try {
        made?.destroy()
      } catch {
        // Not ready yet: taking the frame out below is enough.
      }
      container.replaceChildren()
    }
  }, [planId, opened])

  const at = () => player.current?.getCurrentTime() ?? 0

  return (
    <div className="space-y-2">
      <div className="relative aspect-video min-h-52 w-full overflow-hidden rounded-lg bg-black">
        <div ref={box} className="size-full [&>iframe]:size-full" />
        {!ready && !problem && <Skeleton className="absolute inset-0" />}
        {problem && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black p-4 text-center text-sm text-white">
            <p>{problem}</p>
            <Button size="sm" variant="secondary" asChild>
              <a
                href={watchUrl(opened.videoId, opened.startAt)}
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

      {opened.startAt > 0 && !played && (
        <p className="text-xs text-muted-foreground">
          Carries on from {timecode(opened.startAt)}.{" "}
          <button
            type="button"
            className="underline underline-offset-2"
            disabled={!ready}
            onClick={() => player.current?.seekTo(0, true)}
          >
            Play from the start
          </button>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Playback speed"
          className="flex items-center gap-0.5"
        >
          {SPEEDS.map((value) => (
            <Button
              key={value}
              size="xs"
              variant={speed === value ? "secondary" : "ghost"}
              aria-pressed={speed === value}
              disabled={!ready}
              onClick={() => player.current?.setPlaybackRate(value)}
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
            onClick={() => setLoop({ from: Math.floor(at()) })}
          >
            {loop.from === undefined
              ? "Start here"
              : `From ${timecode(loop.from)}`}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={loop.from === undefined}
            onClick={() => {
              const to = Math.ceil(at())
              setLoop((old) =>
                old.from !== undefined && to > old.from + 1
                  ? { ...old, to }
                  : old
              )
            }}
          >
            {loop.to === undefined ? "End here" : `To ${timecode(loop.to)}`}
          </Button>
          {loop.from !== undefined && (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Stop repeating"
              onClick={() => setLoop({})}
            >
              <XIcon />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
