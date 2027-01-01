/** Finding what was asked for among what is kept. It happens in the page, where everything is readable already. Pure. */
import type { Kind, Saved } from "../types"
import { likeness, squeeze } from "./words"

/** Words of a question that don't say what it is about. */
const ASKING = new Set(
  "a about account again all also am an and any app application are as at be because been but by can cant cannot could did do does dont down for forget forgot forgotten from get give go going got had has have help hey hi hello how i id if im in into is it its ive just know let like log login logging logged look lost me mine my name need now number of oh ok okay on one open or our out particular pass passcode password passwords passwort pin please pls portal pw pwd really remember remind saved say search secret see send show sign signin signing site so stuff tell than thanks that thats the their them then there these they thing this to trying um up us use used user userid username want was wat way website were what whats when where which who whose why will with would yes you your".split(
    " "
  )
)

/** What was asked for, without the words around it. */
export const about = (query: string): string[] =>
  query
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]s?\b/g, "")
    .split(/[^\p{L}\p{M}\p{N}@.+-]+/u)
    .map((word) => word.replace(/^[.+-]+|[.-]+$/g, ""))
    .filter((word) => word && !ASKING.has(word))

/** Words that stand together, as one: "go bibo" is "gobibo". */
function runs(words: string[]): string[] {
  const all = new Set<string>()
  for (let from = 0; from < words.length; from++)
    for (let count = 1; count <= 4 && from + count <= words.length; count++)
      all.add(squeeze(words.slice(from, from + count).join("")))
  all.delete("")
  return [...all]
}

function fits(asked: string, field: string): number {
  const whole = squeeze(field)
  if (!whole) return 0
  if (asked === whole) return 1
  const parts = field.split(/[^\p{L}\p{M}\p{N}]+/u).map(squeeze)
  let best = likeness(asked, whole) * 0.95
  if (asked.length >= 2 && parts.includes(asked)) best = Math.max(best, 0.85)
  if (asked.length >= 3 && whole.startsWith(asked)) best = Math.max(best, 0.8)
  if (asked.length >= 4 && whole.includes(asked)) best = Math.max(best, 0.7)
  // "my goibibo travel thing", where the name is only a part of what was typed.
  for (const part of parts)
    if (part.length >= 5) best = Math.max(best, likeness(asked, part) * 0.8)
  return best
}

const hostOf = (site: string) =>
  site
    .replace(/^[a-z]+:\/\//i, "")
    .replace(/^www\./i, "")
    .split(/[/?#]/)[0]

export type Found<E extends Saved = Saved> = { entry: E; score: number }

/** The best first. */
export function search<E extends Saved>(
  entries: E[],
  query: string
): Found<E>[] {
  const words = about(query)
  const asked = runs(words)
  const kind: Kind | null = /\bwi-?\s?fi\b/i.test(query)
    ? "wifi"
    : /\bpin\b/i.test(query)
      ? "pin"
      : null
  return entries
    .map((entry) => {
      const score = Math.max(
        0,
        ...asked.map((one) =>
          Math.max(
            fits(one, entry.name),
            fits(one, hostOf(entry.site)) * 0.9,
            fits(one, entry.username) * 0.8,
            one.length >= 4 && squeeze(entry.note).includes(one) ? 0.5 : 0
          )
        )
      )
      // More of the words in the name: "work gmail" and not the other Gmail.
      const more = words.filter((word) =>
        squeeze(`${entry.name}${entry.username}${entry.note}`).includes(
          squeeze(word)
        )
      ).length
      const extra = (kind && entry.kind === kind ? 0.05 : 0) + more * 0.06
      return { entry, score: score ? score + extra : 0 }
    })
    .filter(({ score }) => score >= 0.5)
    .sort(
      (a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name)
    )
}

/** What to show for a question: the one that is clearly meant, or those it could be. */
export function pick<E extends Saved>(
  entries: E[],
  query: string
): { one: E } | { some: E[] } {
  const found = search(entries, query)
  const [first, second] = found
  if (first && (!second || first.score - second.score >= 0.06))
    return { one: first.entry }
  return { some: found.slice(0, 6).map(({ entry }) => entry) }
}

/** Something with the same name is kept already, so this could be a change of it. */
export function sameAs<E extends Saved>(
  entries: E[],
  { kind, name }: { kind: Kind; name: string }
): E[] {
  const plain = squeeze(name)
  return plain
    ? entries.filter(
        (entry) => entry.kind === kind && squeeze(entry.name) === plain
      )
    : []
}
