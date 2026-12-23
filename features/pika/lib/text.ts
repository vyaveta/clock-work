/**
 * Reading what someone typed or said, without an AI: words are tidied, typos in words Pika knows are put right,
 * and phrases are matched against patterns. Nothing here knows about the app.
 */

/**
 * One word: as it was written, and as the patterns read it. Commas are words of their own. `whole`: with its quotes, its
 * full stop and the line break before it, for text that has to stay exactly as it is.
 */
export type Word = { raw: string; text: string; whole?: string }

export const COMMA = ","

/** Names that speech recognition, or a hasty hand, writes as two words. */
const JOINED = new Map([
  ["work flow", "workflow"],
  ["work flows", "workflows"],
  ["web hook", "webhook"],
  ["web hooks", "webhooks"],
  ["lo fi", "lofi"],
  ["low fi", "lofi"],
  ["low five", "lofi"],
  ["g mail", "gmail"],
  ["e mail", "email"],
  ["e mails", "emails"],
  ["face book", "facebook"],
  ["insta gram", "instagram"],
  ["linked in", "linkedin"],
  ["you tube", "youtube"],
  ["git hub", "github"],
  ["chat gpt", "chatgpt"],
  ["open ai", "openai"],
  ["open router", "openrouter"],
  ["cloud flare", "cloudflare"],
  ["whats app", "whatsapp"],
  ["eleven labs", "elevenlabs"],
  ["super base", "supabase"],
  ["spread sheet", "spreadsheet"],
  ["time table", "timetable"],
  ["dead line", "deadline"],
  ["log in", "login"],
  ["set up", "setup"],
])

/** Shortenings, British and American spellings, and what speech recognition tends to hear. */
const SAME = new Map([
  ["grok", "groq"],
  ["grock", "groq"],
  ["peeka", "pika"],
  ["peka", "pika"],
  ["pica", "pika"],
  ["picca", "pika"],
  ["pikka", "pika"],
  ["cred", "credential"],
  ["creds", "credentials"],
  ["cancelled", "cancel"],
  ["wanna", "want to"],
  ["gonna", "going to"],
  ["gimme", "give me"],
  ["whatsup", "whatsapp"],
  ["fb", "facebook"],
  ["insta", "instagram"],
  ["hrs", "hours"],
  ["h", "hours"],
  ["hr", "hour"],
  ["mins", "minutes"],
  ["secs", "seconds"],
  ["wk", "week"],
  ["tmrw", "tomorrow"],
  ["colour", "color"],
])

/** Signs that are read as words. */
const SIGNS = new Map([
  ["&", "and"],
  ["%", "percent"],
  ["→", "then"],
  ["->", "then"],
  ["=>", "then"],
])

const EDGES = /^[^\p{L}\p{N}#+.$]+|[^\p{L}\p{N}#+%]+$/gu

/** Lower case, without the punctuation around it: "What's" is "whats", "C++," is "c++". */
const plain = (raw: string) => {
  const text = raw
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC`']/g, "")
    .replace(EDGES, "")
  // A lone dot is punctuation; ".net" is a name.
  return /[\p{L}\p{N}]/u.test(text) ? text : ""
}

/** Splits a sentence into words. "Add Gmail, then a delay." is add · gmail · , · then · a · delay. */
export function readWords(sentence: string): Word[] {
  const words: Word[] = []
  const pieces = sentence
    .replace(/(→|->|=>)/g, " $1 ")
    .replace(/(\d)\s?%/g, "$1 %")
    .replace(/\b(hours?|hrs?|h|minutes?|mins?)\/(week|wk|day)\b/gi, "$1 a $2")
    // "front-end" is two words to the patterns. The hyphen stays with the first, so it is written back the same.
    .replace(/([\p{L}\p{N}]-)(?=\p{L})/gu, "$1 ")
    .match(/\S+|\n/g)

  let line = ""
  for (const piece of pieces ?? []) {
    if (piece === "\n") {
      line += piece
      continue
    }
    const whole = line + piece
    line = ""
    const sign = SIGNS.get(piece)
    if (sign) {
      words.push({ raw: piece, text: sign, whole })
      continue
    }
    const text = plain(piece)
    const raw = piece.replace(
      /^["'“”‘’([]+|["'“”‘’)\],;:!?]+$|(?<=.)\.+$/gu,
      ""
    )
    if (text) {
      for (const [index, part] of (SAME.get(text) ?? text).split(" ").entries())
        words.push({
          raw: index ? part : raw || text,
          text: part,
          whole: index ? "" : whole,
        })
    }
    if (/[,;:.!?]["'”’)]*$/.test(piece) && words.at(-1)?.text !== COMMA)
      // It is part of the word before it, unless it stands alone.
      words.push({ raw: COMMA, text: COMMA, whole: text ? "" : whole })
  }
  while (words.at(-1)?.text === COMMA) words.pop()
  while (words[0]?.text === COMMA) words.shift()

  for (let index = 0; index < words.length - 1; index++) {
    const joined = JOINED.get(`${words[index].text} ${words[index + 1].text}`)
    if (joined)
      words.splice(index, 2, {
        raw: `${words[index].raw} ${words[index + 1].raw}`,
        text: joined,
        whole: `${words[index].whole} ${words[index + 1].whole}`,
      })
  }
  return words
}

export const textOf = (words: Word[]) =>
  words.map((word) => word.text).join(" ")

/** The words as they were written, for names and subjects: "Node.js", "C++". */
export const rawOf = (words: Word[]) =>
  words
    .map((word) => word.raw)
    .join(" ")
    .replace(/- /g, "-")
    .replace(/ ([,%])/g, "$1")
    .replace(/^[,\s]+|[,\s]+$/g, "")

/** Exactly what was written, with its punctuation and its lines. Quotes around all of it are only there to mark it. */
export const wholeOf = (words: Word[]) =>
  words
    .map((word) => word.whole ?? word.raw)
    .filter(Boolean)
    .join(" ")
    .replace(/- /g, "-")
    .replace(/ (%|\n)/g, "$1")
    .trim()
    .replace(/^(["“”'‘’])([^"“”]*)(["“”'‘’])$/, "$2")

/** How many letters to add, drop, change or swap to turn one word into the other; `limit + 1` when it is more. */
export function distance(a: string, b: string, limit = 3): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let before: number[] = []
  let last = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + same)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        best = Math.min(best, before[j - 2] + 1)
      row.push(best)
    }
    if (Math.min(...row) > limit) return limit + 1
    before = last
    last = row
  }
  return last[b.length]
}

/** How many wrong letters a word of this length may have and still be recognised. Short words must be exact. */
const allowance = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : 2)

const letters = (word: string) => [...word].sort().join("")

/** How far apart two words are, when one could be the other with a slip of the finger. Null when it couldn't. */
function slip(a: string, b: string) {
  if (a === b) return 0
  const limit = allowance(Math.min(a.length, b.length))
  if (!limit || a[0] !== b[0]) return null
  const wrong = distance(a, b, limit)
  if (wrong > limit) return null
  if (Math.min(a.length, b.length) > 4) return wrong
  // In a short word another letter makes another word ("line", "link"). Swapped or left out it is a slip: "opne", "lern".
  const leftOut = a.length !== b.length && a.at(-1) === b.at(-1)
  return leftOut || letters(a) === letters(b) ? wrong : null
}

/** Whether two words are the same but for a slip of the finger. */
export const almost = (a: string, b: string) => slip(a, b) !== null

/** "keys" is "key". */
export const singular = (word: string) =>
  word.length > 3 && word.endsWith("s") && !word.endsWith("ss")
    ? word.slice(0, -1)
    : word

/**
 * Puts right the typos in words Pika knows: "opne crednetials" reads as "open credentials". What was written is kept
 * beside it, so a name or a subject is never changed.
 */
export function fixTypos(
  words: Word[],
  known: ReadonlySet<string>,
  /** Other real words, which are never a typo. */
  real: ReadonlySet<string>
): Word[] {
  return words.map((word) => {
    const { text } = word
    if (
      real.has(text) ||
      real.has(singular(text)) ||
      known.has(text) ||
      known.has(singular(text)) ||
      known.has(`${text}s`) ||
      /[^\p{L}]/u.test(text)
    )
      return word
    let best = ""
    let least = Infinity
    let tied = false
    for (const candidate of known) {
      const wrong = slip(text, candidate)
      if (wrong === null || wrong > least) continue
      tied = wrong === least && singular(candidate) !== singular(best)
      if (wrong < least) best = candidate
      least = wrong
    }
    // "forms" and "form" are both close to "from": without a clear winner the word stays as it is.
    return best && !tied ? { ...word, text: best } : word
  })
}

export type Slots = Partial<Record<string, Word[]>>

const ONES =
  "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen"
const TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety"
const NUMBER = `(?:\\d+(?:\\.\\d+)?|(?:${TENS})(?: (?:${ONES}))?|${ONES}|half an|half a|a couple of|a few|an|a)(?: and a half)?`

/** "5", "twenty five", "half an" and "one and a half" as numbers. */
export function toNumber(words: Word[] | undefined): number | null {
  if (!words?.length) return null
  let text = textOf(words)
  const half = text.endsWith(" and a half") ? 0.5 : 0
  if (half) text = text.slice(0, -" and a half".length)
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text) + half
  if (text === "half an" || text === "half a") return 0.5
  if (text === "a couple of") return 2
  if (text === "a few") return 3
  if (text === "a" || text === "an") return 1 + half
  const ones = ONES.split("|")
  const tens = TENS.split("|")
  let total = 0
  for (const word of text.split(" ")) {
    if (ones.includes(word)) total += ones.indexOf(word) + 1
    else if (tens.includes(word)) total += (tens.indexOf(word) + 2) * 10
    else return null
  }
  return total + half
}

const compiled = new Map<string, RegExp>()

/**
 * Turns a phrase pattern into a regular expression:
 *   (open|go to)   one of these, the longest that fits
 *   (the|my)?      one of these, or nothing
 *   {page}         any words, kept under that name
 *   {name}?        any words, or none
 *   {name#}        a number: "5", "five", "half an" (see toNumber)
 * Everything else is a word that has to be there.
 */
function compile(pattern: string, whole: boolean) {
  const key = `${whole}${pattern}`
  let made = compiled.get(key)
  if (!made) {
    const source = pattern.replace(
      /\s*(?:\(([^)]+)\)(\?)?|\{(\w+)(#)?\}(\?)?|([^\s(){}]+))/g,
      (_, options, optionalGroup, slot, number, optionalSlot, word) => {
        if (options) {
          const longestFirst = options
            .split("|")
            .sort((a: string, b: string) => b.length - a.length)
            .join("|")
          return `(?: (?:${longestFirst}))${optionalGroup ?? ""}`
        }
        if (slot)
          return `(?: (?<${slot}>${number ? NUMBER : "\\S.*?"}))${optionalSlot ?? ""}`
        return ` ${word}`
      }
    )
    made = new RegExp(whole ? `^${source}$` : `${source}(?= |$)`, "d")
    compiled.set(key, made)
  }
  return made
}

function slotsFrom(match: RegExpExecArray, words: Word[]): Slots {
  const starts: number[] = []
  let at = 1
  for (const word of words) {
    starts.push(at)
    at += word.text.length + 1
  }
  const slots: Slots = {}
  for (const [name, range] of Object.entries(match.indices?.groups ?? {})) {
    if (!range) continue
    const [from, to] = range
    const kept = words.filter(
      (_, index) => starts[index] >= from && starts[index] < to
    )
    if (kept.length) slots[name] = kept
  }
  return slots
}

/** Matches the whole of what was said against the first pattern that fits. */
export function matches(words: Word[], ...patterns: string[]): Slots | null {
  const said = ` ${textOf(words)}`
  for (const pattern of patterns) {
    const match = compile(pattern, true).exec(said)
    if (match) return slotsFrom(match, words)
  }
  return null
}

/** Takes the first part that fits a pattern out of the words: what it held, and the words without it. */
export function takeOut(
  words: Word[],
  ...patterns: string[]
): { slots: Slots; rest: Word[]; taken: Word[] } | null {
  const said = ` ${textOf(words)}`
  for (const pattern of patterns) {
    const match = compile(pattern, false).exec(said)
    if (!match) continue
    const from = said.slice(0, match.index).split(" ").length - 1
    const count = match[0].trim().split(" ").length
    return {
      slots: slotsFrom(match, words),
      taken: words.slice(from, from + count),
      rest: [...words.slice(0, from), ...words.slice(from + count)],
    }
  }
  return null
}

/** Drops words from the front and the back for as long as any of these fit: "please", "can you". */
export function trimWords(
  words: Word[],
  front: readonly string[],
  back: readonly string[] = []
): Word[] {
  let left = words
  for (let again = true; again && left.length; ) {
    again = false
    const said = `${textOf(left)} `
    const lead = front.find((phrase) => said.startsWith(`${phrase} `))
    if (lead) {
      left = left.slice(lead.split(" ").length)
      again = true
    }
    const tail = ` ${textOf(left)}`
    const end = back.find((phrase) => tail.endsWith(` ${phrase}`))
    if (end) {
      left = left.slice(0, left.length - end.split(" ").length)
      again = true
    }
    while (left[0]?.text === COMMA) left = left.slice(1)
    while (left.at(-1)?.text === COMMA) left = left.slice(0, -1)
  }
  return left
}

/** Splits a list: "a delay, gmail and slack" is three. */
export function splitList(words: Word[], ...separators: string[]): Word[][] {
  const parts: Word[][] = [[]]
  for (let index = 0; index < words.length; index++) {
    const found = separators.find((separator) => {
      const size = separator.split(" ").length
      return textOf(words.slice(index, index + size)) === separator
    })
    if (found) {
      parts.push([])
      index += found.split(" ").length - 1
    } else parts.at(-1)!.push(words[index])
  }
  return parts.filter((part) => part.length)
}
