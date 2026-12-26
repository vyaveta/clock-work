/** What an AI says about a whole codebase, checked before it is kept or drawn. Pure. */
import { extractJson } from "@/features/learning/lib/json"
import { shorten } from "./mask"

export type Drawn = {
  boxes: { id: string; name: string; about: string; kind: BoxKind }[]
  links: { from: string; to: string; label: string }[]
}
export const BOX_KINDS = ["person", "part", "store", "outside"] as const
export type BoxKind = (typeof BOX_KINDS)[number]

export type Overview = {
  /** What it is, and how its parts work together. */
  summary: string
  /** The boxes of the map by their ids, with names for people. */
  parts: { id: string; name: string; about: string }[]
  /** What happens along an arrow of the map. */
  links: { from: string; to: string; label: string }[]
  /** Where to start reading. */
  start: { path: string; why: string }[]
  /** With only a readme there is no map: this is drawn from what it says. */
  drawn?: Drawn
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const listOf = (value: unknown, most: number) =>
  (Array.isArray(value) ? value : []).filter(isObject).slice(0, most)
/** One line of plain text. */
const textOf = (value: unknown, most: number) =>
  typeof value === "string" || typeof value === "number"
    ? shorten(
        String(value)
          .toWellFormed()
          .replace(/[\s\0]+/g, " ")
          .replace(/\*\*|`/g, "")
          .trim(),
        most
      )
    : ""

/**
 * Null: it isn't an overview. `ids` are the boxes in the order in which the AI got them, as "P1", "P2", ... Boxes,
 * arrows ("from to") and files that aren't there were made up, and are left out.
 */
export function parseOverview(
  answer: string,
  {
    ids,
    paths,
    arrows,
  }: { ids: string[]; paths: Set<string>; arrows: Set<string> }
): Overview | null {
  const value = extractJson(answer)
  if (!isObject(value)) return null
  const summary = textOf(value.summary, 900)
  const idOf = (name: unknown) => {
    const said = textOf(name, 800)
    const number = /^P?(\d{1,2})$/i.exec(said)?.[1]
    return number ? ids[Number(number) - 1] : ids.find((id) => id === said)
  }
  const seen = new Set<string>()
  const parts = listOf(value.parts, 40).flatMap((part) => {
    const id = idOf(part.id)
    const [name, about] = [textOf(part.name, 40), textOf(part.about, 260)]
    if (!id || seen.has(id) || (!name && !about)) return []
    seen.add(id)
    return [{ id, name, about }]
  })
  const links = listOf(value.arrows ?? value.links, 60).flatMap((link) => {
    const [from, to, label] = [
      idOf(link.from),
      idOf(link.to),
      textOf(link.label, 48),
    ]
    return from && to && label && arrows.has(`${from} ${to}`)
      ? [{ from, to, label }]
      : []
  })
  const start = listOf(value.start, 8).flatMap((file) => {
    const path = textOf(file.path, 800).replace(/^\.?\//, "")
    return paths.has(path) ? [{ path, why: textOf(file.why, 200) }] : []
  })
  return summary || parts.length ? { summary, parts, links, start } : null
}

/** The same for a readme without code: the AI also says which boxes there are. */
export function parseDrawn(answer: string): Overview | null {
  const value = extractJson(answer)
  if (!isObject(value)) return null
  const summary = textOf(value.summary, 900)
  const seen = new Set<string>()
  const boxes = listOf(value.boxes, 16).flatMap((box): Drawn["boxes"] => {
    const name = textOf(box.name, 40)
    const id = textOf(box.id, 40) || name
    if (!name || seen.has(id)) return []
    seen.add(id)
    const kind = BOX_KINDS.find((kind) => kind === box.kind) ?? "part"
    return [{ id, name, about: textOf(box.about, 260), kind }]
  })
  const byName = new Map(boxes.map(({ id, name }) => [name.toLowerCase(), id]))
  const idOf = (name: unknown) => {
    const said = textOf(name, 40)
    return seen.has(said) ? said : byName.get(said.toLowerCase())
  }
  const links = listOf(value.arrows ?? value.links, 30).flatMap((link) => {
    const [from, to] = [idOf(link.from), idOf(link.to)]
    return from && to && from !== to
      ? [{ from, to, label: textOf(link.label, 48) }]
      : []
  })
  return summary || boxes.length
    ? { summary, parts: [], links: [], start: [], drawn: { boxes, links } }
    : null
}

/** One that comes out of a database, where anything could have been put. Null when it can't be used. */
export function readOverview(value: unknown): Overview | null {
  if (!isObject(value)) return null
  const texts = (item: Record<string, unknown>, keys: string[]) =>
    keys.every((key) => typeof item[key] === "string")
  const kept = <T>(list: unknown, keys: string[]) =>
    listOf(list, 100).filter((item) => texts(item, keys)) as T[]
  const drawn = isObject(value.drawn) ? value.drawn : null
  return {
    summary: typeof value.summary === "string" ? value.summary : "",
    parts: kept(value.parts, ["id", "name", "about"]),
    links: kept(value.links, ["from", "to", "label"]),
    start: kept(value.start, ["path", "why"]),
    ...(drawn
      ? {
          drawn: {
            boxes: kept(drawn.boxes, ["id", "name", "about", "kind"]),
            links: kept(drawn.links, ["from", "to", "label"]),
          },
        }
      : {}),
  }
}
