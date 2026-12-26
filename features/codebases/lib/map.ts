/** What the map of a codebase shows: its boxes, what is around them, and the lines between them. Pure. */
import type { Graph, Outside } from "./graph"
import { rowsOf, strongest } from "./layout"
import { arrowsOf, usersOf, type Part } from "./parts"

/** The keys of boxes are those of what can be picked (targets.ts), and "more:services" or "more:missing" for the others. */
export type MapBox =
  | { key: string; kind: "part"; part: Part }
  | { key: string; kind: "service" | "missing"; outside: Outside }
  | { key: string; kind: "more"; of: "services" | "missing"; count: number }

export type MapLine = {
  from: string
  to: string
  weight: number
  isLoose?: boolean
}

export type MapModel = {
  rows: MapBox[][]
  /** The strongest ones, which are always drawn. */
  lines: MapLine[]
  /** All of them, for the box that is picked. */
  all: MapLine[]
}

const SERVICES = 8
const MISSING = 4

const chunks = <T>(items: T[], size: number): T[][] =>
  items.length ? [items.slice(0, size), ...chunks(items.slice(size), size)] : []

export function mapOf(
  graph: Graph,
  parts: Part[],
  {
    across,
    all = new Set(),
  }: {
    /** Boxes next to each other. */
    across: number
    /** What is shown to its last one. */
    all?: Set<"services" | "missing">
  }
): MapModel {
  const arrows = arrowsOf(graph, parts).map(({ from, to, weight }) => ({
    from: `part:${from}`,
    to: `part:${to}`,
    weight,
  }))
  const boxes = new Map(
    parts.map((part): [string, MapBox] => [
      `part:${part.id}`,
      { key: `part:${part.id}`, kind: "part", part },
    ])
  )
  const rows = rowsOf([...boxes.keys()], arrows, across).map((row) =>
    row.map((key) => boxes.get(key)!)
  )

  /** What is outside, and which of the boxes here need it. */
  const around = (
    list: Outside[],
    kind: "service" | "missing",
    of: "services" | "missing",
    most: number
  ) => {
    const used = list
      .map((outside) => ({ outside, users: usersOf(parts, outside.by) }))
      .filter(({ users }) => users.length)
      .sort((a, b) => b.outside.by.length - a.outside.by.length)
    // One alone behind a button may as well be shown.
    const shown =
      all.has(of) || used.length <= most + 1 ? used : used.slice(0, most)
    const left = used.length - shown.length
    return {
      boxes: [
        ...shown.map(
          ({ outside }): MapBox => ({
            key: `${kind}:${outside.name}`,
            kind,
            outside,
          })
        ),
        ...(left
          ? [{ key: `more:${of}`, kind: "more" as const, of, count: left }]
          : []),
      ],
      lines: shown.map(({ outside, users }) =>
        [...users]
          .sort((a, b) => b.count - a.count)
          .map(
            ({ id, count }): MapLine => ({
              from: `part:${id}`,
              to: `${kind}:${outside.name}`,
              weight: count,
              ...(kind === "missing" ? { isLoose: true } : {}),
            })
          )
      ),
    }
  }
  const services = around(graph.services, "service", "services", SERVICES)
  const missing = around(graph.missing, "missing", "missing", MISSING)
  const outside = [...services.lines, ...missing.lines]
  return {
    rows: [
      ...rows,
      ...chunks(services.boxes, across + 1),
      ...chunks(missing.boxes, across + 1),
    ],
    lines: [
      ...strongest(arrows, Math.ceil(parts.length * 1.6)),
      // Where nearly every box uses a service, two lines say enough.
      ...outside.flatMap((lines) => lines.slice(0, 2)),
    ],
    all: [...arrows, ...outside.flat()],
  }
}
