/** The little waves of a voice message. Pure. */

const BARS = 40

/** How loud it was from start to end, 0 to 100, in as many bars as are drawn. The loudest moment is the highest. */
export function waveOf(levels: number[], bars = BARS): number[] {
  if (!levels.length) return []
  const count = Math.min(bars, levels.length)
  const parts = Array.from({ length: count }, (_, at) => {
    const from = Math.floor((at * levels.length) / count)
    const to = Math.max(
      from + 1,
      Math.floor(((at + 1) * levels.length) / count)
    )
    return Math.max(...levels.slice(from, to))
  })
  // Quiet speech is about 0.02. A recording of silence stays flat instead of being blown up.
  const top = Math.max(0.02, ...parts)
  // A root, as ears hear it: half as loud doesn't look like nothing.
  return parts.map((level) => Math.round(Math.sqrt(level / top) * 100))
}

/** "0:07", "1:42" */
export const clockOf = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
