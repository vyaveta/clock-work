/** What an AI gets to read, so that it can explain something without getting all of the code. Pure. */
import type { ProviderId } from "@/features/learning/types"
import type { Graph, Outside } from "./graph"
import { isReadme } from "./language"
import {
  arrowsOf,
  filesIn,
  mainFiles,
  partsOf,
  sizeOf,
  type Part,
} from "./parts"
import { pack, piecesOf, type Scored, type Whole } from "./pieces"
import type { RequestPath } from "./requests"
import { requestName, type Target } from "./targets"

export type Work = "overview" | "explain" | "ask"

/**
 * How much goes into one request, in characters: of code, about three are a token. The free tiers count what is sent
 * per minute, and the paid ones bill it.
 */
export const ROOM: Record<ProviderId, Record<Work, number>> = {
  gemini: { overview: 80_000, explain: 60_000, ask: 40_000 },
  groq: { overview: 11_000, explain: 11_000, ask: 10_000 },
  openrouter: { overview: 50_000, explain: 40_000, ask: 24_000 },
  nvidia: { overview: 50_000, explain: 40_000, ask: 24_000 },
  cloudflare: { overview: 22_000, explain: 20_000, ask: 14_000 },
  openai: { overview: 40_000, explain: 36_000, ask: 24_000 },
  anthropic: { overview: 40_000, explain: 36_000, ask: 24_000 },
}

/** About how many tokens a text with code in it is. */
export const tokensOf = (characters: number) => Math.ceil(characters / 3.3)
/** What an answer takes, and what an AI is told to do. */
const BESIDE = 1200

const listed = (items: string[], most: number) =>
  items.length > most
    ? `${items.slice(0, most).join(", ")} and ${items.length - most} more`
    : items.join(", ")

/** What each file has in it that others can use, by its path. */
export type Names = Map<string, string[]>

const fileLine = (graph: Graph, file: number, names?: Names) => {
  const { path, about, lines } = graph.files[file]
  const has = names?.get(path) ?? []
  return `  ${path} (${lines} lines)${about ? `: ${about}` : ""}${has.length ? ` Has: ${listed(has, 10)}.` : ""}`
}

const tableLine = (graph: Graph, table: number, most: number) => {
  const { name, fields } = graph.tables[table]
  const links = graph.tableLinks
    .filter(({ from }) => from === table)
    .map(({ to, field }) => `${field} -> ${graph.tables[to].name}`)
  return `  ${name}${
    fields.length
      ? ` (${listed(
          fields.map(({ name }) => name),
          most
        )})`
      : ""
  }${links.length ? `, linked by ${listed(links, 6)}` : ""}`
}

export const requestLine = (request: RequestPath) =>
  `  ${requestName(request)}: ${request.steps
    .slice(0, 6)
    .map(({ name }) => name)
    .join(" -> ")}`

const section = (title: string, lines: string[]) =>
  lines.length ? `\n${title}\n${lines.join("\n")}\n` : ""

/** Tries it with less and less, until it fits. */
function fitted(room: number, write: (most: number) => string): string {
  let text = ""
  for (const most of [16, 11, 8, 5, 3, 2, 1]) {
    text = write(most)
    if (text.length <= room) return text
  }
  return `${text.slice(0, room).toWellFormed()} …`
}

const headOf = (graph: Graph, name: string) => {
  const lines = graph.files.reduce((sum, file) => sum + file.lines, 0)
  return `The project is called ${JSON.stringify(name)}. It has ${graph.files.length} files with ${lines} lines.${graph.about ? ` It says about itself: ${graph.about}` : ""}\n`
}

/** With no more code than this, an AI also reads the code itself for the overview. Names alone would tell it less. */
const LITTLE = 24_000

const codeSize = (graph: Graph) =>
  graph.files.reduce(
    (sum, { kind, size }) => (kind === "code" ? sum + size : sum),
    0
  )
export const isLittle = (graph: Graph) => codeSize(graph) <= LITTLE

/** Without any code, the map is drawn from what the texts say. */
export const hasCode = (graph: Graph) =>
  graph.files.some(({ kind }) => kind === "code")

/** The texts an AI reads for the overview: the readme. Without any code, all there are, with the readme first. */
export function textsOf(graph: Graph): number[] {
  const withCode = hasCode(graph)
  const depth = (file: number) => graph.files[file].path.split("/").length
  const isFirst = (file: number) => Number(isReadme(graph.files[file].path))
  return graph.files
    .flatMap(({ kind }, index) =>
      (withCode ? kind === "docs" : kind !== "style") ? [index] : []
    )
    .sort((a, b) => isFirst(b) - isFirst(a) || depth(a) - depth(b))
    .slice(0, withCode ? 1 : 40)
}

/** How much of the room the readme can have, beside a map of the code. */
const readmeRoom = (room: number) => Math.min(6000, room / 4)

/**
 * The whole codebase in a few pages: the boxes of its map as P1, P2, ..., what uses what, its services, tables and
 * requests. `readme`: the start of what it says about itself. `files`: those whose code fits in as well.
 */
export function overviewText(
  graph: Graph,
  {
    name,
    parts = partsOf(graph),
    readme = "",
    names,
    files = [],
    room,
  }: {
    name: string
    parts?: Part[]
    readme?: string
    names?: Names
    files?: Whole[]
    room: number
  }
): string {
  const idOf = new Map(parts.map(({ id }, index) => [id, `P${index + 1}`]))
  const partOf = new Map(
    parts.flatMap(({ id, files }) =>
      files.map((file) => [file, idOf.get(id)!] as const)
    )
  )
  const from = ({ by }: Outside) =>
    listed([...new Set(by.flatMap((file) => partOf.get(file) ?? []))].sort(), 6)
  const said = readme.trim().slice(0, readmeRoom(room)).toWellFormed()
  const text =
    fitted(room - said.length, (most) =>
      [
        headOf(graph, name),
        ...parts.map((part) => {
          const main = mainFiles(graph, part, most)
          return section(
            `${idOf.get(part.id)} is the box ${JSON.stringify(part.id)}, ${sizeOf(graph, part)}. ${part.files.length > main.length ? "Its main files" : "In it"}:`,
            main.map((file) => fileLine(graph, file, names))
          )
        }),
        section(
          "Arrows, the strongest first. The one on the left uses the one on the right:",
          arrowsOf(graph, parts)
            .slice(0, most * 4)
            .map(({ from, to }) => `  ${idOf.get(from)} -> ${idOf.get(to)}`)
        ),
        section(
          "Services it talks to:",
          graph.services
            .slice(0, most * 2)
            .map(
              (service) =>
                `  ${service.name} (${service.about}), from ${from(service)}`
            )
        ),
        section(
          "It needs these too, but they were not added:",
          graph.missing.slice(0, most).map(({ name }) => `  ${name}`)
        ),
        section(
          "Tables in its database:",
          graph.tables
            .slice(0, most * 4)
            .map((_, table) => tableLine(graph, table, most))
        ),
        section(
          "What can be asked of it, and what happens then:",
          graph.requests.slice(0, most * 3).map(requestLine)
        ),
      ].join("")
    ) +
    (said ? `\nThe start of its readme:\n<readme>\n${said}\n</readme>\n` : "")
  const left = room - text.length - 30
  const code =
    files.length && left > 1500
      ? pack(piecesFor(graph, { kind: "overview" }, files), left).text
      : ""
  return code ? `${text}\n<code>\n${code}\n</code>\n` : text
}

export type Relations = {
  /** Files outside, with how many things of them are used. */
  uses: { file: number; weight: number }[]
  usedBy: { file: number; weight: number }[]
  services: number[]
  missing: number[]
  tables: number[]
  requests: number[]
}

/** What some files have to do with everything else. */
export function relationsOf(graph: Graph, files: number[]): Relations {
  const own = new Set(files)
  const uses = new Map<number, number>()
  const usedBy = new Map<number, number>()
  const add = (map: Map<number, number>, file: number, weight: number) =>
    map.set(file, (map.get(file) ?? 0) + weight)
  for (const [from, to, weight] of graph.links) {
    if (own.has(from) && !own.has(to)) add(uses, to, weight)
    if (own.has(to) && !own.has(from)) add(usedBy, from, weight)
  }
  const sorted = (map: Map<number, number>) =>
    [...map]
      .map(([file, weight]) => ({ file, weight }))
      .sort((a, b) => b.weight - a.weight || a.file - b.file)
  const touching = (list: Outside[]) =>
    list.flatMap(({ by }, index) =>
      by.some((file) => own.has(file)) ? [index] : []
    )
  return {
    uses: sorted(uses),
    usedBy: sorted(usedBy),
    services: touching(graph.services),
    missing: touching(graph.missing),
    tables: [
      ...new Set([
        ...graph.tableUses.flatMap(([file, table]) =>
          own.has(file) ? [table] : []
        ),
        ...graph.tables.flatMap(({ file }, index) =>
          own.has(file) ? [index] : []
        ),
      ]),
    ],
    requests: graph.requests.flatMap(({ file, steps }, index) =>
      own.has(file) || steps.some((step) => own.has(step.file ?? -1))
        ? [index]
        : []
    ),
  }
}

const findRequest = (graph: Graph, name: string) =>
  graph.requests.find((request) => requestName(request) === name)
const findTable = (graph: Graph, name: string) =>
  graph.tables.findIndex((table) => table.name === name)

/** The files to read for something, the most important ones first. */
export function wantedFiles(graph: Graph, target: Target): number[] {
  switch (target.kind) {
    case "part":
      return mainFiles(graph, { files: filesIn(graph, target.id) }, 24)
    case "item": {
      const file = graph.files.findIndex(({ path }) => path === target.path)
      return file < 0 ? [] : [file]
    }
    case "request": {
      const request = findRequest(graph, target.name)
      if (!request) return []
      const steps = request.steps.flatMap(({ kind, file }) =>
        file === undefined || kind === "table" ? [] : [file]
      )
      return [...new Set([request.file, ...steps])]
    }
    case "table": {
      const table = findTable(graph, target.name)
      if (table < 0) return []
      const users = graph.tableUses.flatMap(([file, used]) =>
        used === table ? [file] : []
      )
      return [...new Set([graph.tables[table].file, ...users])].slice(0, 16)
    }
    case "box":
    case "overview":
      return graph.files.flatMap(({ kind }, index) =>
        kind === "docs" ? [index] : []
      )
  }
}

/** What is known about something without reading its code. */
export function outlineFor(
  graph: Graph,
  target: Target,
  { name, names, room }: { name: string; names?: Names; room: number }
): string {
  const head = headOf(graph, name)
  if (target.kind === "request") {
    const request = findRequest(graph, target.name)
    if (!request) return head
    const { steps, links } = request
    return fitted(room, () =>
      [
        head,
        `\nThe request: ${target.name}, answered in ${graph.files[request.file].path}, line ${request.line}.\n`,
        section(
          "Its steps, in the order they happen:",
          steps.map(({ kind, name, file, line, about }, index) => {
            const from = links.find(([, to]) => to === index)?.[0]
            const place =
              file === undefined ? "" : ` in ${graph.files[file].path}:${line}`
            return `  ${index + 1}. ${kind === "item" ? "" : `${kind} `}${name}${place}${from === undefined ? "" : `, from step ${from + 1}`}${about ? `: ${about}` : ""}`
          })
        ),
      ].join("")
    )
  }
  if (target.kind === "table") {
    const index = findTable(graph, target.name)
    if (index < 0) return head
    const { fields, also } = graph.tables[index]
    const links = graph.tableLinks.filter(
      ({ from, to }) => from === index || to === index
    )
    return fitted(room, () =>
      [
        head,
        `\nThe table: ${target.name}${also ? `, also called ${also}` : ""}.\n`,
        section(
          "Its fields:",
          fields.map(
            ({ name, type, key }) => `  ${name} ${type}${key ? " (key)" : ""}`
          )
        ),
        section(
          "How it is linked:",
          links.map(
            ({ from, to, field, many }) =>
              `  ${graph.tables[from].name}.${field} -> ${graph.tables[to].name}${many ? " (many)" : ""}`
          )
        ),
      ].join("")
    )
  }
  if (target.kind === "box" || target.kind === "overview") return head

  const files =
    target.kind === "part"
      ? filesIn(graph, target.id)
      : wantedFiles(graph, target)
  const { uses, usedBy, services, missing, tables, requests } = relationsOf(
    graph,
    files
  )
  const outside = (list: Relations["uses"], most: number) =>
    list.length
      ? [
          `  ${listed(
            list.map(({ file }) => graph.files[file].path),
            most
          )}`,
        ]
      : []
  const isFile = files.length === 1
  return fitted(room, (most) =>
    [
      head,
      target.kind === "item"
        ? `\nIt is about ${target.name} in ${target.path}.\n`
        : isFile
          ? `\nIt is about the file ${graph.files[files[0]].path}.\n`
          : `\nIt is about the box ${JSON.stringify(target.id)} on the map of the project, ${sizeOf(graph, { id: "", name: "", files })}.\n`,
      isFile
        ? ""
        : section(
            files.length > most * 2 ? "Its main files:" : "Its files:",
            mainFiles(graph, { files }, most * 2).map((file) =>
              fileLine(graph, file, names)
            )
          ),
      section("Files that use it:", outside(usedBy, most)),
      section("Files it uses:", outside(uses, most)),
      section(
        "Services it talks to:",
        services
          .slice(0, most)
          .map(
            (index) =>
              `  ${graph.services[index].name} (${graph.services[index].about})`
          )
      ),
      section(
        "It needs these too, but they were not added:",
        missing.slice(0, most).map((index) => `  ${graph.missing[index].name}`)
      ),
      section(
        "Tables it uses:",
        tables.slice(0, most).map((table) => tableLine(graph, table, most))
      ),
      section(
        "Requests that go through it:",
        requests
          .slice(0, most)
          .map((index) => requestLine(graph.requests[index]))
      ),
    ].join("")
  )
}

/** How much of the room is for what is known already. The rest is for code. */
const OUTLINE = 0.35

/** How much each piece of the wanted files matters for it. Pieces that don't matter are left out. */
function piecesFor(graph: Graph, target: Target, files: Whole[]): Scored[] {
  const all = files.flatMap((file, place) =>
    piecesOf(file).map((piece) => ({ piece, file, place }))
  )
  const isIn = (
    { from, to }: { from: number; to: number },
    line: number,
    end: number
  ) => from <= end && to >= line
  switch (target.kind) {
    case "item":
      return all.map(({ piece, file }) => {
        const item = file.facts.items.find(({ name }) => name === target.name)
        if (!item) return { piece, score: 1 }
        if (isIn(piece, item.line, item.end)) return { piece, score: 100 }
        const uses = new Set(item.uses.map((name) => name.split(".")[0]))
        const isUsed = file.facts.items.some(
          ({ name, line, end }) =>
            uses.has(name.split(".")[0]) && isIn(piece, line, end)
        )
        return { piece, score: isUsed ? 10 : 1 }
      })
    case "request": {
      const steps = findRequest(graph, target.name)?.steps ?? []
      return all.flatMap(({ piece }) => {
        const step = steps.findIndex(
          ({ file, line = 1, end = line, kind }) =>
            kind !== "table" &&
            file !== undefined &&
            graph.files[file].path === piece.path &&
            isIn(piece, line, end)
        )
        return step < 0 ? [] : [{ piece, score: 100 - step }]
      })
    }
    case "table": {
      const table = graph.tables[findTable(graph, target.name)]
      const names = [target.name, table?.also ?? target.name].map(
        (name) =>
          new RegExp(
            `(?<![\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w$])`,
            "i"
          )
      )
      return all.flatMap(({ piece, place }) =>
        names.some((name) => name.test(piece.text))
          ? [{ piece, score: 100 - place - (piece.name ? 0 : 50) }]
          : []
      )
    }
    case "part": {
      const shared = files.map(
        ({ facts }) =>
          new Set(
            facts.items.filter(({ shared }) => shared).map(({ name }) => name)
          )
      )
      return all.map(({ piece, place }) => {
        const isShared = piece.name
          .split(", ")
          .some((name) => shared[place].has(name.split(".")[0]))
        const weight = isShared ? 3 : piece.name ? 2 : 0.4
        return { piece, score: weight / (1 + place * 0.3) }
      })
    }
    case "box":
    case "overview":
      return all.map(({ piece, place }) => ({
        piece,
        score: 100 - place * 10 - piece.from / 1e6,
      }))
  }
}

/** Everything an AI gets to explain something with. */
export function textFor(
  graph: Graph,
  target: Target,
  { name, files, room }: { name: string; files: Whole[]; room: number }
): string {
  const names: Names = new Map(
    files.map(({ path, facts }) => [
      path,
      facts.items
        .filter(({ shared, kind }) => shared && kind !== "method")
        .map(({ name }) => name),
    ])
  )
  const outline = outlineFor(graph, target, {
    name,
    names,
    room: room * OUTLINE,
  })
  const left = Math.max(1500, room - outline.length)
  const { text } = pack(
    piecesFor(graph, target, files),
    left,
    target.kind === "part" && files.length > 2 ? 0.4 : 1
  )
  return `${outline}\n<code>\n${text}\n</code>`
}

/** How many tokens explaining something takes, about. Worked out from the map alone, before anything is read. */
export function estimateFor(
  graph: Graph,
  target: Target,
  room: number,
  /** What is known about it from an open file. */
  lines?: number
): number {
  if (target.kind === "overview") {
    const texts = textsOf(graph).reduce(
      (sum, file) => sum + graph.files[file].size,
      0
    )
    if (!hasCode(graph)) return tokensOf(Math.min(room, texts)) + BESIDE
    const known = overviewText(graph, { name: "", room }).length * 1.4
    const readme = Math.min(readmeRoom(room), texts)
    const code = isLittle(graph) ? codeSize(graph) * 1.08 : 0
    return tokensOf(Math.min(room, known + readme + code)) + BESIDE
  }
  const outline = outlineFor(graph, target, {
    name: "",
    room: room * OUTLINE,
  }).length
  const wanted = wantedFiles(graph, target)
  /** Numbers in front of the lines, and no empty ones. */
  const whole = wanted.reduce(
    (sum, file) => sum + graph.files[file].size * 1.08,
    0
  )
  const request =
    target.kind === "request" ? findRequest(graph, target.name) : undefined
  const code = request
    ? request.steps.reduce(
        (sum, { line = 0, end = line, kind }) =>
          sum + (kind === "item" ? (end - line + 1) * 42 : 0),
        600
      )
    : target.kind === "table"
      ? Math.min(whole, wanted.length * 2200)
      : lines === undefined
        ? whole
        : Math.min(whole, lines * 60 + 2500)
  return tokensOf(outline + Math.min(code, room - outline)) + BESIDE
}
