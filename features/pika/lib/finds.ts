/**
 * Finding something to buy, over a few shops: what fits by its name and its price. Prices are held against the limit
 * here and not by an AI, which can be wrong about numbers.
 */
import type { SiteLook } from "@/features/live-browser/protocol"
import { amountOf, hostOf, productsOf } from "./site"
import { readWords } from "./text"

/** Something a shop has, as the shop says it. */
export type Find = {
  /** What it goes by from then on. It is never given out again. */
  number: number
  name: string
  price: string
  site: string
  address: string
  /** What is still to be picked on its own page. */
  choices?: string[]
}
/** With what the AI that chose it says about it. */
export type Chosen = Find & { why?: string }

export const MOST_SHOPS = 3
/** What an AI hears about, and what the person is shown. */
export const MOST_TOLD = 24
export const MOST_SHOWN = 5

const CURRENCIES: [RegExp, string][] = [
  [/₹|\brs\b|\binr\b|rupee/i, "INR"],
  [/€|\beur/i, "EUR"],
  [/£|\bgbp\b|pound/i, "GBP"],
  [/¥|\byen\b|\bcny\b|\bjpy\b|yuan/i, "JPY or CNY"],
  [/\$|\busd\b|dollar/i, "$"],
  [/\bkr\b/i, "kr"],
  [/zł/i, "PLN"],
]
const currencyOf = (price: string) =>
  CURRENCIES.find(([sign]) => sign.test(price.replace(/\d/g, " ")))?.[1] ?? null

/** "₹5,000", "5k" and "5000 rupees" as a number, in which money where that is said. */
export function limitOf(said: string | undefined) {
  if (!said) return null
  const amount = amountOf(said)
  if (amount === null) return null
  return {
    amount: /\d\s*k\b/i.test(said) ? amount * 1000 : amount,
    currency: currencyOf(said),
  }
}
export type Limits = { under?: string; over?: string }

/** Whether it costs what it may. In other money than the limit is in, nobody can say. */
export function costsWithin(price: string, { under, over }: Limits) {
  const amount = amountOf(price)
  if (amount === null) return false
  const currency = currencyOf(price)
  return [limitOf(under), limitOf(over)].every(
    (limit, index) =>
      !limit ||
      ((!limit.currency || !currency || limit.currency === currency) &&
        (index ? amount >= limit.amount : amount <= limit.amount))
  )
}

/** Words that say nothing about what it is. */
const EMPTY = new Set(
  "a an the for of in on with and or to my me new latest current this that season seasons years some any good best nice cheap cheapest one".split(
    " "
  )
)
const telling = (text: string) =>
  readWords(text.replace(/['’]/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " "))
    .map(({ text }) => text)
    .filter((word) => !EMPTY.has(word))
const alike = (a: string, b: string) =>
  a === b ||
  (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a)))

/** How much of what is wanted its name has: 1 is all of it. */
export function fits(name: string, what: string) {
  const wanted = telling(what)
  if (!wanted.length) return 1
  const has = telling(name)
  return (
    wanted.filter((word) => has.some((other) => alike(word, other))).length /
    wanted.length
  )
}

/** What to search for, without what is only picked later on: an AI can put it in both. */
export function withoutChoices(what: string, choices: string[] = []) {
  const picked = new Set(
    choices.flatMap((choice) => readWords(choice).map(({ text }) => text))
  )
  const left = what
    .split(/\s+/)
    .filter((word) => !readWords(word).every(({ text }) => picked.has(text)))
    .join(" ")
  return left || what
}

/** What costs something on the page of a shop, with where it leads. */
export function wares({ url, controls }: Omit<SiteLook, "title">) {
  const places = new Set<string>()
  return productsOf(controls).flatMap(({ name, price, to }) => {
    if (!price || !to || !/^https?:\/\//i.test(to) || places.has(to)) return []
    places.add(to)
    return [{ name, price, address: to, site: hostOf(url) }]
  })
}

/** The best by their names first. In the order of the shop where they fit equally well, or the cheapest first. */
export function byFit<W extends { name: string; price: string }>(
  all: W[],
  what: string,
  cheapest = false
): W[] {
  const rated = all.map((one) => ({ one, fit: fits(one.name, what) }))
  const best = Math.max(0, ...rated.map(({ fit }) => fit))
  return rated
    .filter(({ fit }) => fit > 0 && fit >= best / 2)
    .sort(
      (a, b) =>
        b.fit - a.fit ||
        (cheapest
          ? (amountOf(a.one.price) ?? 0) - (amountOf(b.one.price) ?? 0)
          : 0)
    )
    .map(({ one }) => one)
}

/** What a site that turned Pika away calls that page. */
export const isTurnedAway = (title: string) =>
  /\b(captcha|robot|are you (a )?human|access denied|forbidden|just a moment|attention required|verify you|unusual traffic|pardon our interruption)\b/i.test(
    title
  )
