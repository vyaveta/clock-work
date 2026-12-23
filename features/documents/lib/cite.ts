/** The numbers in an answer that say which passage something is from: "The rent is 1,150 euros [2]." */
import type { Source } from "../types"

const withoutEnding = (name: string) => name.replace(/\.(pdf|docx)$/i, "")

/** As short as a name can be among the others: "lease", or "lease.pdf" when there is a "lease.docx" too. */
export const shortName = (name: string, files: string[]) => {
  const same = (other: string) =>
    withoutEnding(other).toLowerCase() === withoutEnding(name).toLowerCase()
  return files.some((other) => other !== name && same(other))
    ? name
    : withoutEnding(name)
}

/** "p. 3", or "lease, p. 3" with several files. `files`: the names of those that are talked about. */
export const placeIn = (
  { name, page, guessed }: Pick<Source, "name" | "page" | "guessed">,
  files: string[]
) =>
  `${files.length > 1 ? `${shortName(name, files)}, ` : ""}${guessed ? "about " : ""}p. ${page}`

/** Also the ways AIs write them that weren't asked for: [1, 3], [1][3], 【1】, [2†source]. */
const CITE =
  /\s?(?:\[|【)\s*(?:passages?|sources?|p\.?)?\s*(\d{1,3}(?:\s*(?:,|;|and|&|-|–)\s*(?:passages?\s*)?\d{1,3})*)\s*(?:†[^\]】]*)?(?:\]|】)(?!\()/gi

function numbersIn(inside: string): number[] {
  const numbers: number[] = []
  for (const part of inside.split(/,|;|and|&/i)) {
    const [from, to] = part.split(/[-–]/).map((n) => Number(/\d+/.exec(n)?.[0]))
    if (!from) continue
    // "[2-4]" is three passages. "[1-300]" is something else.
    for (let n = from; n <= (to || from) && n - from < 10; n++) numbers.push(n)
  }
  return numbers
}

/** The text around the numbers, and the numbers. A number no passage has is left as it is: it is part of the text. */
export function citesIn(
  text: string,
  known: (n: number) => boolean
): (string | number)[] {
  const parts: (string | number)[] = []
  let last = 0
  for (const match of text.matchAll(CITE)) {
    const numbers = numbersIn(match[1])
    if (!numbers.length || !numbers.every(known)) continue
    if (match.index > last) parts.push(text.slice(last, match.index))
    parts.push(...numbers)
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

/** Which passages an answer names, in order. */
export const cited = (text: string, known: (n: number) => boolean) =>
  [
    ...new Set(citesIn(text, known).filter((part) => typeof part === "number")),
  ].sort((a, b) => a - b)

/** An answer with the place of each passage in words instead: "The rent is 1,150 euros (p. 2)." */
export function withPlaces(
  text: string,
  placeOf: (n: number) => string | undefined
) {
  let said = ""
  let places: string[] = []
  const close = () => {
    if (places.length) said += ` (${[...new Set(places)].join(", ")})`
    places = []
  }
  for (const part of citesIn(text, (n) => placeOf(n) !== undefined)) {
    if (typeof part === "number") places.push(placeOf(part)!)
    else {
      close()
      said += part
    }
  }
  close()
  return said
}

/** An answer without them, to be read aloud or copied. */
export const withoutCites = (text: string) =>
  citesIn(text, () => true)
    .filter((part) => typeof part === "string")
    .join("")

/** Leaves the web addresses in an answer that are in the file, and makes plain text of any an AI came up with. */
export const ownLinksOnly = (answer: string, file: string) =>
  answer.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (whole, label: string, address: string) =>
      file.includes(address.replace(/\/$/, "")) ? whole : label
  )
