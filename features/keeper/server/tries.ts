import { TRIES, WAIT_DAYS } from "../options"

/** How often someone may answer the three questions. Pure, so it can be tested on its own. */

export type Tries = {
  /** Wrong answers in this round. */
  count: number
  /** Rounds that were used up. */
  rounds: number
  /** No answers are looked at before then (ms). */
  until: number
}

export const NO_TRIES: Tries = { count: 0, rounds: 0, until: 0 }
const DAY = 24 * 60 * 60_000

export const isWaiting = ({ until }: Tries, now: number) => until > now

/** Uses one up. It is written down before the answers are looked at, so many at once don't get more of them. */
export function spendOne({ count, rounds }: Tries, now: number): Tries {
  if (count + 1 < TRIES) return { count: count + 1, rounds, until: 0 }
  const days = WAIT_DAYS[Math.min(rounds, WAIT_DAYS.length - 1)]
  return { count: 0, rounds: rounds + 1, until: now + days * DAY }
}

export const triesLeft = ({ count, until }: Tries, now: number) =>
  until > now ? 0 : TRIES - count

/** "in 23 hours", "in 2 days". */
export function waitText(until: number, now: number) {
  const hours = Math.max(1, Math.ceil((until - now) / (60 * 60_000)))
  const days = Math.round(hours / 24)
  return hours < 36
    ? `in ${hours} hour${hours === 1 ? "" : "s"}`
    : `in ${days} days`
}
