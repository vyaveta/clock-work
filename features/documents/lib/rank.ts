/** Choosing which passages an AI gets to see: the ones that fit a question best, or some from all over a file. */
import type { Section } from "./document"

export type Place = { file: string; position: number }

/** Everything about a passage but its text. */
export type Spot = Place & {
  page: number
  heading: string
  /**
   * In bytes, which is closer to what an AI counts than letters are: four of them make up about one token, in Chinese
   * and in Russian too.
   */
  size: number
}

export const keyOf = ({ file, position }: Place) => `${file}:${position}`

export type Hit = Place & {
  /** How much of the question's words it has: 1 is all of them. */
  share: number
  /** How many are better. Those that are equally good share the places they take up. */
  rank: number
}

/**
 * Ranks passages by the words they share with the question. A word that is in few passages says more than one that is
 * in all of them, so words like "the" count for nothing in any language.
 */
export function byWords(
  /** `found`: which of the words it has. The first is 1, as Postgres counts. */
  hits: (Place & { found: number[] })[],
  {
    passages,
    counts,
  }: {
    passages: number
    /** How much each word counts: 1, or less for one that isn't from the question itself. */
    counts: number[]
  }
): Hit[] {
  const frequency = counts.map(() => 0)
  for (const { found } of hits) for (const word of found) frequency[word - 1]++
  const weights = frequency.map(
    (count, index) =>
      counts[index] * Math.log(1 + (passages - count + 0.5) / (count + 0.5))
  )
  const all = weights.reduce((sum, weight) => sum + weight, 0)
  const ranked = hits
    .map(({ file, position, found }) => ({
      file,
      position,
      share: found.reduce((sum, word) => sum + weights[word - 1], 0) / all,
    }))
    .sort((a, b) => b.share - a.share || a.position - b.position)
  const first = new Map<number, number>()
  const equals = new Map<number, number>()
  ranked.forEach(({ share }, index) => {
    if (!first.has(share)) first.set(share, index)
    equals.set(share, (equals.get(share) ?? 0) + 1)
  })
  return ranked.map((hit) => ({
    ...hit,
    rank: first.get(hit.share)! + (equals.get(hit.share)! - 1) / 2,
  }))
}

export type Ranked = Place & { score: number }

/** Small, so that being the first in one list counts for more than being in the middle of two. */
const HEAD = 5

/**
 * Joins what was found by words with what is near in meaning. A passage with all of a question's words counts double:
 * numbers, names and codes say little to a search by meaning.
 */
export function fuse(words: Hit[], near: Place[][]): Ranked[] {
  const found = new Map<string, Ranked>()
  const add = ({ file, position }: Place, score: number) => {
    const key = keyOf({ file, position })
    const place = found.get(key) ?? { file, position, score: 0 }
    place.score += score
    found.set(key, place)
  }
  for (const hit of words) add(hit, (2 * hit.share) / (HEAD + hit.rank))
  for (const list of near)
    list.forEach((place, rank) => add(place, 1 / (HEAD + rank)))
  return [...found.values()].sort((a, b) => b.score - a.score)
}

/** The few to show when there is no AI to read them: none that fits far worse than the first. */
export const clearest = (ranked: Ranked[], most: number): Place[] =>
  ranked.slice(0, most).filter(({ score }) => score >= ranked[0].score / 3)

const inOrder = (files: string[]) => (a: Spot, b: Spot) =>
  files.indexOf(a.file) - files.indexOf(b.file) || a.position - b.position

/** The most passages for one question. More of them only bury the right one. */
const MOST = 16

/**
 * As many as there is room for: first what was asked for by page or heading, then the best ones, then what stands
 * right after the very best, because a passage can end in the middle of the answer.
 */
export function choose(
  spots: Spot[],
  { asked, ranked, room }: { asked: Place[]; ranked: Place[]; room: number }
): Spot[] {
  const at = new Map(spots.map((spot) => [keyOf(spot), spot]))
  const chosen = new Set<Spot>()
  let used = 0
  const add = (place: Place, most = MOST) => {
    const spot = at.get(keyOf(place))
    if (!spot || chosen.has(spot) || chosen.size >= most) return
    if (used + spot.size > room && chosen.size) return
    chosen.add(spot)
    used += spot.size
  }
  const beside = (place: Place, step: number) => ({
    file: place.file,
    position: place.position + step,
  })
  // What was asked for by name can be a whole chapter. It leaves some room for the rest.
  for (const place of asked) add(place, Math.ceil(MOST * 0.75))
  const best = ranked.slice(0, 2)
  for (const place of best) {
    add(place)
    add(beside(place, 1))
  }
  for (const place of ranked.slice(2, 10)) add(place)
  for (const place of best) add(beside(place, -1))
  const files = [...new Set(spots.map(({ file }) => file))]
  return [...chosen].sort(inOrder(files))
}

export const sizeOf = (spots: Spot[]) =>
  spots.reduce((sum, { size }) => sum + size, 0)

/** Passages from beginning to end, evenly spread, as many as there is room for. */
export function spread(spots: Spot[], room: number): Spot[] {
  const total = sizeOf(spots)
  if (total <= room) return spots
  // Passages differ in size, so the number that fits on average can be a few too many.
  for (
    let count = Math.floor((room / total) * spots.length);
    count > 1;
    count--
  ) {
    const step = (spots.length - 1) / (count - 1)
    const picked = Array.from(
      { length: count },
      (_, index) => spots[Math.round(index * step)]
    )
    if (sizeOf(picked) <= room) return picked
  }
  return spots.slice(0, 1)
}

/** The passages of a section, with those of the smaller ones inside it. */
export function under(
  spots: Spot[],
  sections: Section[],
  section: Section
): Spot[] {
  const isAt = (spot: Spot, { title, page }: Section) =>
    spot.page >= page && spot.heading.startsWith(title)
  const from = spots.findIndex((spot) => isAt(spot, section))
  // Too short for a passage of its own, so it is somewhere on its page.
  if (from < 0) return spots.filter(({ page }) => page === section.page)
  const next = sections
    .slice(sections.indexOf(section) + 1)
    .find(({ level }) => level <= section.level)
  const to = next
    ? spots.findIndex(
        (spot, at) => at > from && (isAt(spot, next) || spot.page > next.page)
      )
    : -1
  return spots.slice(from, to < 0 ? undefined : to)
}
