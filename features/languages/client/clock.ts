/** Counts study time. A pause only counts up to `idle` milliseconds: after that they went to make tea. */
export function createClock(now: () => number, idle = 60_000) {
  let since = now()
  let spent = 0

  function tick() {
    const time = now()
    spent += Math.min(time - since, idle)
    since = time
  }

  return {
    /** The person did something. */
    tick,
    /** The whole minutes since they were last taken, as only those are kept. The rest counts for the next time. */
    take(round = Math.floor) {
      tick()
      const minutes = round(spent / 60_000)
      spent = Math.max(0, spent - minutes * 60_000)
      return minutes
    },
    /** Puts back what could not be saved. */
    back(minutes: number) {
      spent += minutes * 60_000
    },
  }
}
