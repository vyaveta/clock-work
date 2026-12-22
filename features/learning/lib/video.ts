/** Which parts of a video have been watched, and what follows from it. Pure. */

import type { TopicVideo } from "../types"

export type Range = [number, number]

/** A video counts as watched with this much of it played: the end of most is goodbyes. */
export const WATCHED_SHARE = 0.9

const tenth = (value: number) => Math.round(value * 10) / 10

/** The stretches with more added: in order, and joined where they overlap or nearly touch. */
export function addRanges(
  ranges: Range[],
  added: Range[],
  duration = 0
): Range[] {
  const all = [...ranges, ...added]
    .map(
      ([from, to]): Range => [
        Math.max(0, from),
        duration ? Math.min(duration, to) : to,
      ]
    )
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0])
  const merged: Range[] = []
  for (const [from, to] of all) {
    const last = merged.at(-1)
    if (last && from <= last[1] + 1.5) last[1] = Math.max(last[1], to)
    else merged.push([from, to])
  }
  return merged.map(([from, to]) => [tenth(from), tenth(to)])
}

/**
 * Two looks at a playing video: the stretch played between them, or null when the person jumped, so what was
 * skipped is not counted. `at` is the clock in milliseconds, `time` the place in the video.
 */
export function playedBetween(
  last: { time: number; at: number },
  now: { time: number; at: number },
  rate: number
): Range | null {
  const step = now.time - last.time
  const elapsed = (now.at - last.at) / 1000
  return step > 0 && step <= elapsed * rate + 2 ? [last.time, now.time] : null
}

export const watchedTime = (ranges: Range[]) =>
  ranges.reduce((sum, [from, to]) => sum + to - from, 0)

/** How much of the video has been seen, 0 to 100. */
export const watchedPercent = ({
  watched,
  duration,
}: Pick<TopicVideo, "watched" | "duration">) =>
  duration
    ? Math.min(100, Math.round((watchedTime(watched) / duration) * 100))
    : 0

export const isWatched = (ranges: Range[], duration: number) =>
  duration > 0 && watchedTime(ranges) >= duration * WATCHED_SHARE

/** Where playing starts: where it stopped, or the beginning once the end was reached. */
export function resumeAt({
  position,
  duration,
}: Pick<TopicVideo, "position" | "duration">) {
  if (position < 5 || (duration && position >= duration - 10)) return 0
  return Math.floor(position)
}

/** Videos to go back to: started and not finished, the last watched first. */
export const unfinished = (videos: TopicVideo[]) =>
  videos
    .filter((video) => !video.completed && video.watchedAt)
    .sort((a, b) => b.watchedAt!.localeCompare(a.watchedAt!))

/** "2:05", "1:02:09". */
export function timecode(seconds: number) {
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = String(total % 60).padStart(2, "0")
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`
}
