/** The numbers beside a chart. Pure. */
import { digitsOf } from "./amount"

/** The end of an axis: the next round number above what is shown, whose half is easy to read as well. */
export function niceTop(most: number, currency: string) {
  const unit = 10 ** digitsOf(currency)
  const least = 100 * unit
  if (most <= least) return least
  const size = 10 ** Math.floor(Math.log10(most))
  return [1, 2, 3, 4, 5, 6, 8, 10]
    .map((step) => step * size)
    .find((top) => top >= most)!
}
