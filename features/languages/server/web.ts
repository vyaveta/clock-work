import "server-only"

/**
 * Asking the free sources. They are shared by everybody, so each gets a few requests at a time, and none for a while
 * after it said that it had enough.
 */

const AT_ONCE: Record<string, number> = {
  "freedictionaryapi.com": 4,
  "api.tatoeba.org": 2,
  "en.wiktionary.org": 1,
  "commons.wikimedia.org": 1,
}

/** Wikimedia minds many requests in a row more than many at once. In milliseconds from one to the next. */
const APART: Record<string, number> = {
  "en.wiktionary.org": 400,
  "commons.wikimedia.org": 400,
}

/** A source is busy, slow or away. What it was asked for can be tried again later. */
export class SourceError extends Error {
  constructor(readonly host: string) {
    super(`${host} did not answer`)
    this.name = "SourceError"
  }
}

type Line = {
  running: number
  waiting: (() => void)[]
  restUntil: number
  last: number
}

const lines = new Map<string, Line>()

function lineTo(host: string) {
  const line = lines.get(host) ?? {
    running: 0,
    waiting: [],
    restUntil: 0,
    last: 0,
  }
  lines.set(host, line)
  return line
}

/** Runs `job` when it is its turn. */
async function inTurn<T>(host: string, job: (line: Line) => Promise<T>) {
  const line = lineTo(host)
  if (line.running >= (AT_ONCE[host] ?? 2))
    await new Promise<void>((next) => line.waiting.push(next))
  else line.running++
  try {
    return await job(line)
  } finally {
    // The place goes to the next in line, or is free again.
    const next = line.waiting.shift()
    if (next) next()
    else line.running--
  }
}

/** How long nothing is asked of a source that is away, in seconds. */
const AWAY = 30

const between = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value))

async function ask(address: string, seconds: number) {
  const { host } = new URL(address)
  return inTurn(host, async (line) => {
    const early = line.last + (APART[host] ?? 0) - Date.now()
    if (early > 0) await new Promise((next) => setTimeout(next, early))
    if (Date.now() < line.restUntil) throw new SourceError(host)
    line.last = Date.now()
    let response: Response
    try {
      response = await fetch(address, {
        headers: { "User-Agent": "language-learning-app/1.0" },
        signal: AbortSignal.timeout(seconds * 1000),
        cache: "no-store",
      })
      if (response.ok) return await response.text()
    } catch {
      // Everybody in line would wait as long for nothing.
      line.restUntil = Date.now() + AWAY * 1000
      throw new SourceError(host)
    }
    if (response.status === 404) return null
    if (response.status === 429 || response.status === 503) {
      const wait = Number(response.headers.get("retry-after")) || AWAY
      line.restUntil = Date.now() + between(wait, 5, 300) * 1000
    }
    throw new SourceError(host)
  })
}

/** What an address answers, as text. Null when there is nothing there. */
export const askText = (address: string, seconds = 15) => ask(address, seconds)

/** What an address answers, as data. Null when there is nothing there. */
export async function askJson<T>(
  address: string,
  seconds = 12
): Promise<T | null> {
  const text = await ask(address, seconds)
  if (text === null) return null
  try {
    return JSON.parse(text) as T
  } catch {
    throw new SourceError(new URL(address).host)
  }
}
