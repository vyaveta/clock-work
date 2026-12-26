/**
 * Puts the files of a codebase into a few boxes that a person can take in at once. A box is a folder, a single file, or
 * the rest of a folder, so the same files always give the same boxes, and looking inside one works the same way. Pure.
 */
import type { Facts, Item } from "./facts"
import { isDrawn, type Graph, type GraphFile } from "./graph"
import { nameOf } from "./language"

export type Part = {
  /**
   * "src/auth/" is a folder and "src/app.ts" a file. "src/*5" is what is in "src/" without its five biggest folders and
   * files, which have boxes of their own.
   */
  id: string
  name: string
  /** The places of its files in the graph. */
  files: number[]
}

/** More boxes than this are a list, and not a picture. */
const MOST = 12

const weightOf = (files: GraphFile[], part: number[]) =>
  // Lines say how much there is, but a hundred small files are more than one long one.
  part.reduce((sum, file) => sum + Math.min(files[file].lines, 600) + 40, 0)

const isFolder = (id: string) => !id || id.endsWith("/")
/** The folder of a box that holds the rest of it, and how many of its folders and files are left out. */
const restIn = (id: string) => {
  const [, folder, without] = /^(|.*\/)\*(\d+)$/.exec(id) ?? []
  return without === undefined ? null : { folder, without: Number(without) }
}
export const isRest = (id: string) => restIn(id) !== null
/** The folder a box is about: "src/" for "src/*5". */
export const folderIn = (id: string) => restIn(id)?.folder ?? id

type Box = { id: string; files: number[] }
type FileMap = Pick<Graph, "files" | "links">

/** How many others use each file. */
const users = new WeakMap<object, Map<number, number>>()
function usersIn({ links }: FileMap): Map<number, number> {
  const known = users.get(links)
  if (known) return known
  const counts = new Map<number, number>()
  for (const [, to] of links) counts.set(to, (counts.get(to) ?? 0) + 1)
  users.set(links, counts)
  return counts
}

/** What is right inside of a folder, always in the same order: what holds the most, or is needed the most, first. */
function childrenOf(graph: FileMap, folder: string, inside: number[]): Box[] {
  const { files } = graph
  const boxes = new Map<string, number[]>()
  for (const file of inside) {
    const { path } = files[file]
    const slash = path.indexOf("/", folder.length)
    const id = slash < 0 ? path : path.slice(0, slash + 1)
    const list = boxes.get(id)
    if (list) list.push(file)
    else boxes.set(id, [file])
  }
  const counts = usersIn(graph)
  const keyOf = ({ id, files: own }: Box) =>
    weightOf(files, own) +
    (isFolder(id) ? 0 : Math.min(counts.get(own[0]) ?? 0, 20) * 30)
  return [...boxes]
    .map(([id, files]) => ({ box: { id, files }, key: keyOf({ id, files }) }))
    .sort((a, b) => b.key - a.key || (a.box.id < b.box.id ? -1 : 1))
    .map(({ box }) => box)
}

/** The first `count` of the boxes in a folder, and one for the others. */
function withRest(
  folder: string,
  all: Box[],
  from: number,
  count: number
): Box[] {
  const kept = all.slice(from, from + count)
  const rest = all.slice(from + count)
  // One that would be alone in there can have the box for itself.
  if (rest.length < 2) return [...kept, ...rest]
  const files = rest.flatMap(({ files }) => files).sort((a, b) => a - b)
  return [...kept, { id: `${folder}*${from + count}`, files }]
}

/** What is in a box, as at most `room` boxes. `among`: they stand beside others, where the smallest are only in the way. */
function opened(
  graph: FileMap,
  { id }: Box,
  inside: number[],
  room: number,
  among = false
): Box[] {
  const { folder, without } = restIn(id) ?? { folder: id, without: 0 }
  const all = childrenOf(graph, folder, inside)
  const left = all.length - without
  const least = among ? weightOf(graph.files, inside) / 25 : 0
  const big = all
    .slice(without)
    .filter(({ files }) => weightOf(graph.files, files) >= least)
  const count = Math.max(
    Math.min(among ? big.length : left, left),
    Math.min(2, left)
  )
  return withRest(
    folder,
    all,
    without,
    count >= left && left <= room ? left : Math.min(count, room - 1)
  )
}

/** The files that are drawn: the code, or everything when there is none. */
export function drawnFiles(files: GraphFile[]): number[] {
  const all = files.map((_, index) => index)
  const code = all.filter((index) => isDrawn(files[index]))
  return code.length ? code : all
}

/** The drawn files whose path starts like this, with those that a rest leaves out. */
function inFolder({ files }: FileMap, folder: string): number[] {
  if (!folder) return drawnFiles(files)
  const all = files.flatMap(({ path }, index) =>
    isFolder(folder)
      ? path.startsWith(folder)
        ? [index]
        : []
      : path === folder
        ? [index]
        : []
  )
  const code = all.filter((index) => isDrawn(files[index]))
  return code.length ? code : all
}

/** The files a box stands for. */
export function filesIn(graph: FileMap, id: string): number[] {
  const rest = restIn(id)
  if (!rest) return inFolder(graph, id)
  return childrenOf(graph, rest.folder, inFolder(graph, rest.folder))
    .slice(rest.without)
    .flatMap(({ files }) => files)
    .sort((a, b) => a - b)
}

/** Folders with only one folder in them say nothing on their own: "src/main/java/com/acme/" is one step. */
function deepest(graph: FileMap, box: Box): Box {
  let at = box
  while (isFolder(at.id)) {
    const [only, ...others] = childrenOf(graph, at.id, at.files)
    if (!only || others.length || !isFolder(only.id)) break
    at = only
  }
  return at
}

/** What a box is called: its last folder, with the one before when two would have the same name. */
function named(boxes: Box[]): Part[] {
  const short = ({ id }: Box, depth: number) => {
    const parts = folderIn(id)
      .split("/")
      .filter(Boolean)
      .slice(-depth)
      // "(auth)" is how Next.js writes a folder that isn't part of an address.
      .map((part) => part.replace(/^\((.+)\)$/, "$1"))
      .join("/")
    if (isRest(id)) return parts ? `Rest of ${parts}` : "Everything else"
    return parts || "Everything"
  }
  const isVague =
    /^(?:src|lib|app|main|(?:index|route|page|layout|main|mod|__init__|models|views|urls)\.\w+)$/
  return boxes.map((box) => {
    let depth = 1
    while (
      short(box, depth + 1) !== short(box, depth) &&
      (isVague.test(short(box, depth)) ||
        boxes.some(
          (other) => other !== box && short(other, depth) === short(box, depth)
        ))
    )
      depth++
    return { ...box, name: short(box, depth) }
  })
}

/** The boxes of a codebase, or of what is in one of them. */
export function partsOf(graph: FileMap, within = ""): Part[] {
  const { files } = graph
  const inside = filesIn(graph, within)
  if (inside.length <= 1)
    return named(
      inside.map((file) => ({ id: files[file].path, files: [file] }))
    )
  if (isRest(within)) {
    const { folder } = restIn(within)!
    return named(
      opened(
        graph,
        { id: within, files: inside },
        inFolder(graph, folder),
        MOST
      )
    )
  }

  const base = deepest(graph, { id: within, files: inside })
  let boxes = opened(graph, base, base.files, MOST)
  const total = weightOf(files, inside)
  const share = ({ files: own }: Box) => weightOf(files, own) / total
  /** Those that can't be opened further. */
  const closed = new Set<string>()
  for (;;) {
    const biggest = boxes
      .filter(
        ({ id, files }) => isFolder(id) && files.length > 1 && !closed.has(id)
      )
      .sort((a, b) => share(b) - share(a))[0]
    // A box that is a good part of everything hides too much. With many boxes already, only a very big one does.
    const least = boxes.length <= 5 ? 0.2 : boxes.length <= 8 ? 0.3 : 0.4
    if (!biggest || share(biggest) < least) break
    // The smallest ones go together, so that there is room to open it.
    if (share(biggest) > 0.33 && boxes.length > MOST / 2) {
      const all = childrenOf(graph, base.id, base.files)
      const own =
        all.findLastIndex(
          (box) => share(box) >= 0.025 || box.id === biggest.id
        ) + 1
      const swallowed = new Set(all.slice(own).map(({ id }) => id))
      const isSwallowed = ({ id }: Box) =>
        swallowed.has(id) || restIn(id)?.folder === base.id
      if (
        swallowed.size > 1 &&
        all
          .slice(0, own)
          .every(({ id }) => boxes.some((box) => box.id.startsWith(id)))
      )
        boxes = [
          ...boxes.filter((box) => !isSwallowed(box)),
          withRest(base.id, all, 0, own).at(-1)!,
        ]
    }
    const room = MOST - boxes.length + 1
    const { id, files: own } = deepest(graph, biggest)
    const inner =
      room > 2 ? opened(graph, { id, files: own }, own, room, true) : []
    const isBetter =
      inner.length > 1 &&
      // Single files beside folders are details, unless there is hardly anything else.
      (boxes.length < 4 ||
        inner.filter(({ id }) => isFolder(id)).length * 2 >= inner.length) &&
      // One that keeps nearly everything together again says no more than before.
      weightOf(files, inner.find(({ id }) => isRest(id))?.files ?? []) <
        weightOf(files, own) * 0.6
    if (isBetter)
      boxes = boxes.flatMap((box) => (box.id === biggest.id ? inner : [box]))
    else closed.add(biggest.id)
  }
  return named(boxes)
}

/* Arrows between boxes */

export type Arrow = { from: string; to: string; weight: number }

/** Adds up the arrows of the files in each box. */
export function arrowsOf(graph: Graph, parts: Part[]): Arrow[] {
  const partOf = new Map(
    parts.flatMap(({ id, files }) => files.map((file) => [file, id]))
  )
  const arrows = new Map<string, Arrow>()
  for (const [from, to, weight] of graph.links) {
    const [a, b] = [partOf.get(from), partOf.get(to)]
    if (!a || !b || a === b) continue
    const known = arrows.get(`${a} ${b}`)
    if (known) known.weight += weight
    else arrows.set(`${a} ${b}`, { from: a, to: b, weight })
  }
  return [...arrows.values()].sort((a, b) => b.weight - a.weight)
}

/** The places of the boxes that something is used by, with how many files of each. */
export function usersOf(
  parts: Part[],
  by: number[]
): { id: string; count: number }[] {
  const users = new Set(by)
  return parts
    .map(({ id, files }) => ({
      id,
      count: files.filter((file) => users.has(file)).length,
    }))
    .filter(({ count }) => count > 0)
}

/* What is inside of one file */

export type Inner = {
  name: string
  kind: Item["kind"]
  line: number
  end: number
  about: string
}

/** The functions of a file, and which of them use each other. A class is one box with everything in it. */
export function insideOf(facts: Facts): {
  items: Inner[]
  links: [number, number][]
} {
  const own = facts.items.filter(({ kind }) => kind !== "method")
  // Descriptions of data and plain values are left out when there is enough without them.
  const doing = own.filter(
    ({ kind, uses }) => kind !== "type" && (kind !== "value" || uses.length > 0)
  )
  const shown = (doing.length > 1 ? doing : own).slice(0, 40)
  const at = new Map(shown.map(({ name }, index) => [name, index]))
  const links = new Set<string>()
  for (const { name, uses } of facts.items) {
    const from = at.get(name) ?? at.get(name.split(".")[0])
    for (const use of from === undefined ? [] : uses) {
      const to = at.get(use) ?? at.get(use.split(".")[0])
      if (to !== undefined && to !== from) links.add(`${from} ${to}`)
    }
  }
  return {
    items: shown.map(({ name, kind, line, end, about = "" }) => ({
      name,
      kind,
      line,
      end,
      about,
    })),
    links: [...links].map((key): [number, number] => {
      const [from, to] = key.split(" ").map(Number)
      return [from, to]
    }),
  }
}

/** A short word on what a box holds: "12 files, TypeScript". */
export function sizeOf(graph: Graph, { files }: Part): string {
  const lines = files.reduce((sum, file) => sum + graph.files[file].lines, 0)
  const counts = new Map<string, number>()
  for (const file of files) {
    const { language } = graph.files[file]
    if (language) counts.set(language, (counts.get(language) ?? 0) + 1)
  }
  const [language] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? []
  return [
    files.length === 1
      ? `${lines.toLocaleString("en")} lines`
      : `${files.length.toLocaleString("en")} files`,
    ...(language ? [language] : []),
  ].join(" · ")
}

/** The names of the files in a box that tell the most about it: those that others use the most. */
export function mainFiles(
  graph: Graph,
  { files }: Pick<Part, "files">,
  most = 3
): number[] {
  const inside = new Set(files)
  const weight = new Map<number, number>()
  for (const [from, to, count] of graph.links) {
    if (inside.has(to))
      weight.set(
        to,
        (weight.get(to) ?? 0) + count + (inside.has(from) ? 0 : count)
      )
    if (inside.has(from))
      weight.set(from, (weight.get(from) ?? 0) + count * 0.5)
  }
  return [...files]
    .sort(
      (a, b) =>
        (weight.get(b) ?? 0) - (weight.get(a) ?? 0) ||
        graph.files[b].lines - graph.files[a].lines
    )
    .slice(0, most)
}

/** The name of a file, with its folder when many are called the same. */
export function labelOf(path: string): string {
  const name = nameOf(path)
  return /^(?:page|route|index|layout|loading|error|not-found|migration|models|views|urls|types|main|mod|schema|\+page|\+server|\+layout|__init__)\./.test(
    name
  )
    ? path.split("/").slice(-2).join("/")
    : name
}
