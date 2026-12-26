/** What a file looks like when it is kept. The browser and the server do the same, so both get the same hash. Pure. */
import { hideSecrets } from "./secrets"

/** A short number for a text, to tell whether it changed. Not for anything that has to be safe. */
export function hashOf(text: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909)
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

/** One kind of line ending, whole characters, and no passwords or keys. */
export const cleanText = (raw: string) =>
  hideSecrets(
    raw
      .toWellFormed()
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n")
  )

/** Why a path can't be one of a file in a codebase. */
export const isGoodPath = (path: string) =>
  path.length > 0 &&
  path.length <= 800 &&
  !/^\/|\\|\0|\/\/|(?:^|\/)\.{1,2}(?:\/|$)|\/$/.test(path)

/** Data is no code: the start of a long file shows what is in it. */
export const DATA_KEPT = 100_000
export function startOf(text: string, most = DATA_KEPT): string {
  if (text.length <= most) return text
  const end = text.lastIndexOf("\n", most)
  return text.slice(0, end > most / 2 ? end : most).toWellFormed()
}
