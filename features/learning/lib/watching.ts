import type { TopicVideo, WatchReport } from "../types"
import { addRanges, playedBetween, type Range } from "./video"

/** The states of YouTube's player that matter here. */
export const PLAYER_STATE = { ended: 0, playing: 1, paused: 2 } as const

export const SEND_EVERY_MS = 10_000

/** The part being repeated, in seconds. */
export type Loop = { from?: number; to?: number }

/** What is asked of the player. */
export type WatchedPlayer = {
  getCurrentTime(): number
  getDuration(): number
  getPlaybackRate(): number
  seekTo(seconds: number, allowSeekAhead: boolean): void
  playVideo(): void
}

/**
 * Keeps count of what is really watched in one video and reports it: skipping ahead does not count. It is asked to
 * look every so often (`tick`), is told when the player changes state (`changed`), and `flush` sends what is left.
 * The player behind it can be swapped (`use`) without losing the count.
 */
export function createWatching({
  planId,
  video,
  send: deliver,
  context,
  onStart,
  now = Date.now,
}: {
  planId: string
  video: Pick<
    TopicVideo,
    "topicId" | "videoId" | "round" | "position" | "duration"
  >
  /** Resolves once the report is delivered or refused for good; rejects when it is worth sending again. */
  send: (report: WatchReport) => Promise<unknown>
  context: () => { today: string; timing: boolean; loop: Loop }
  /** The first time it plays. */
  onStart: () => void
  now?: () => number
}) {
  const { topicId, videoId, round } = video
  let player: WatchedPlayer | null = null
  // What the next report will say, and what the last look at the player saw.
  let ranges: Range[] = []
  let seconds = 0
  let position = video.position
  let duration = video.duration
  let unsent = false
  let started = false
  let last: { time: number; at: number } | null = null
  let sentAt = 0
  let repeatedAt = 0

  const look = () => {
    if (!player || !last) return
    const seen = { time: player.getCurrentTime(), at: now() }
    if (!Number.isFinite(seen.time)) return
    const rate = player.getPlaybackRate() || 1
    const range = playedBetween(last, seen, rate)
    duration = player.getDuration() || duration
    if (range) {
      ranges = addRanges(ranges, [range])
      // Not while the focus timer runs: it is counting this time already.
      if (!context().timing)
        seconds += Math.min(
          (seen.at - last.at) / 1000,
          (range[1] - range[0]) / rate
        )
      unsent = true
    }
    position = seen.time
    last = seen
  }

  // A jump made while paused is not announced, so a player at rest is asked where it is.
  const rest = () => {
    if (!player || !started || last) return
    const time = player.getCurrentTime()
    if (Number.isFinite(time) && Math.abs(time - position) > 1) {
      position = time
      unsent = true
    }
  }

  const send = () => {
    const { today } = context()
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
    sentAt = now()
    deliver(report).catch(() => {
      // Not delivered: it goes with the next one.
      ranges = addRanges(ranges, report.ranges)
      seconds += report.seconds
      unsent = true
    })
  }

  return {
    use(next: WatchedPlayer | null) {
      player = next
      last = null
    },

    changed(state: number) {
      if (!player) return
      if (state === PLAYER_STATE.playing) {
        last = { time: player.getCurrentTime(), at: now() }
        position = last.time
        duration = player.getDuration() || duration
        if (!started) {
          started = true
          unsent = true
          sentAt = now()
          onStart()
        }
        return
      }
      look()
      last = null
      const { paused, ended } = PLAYER_STATE
      if (!started || (state !== paused && state !== ended)) return
      position = state === ended ? duration : player.getCurrentTime()
      unsent = true
      send()
      const { from } = context().loop
      if (state === ended && from !== undefined) {
        player.seekTo(from, true)
        player.playVideo()
      }
    },

    tick() {
      if (!player) return
      if (!last) {
        rest()
        if (now() - sentAt >= SEND_EVERY_MS) send()
        return
      }
      look()
      const { from, to } = context().loop
      // The place reported lags a moment behind a jump, so a jump is not asked for twice.
      if (
        from !== undefined &&
        to !== undefined &&
        position >= to &&
        now() - repeatedAt > 1000
      ) {
        repeatedAt = now()
        player.seekTo(from, true)
      }
      if (now() - sentAt >= SEND_EVERY_MS) send()
    },

    flush() {
      look()
      rest()
      send()
    },
  }
}
