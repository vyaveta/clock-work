/** Amounts of money: reading them, writing them, and finding them in what someone said. Pure. */
import { LIMITS } from "../options"

const digits = new Map<string, number>()

/** Digits after the point: 2 for rupees, none for yen. */
export function digitsOf(currency: string) {
  let found = digits.get(currency)
  if (found === undefined) {
    found =
      new Intl.NumberFormat("en", {
        style: "currency",
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2
    digits.set(currency, found)
  }
  return found
}

export const toMinor = (major: number, currency: string) =>
  Math.round(major * 10 ** digitsOf(currency))
export const toMajor = (minor: number, currency: string) =>
  minor / 10 ** digitsOf(currency)

export const isAmount = (minor: unknown): minor is number =>
  Number.isSafeInteger(minor) &&
  (minor as number) > 0 &&
  (minor as number) <= LIMITS.amount

/** Rupees are grouped the Indian way: 1,50,000. */
const localeOf = (currency: string) => (currency === "INR" ? "en-IN" : "en-US")

/** "₹22,000", or "₹99.50" where there are paise. */
export function formatMoney(minor: number, currency: string) {
  const whole = minor % 10 ** digitsOf(currency) === 0
  return new Intl.NumberFormat(localeOf(currency), {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    ...(whole ? { maximumFractionDigits: 0, minimumFractionDigits: 0 } : {}),
  }).format(toMajor(minor, currency))
}

export const symbolOf = (currency: string) =>
  new Intl.NumberFormat(localeOf(currency), {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(0)
    .find(({ type }) => type === "currency")?.value ?? currency

const STEPS: Record<"indian" | "other", [number, string][]> = {
  indian: [
    [1e7, "Cr"],
    [1e5, "L"],
    [1e3, "K"],
  ],
  other: [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ],
}

/** For a chart's axis: "₹22K", "₹1.5L". */
export function shortMoney(minor: number, currency: string) {
  const major = toMajor(minor, currency)
  const step = STEPS[currency === "INR" ? "indian" : "other"].find(
    ([size]) => Math.abs(major) >= size
  )
  const [size, name] = step ?? [1, ""]
  return `${symbolOf(currency)}${Number((major / size).toFixed(major / size < 10 ? 1 : 0))}${name}`
}

const SCALES: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  hundred: 100,
  lakh: 1e5,
  lakhs: 1e5,
  lac: 1e5,
  l: 1e5,
  crore: 1e7,
  crores: 1e7,
  cr: 1e7,
  million: 1e6,
  m: 1e6,
}

/** Digits of other scripts, like ५०० or ൫൦൦, as plain ones. */
const plainDigits = (text: string) =>
  text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0)!
    if (code < 128) return digit
    // Every script has its ten digits in a row, and the first of them is the zero.
    let zero = code
    while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && code - zero < 9)
      zero--
    return String(code - zero)
  })

/** "1,50,000", "22 000", "1.000,50" and "99.5" as numbers. */
function numberIn(written: string): number | null {
  let text = written.replace(/[\s'’\u00a0\u202f]/g, "")
  const comma = text.lastIndexOf(",")
  const point = text.lastIndexOf(".")
  if (comma >= 0 && point >= 0)
    // The last one is the decimal point.
    text =
      point > comma
        ? text.replace(/,/g, "")
        : text.replace(/\./g, "").replace(",", ".")
  else if (comma >= 0)
    text = /^\d+,\d{1,2}$/.test(text)
      ? text.replace(",", ".")
      : text.replace(/,/g, "")
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(text)) text = text.replace(/\./g, "")
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null
}

const NUMBER = String.raw`\d[\d,.\u00a0\u202f']*(?:\s\d{3}(?!\d))*`

/** One amount, as someone types it: "22,000", "₹1000", "22k", "1.5 lakh". Null when it isn't one. */
export function parseAmount(written: string, currency: string): number | null {
  const text = plainDigits(written)
    .toLowerCase()
    .replace(/^[^\d]+/, "")
    .replace(/\/-\s*$/, "")
    .trim()
  const found = new RegExp(`^(${NUMBER})\\s*([a-z]*)\\D*$`).exec(text)
  if (!found) return null
  const number = numberIn(found[1].replace(/[.,]$/, ""))
  if (number === null) return null
  const minor = toMinor(number * (SCALES[found[2]] ?? 1), currency)
  return isAmount(minor) ? minor : null
}

const WORDS: Record<string, number> = Object.fromEntries([
  ..."zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
    .split(" ")
    .map((word, value) => [word, value]),
  ..."twenty thirty forty fifty sixty seventy eighty ninety"
    .split(" ")
    .map((word, index) => [word, (index + 2) * 10]),
])

/** "one thousand five hundred", "twenty two thousand": the numbers that are said in words. */
function spokenNumbers(text: string): number[] {
  const found: number[] = []
  let whole = 0
  let part = 0
  let any = false
  const end = () => {
    if (any && whole + part > 0) found.push(whole + part)
    whole = 0
    part = 0
    any = false
  }
  for (const word of text.toLowerCase().split(/[^\p{L}]+/u)) {
    if (word in WORDS) {
      part += WORDS[word]
      any = true
    } else if (any && word === "hundred") part = (part || 1) * 100
    else if (any && word.length > 1 && word in SCALES) {
      whole += (part || 1) * SCALES[word]
      part = 0
    } else if (!(any && (word === "and" || word === ""))) end()
  }
  end()
  return found
}

/**
 * Every amount that someone's words could mean. It is only used to check what an AI says it heard: an amount that isn't
 * among these was made up, or is at least worth asking about.
 */
export function amountsIn(said: string, currency: string): Set<number> {
  const text = plainDigits(said)
  const all = new Set<number>()
  const add = (major: number | null) => {
    const minor = major === null ? 0 : toMinor(major, currency)
    if (isAmount(minor)) all.add(minor)
  }
  const pattern = new RegExp(`(${NUMBER})\\s*([\\p{L}]*)`, "gu")
  for (const [, written, unit] of text.matchAll(pattern)) {
    const number = numberIn(written.replace(/[.,']+$/, ""))
    add(number)
    const scale = SCALES[unit.toLowerCase()]
    if (number !== null && scale) add(number * scale)
  }
  for (const number of spokenNumbers(text)) add(number)
  return all
}
