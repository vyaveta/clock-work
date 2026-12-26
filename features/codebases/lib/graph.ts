/** The map of a codebase: which file uses which, what is missing, which services and tables there are. Pure. */
import { unique } from "./facts"
import { endingOf, familyOf, kindOf, languageOf, type Kind } from "./language"
import {
  linkerFor,
  tableFinder,
  tableLinksOf,
  tablesOf,
  type FileIn,
  type TableLink,
  type TableNode,
} from "./link"
import { isMigration } from "./read"
import { requestsOf, type RequestPath } from "./requests"
import {
  isOnlyShape,
  namerFor,
  packageOf,
  serviceAt,
  serviceOf,
} from "./services"

export type { FileIn, TableLink, TableNode } from "./link"

/** Goes up when the map is worked out differently, so that an older one can be told apart. */
export const VERSION = 1

export type GraphFile = {
  path: string
  kind: Kind
  language: string
  lines: number
  size: number
  hash: string
  /** What it says about itself. */
  about: string
}

/** Something that isn't among the files, with the places of those that use it. */
export type Outside = { name: string; about: string; by: number[] }

export type Graph = {
  version: number
  /** What the project says it is. */
  about: string
  files: GraphFile[]
  /** Which file uses which, by their places in `files`, and how many things of it. */
  links: [from: number, to: number, weight: number][]
  /** Files the code asks for that weren't added. */
  missing: Outside[]
  services: Outside[]
  packages: string[]
  tables: TableNode[]
  tableLinks: TableLink[]
  tableUses: [file: number, table: number][]
  requests: RequestPath[]
}

export const EMPTY: Graph = {
  version: VERSION,
  about: "",
  files: [],
  links: [],
  missing: [],
  services: [],
  packages: [],
  tables: [],
  tableLinks: [],
  tableUses: [],
  requests: [],
}

/** What files say about themselves is short, but not when there are thousands of them. */
const ABOUTS = 600_000

/** Which files are drawn. The others are only listed. A long row of migrations says less than the tables they make. */
export const isDrawn = ({ kind, path }: Pick<GraphFile, "kind" | "path">) =>
  kind === "code" && !isMigration(path)

export function graphOf(all: FileIn[]): Graph {
  const given = [...all].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0
  )
  const tables = tablesOf(given)
  const linker = linkerFor(given, tables)
  const find = tableFinder(tables)

  const links = new Map<string, number>()
  const loose = new Set<string>()
  const add = (from: number, to: number, weight: number) => {
    const key = `${from} ${to}`
    if (from !== to) links.set(key, (links.get(key) ?? 0) + weight)
  }
  const missing = new Map<string, Set<number>>()
  const services = new Map<string, { about: string; by: Set<number> }>()
  const packages = new Set<string>()
  const tableUses = new Set<string>()
  const note = <T>(map: Map<string, Set<T>>, name: string, by: T) => {
    const set = map.get(name)
    if (set) set.add(by)
    else map.set(name, new Set([by]))
  }
  const noteService = (name: string, about: string, by: number) => {
    const known = services.get(name) ?? { about, by: new Set<number>() }
    known.by.add(by)
    services.set(name, known)
  }

  for (const [index, { path, facts }] of given.entries()) {
    // What a test needs says nothing about how the program works.
    const isTest = kindOf(path) === "test"
    for (const { found, resolved } of linker.imports[index])
      for (const { target } of resolved) {
        if (target.kind === "file") {
          const to = linker.at(target.path)
          if (found.types) loose.add(`${index} ${to}`)
          else add(index, to, 1)
        } else if (found.types || isTest) continue
        else if (target.kind === "gone") note(missing, target.name, index)
        else {
          const service = serviceOf(target.name)
          if (!service) {
            const name = packageOf(
              target.name,
              familyOf(path) === "js" ? "js" : endingOf(path)
            )
            if (name) packages.add(name)
          } else if (
            !found.names.length ||
            found.names.some(([, name]) => !isOnlyShape(name))
          )
            noteService(service.name, service.about, index)
        }
      }
    for (const folder of linker.goFolders[index].gone)
      if (!isTest) note(missing, folder.replace(/\/$/, ""), index)

    for (const item of facts.items) {
      for (const use of item.uses) {
        const place = linker.placeOf(index, use)
        if (place?.kind === "item" || place?.kind === "file")
          add(index, place.file, 1)
        else if (place?.kind === "table") {
          add(index, tables[place.table].file, 1)
          if (!isTest) tableUses.add(`${index} ${place.table}`)
        }
      }
      if (isTest) continue
      for (const name of item.tables ?? []) {
        const table = find(name)
        if (table !== undefined) tableUses.add(`${index} ${table}`)
      }
      for (const call of item.calls ?? []) {
        const service = serviceAt(call.slice(call.indexOf(" ") + 1))
        if (service) noteService(service.name, service.about, index)
      }
    }
  }
  // Only descriptions of data are taken from a file: an arrow for that is better than a box on its own.
  const linked = new Set([...links.keys()].flatMap((key) => key.split(" ")))
  for (const key of loose) {
    const [from, to] = key.split(" ")
    if (
      !links.has(key) &&
      from !== to &&
      (!linked.has(from) || !linked.has(to))
    )
      links.set(key, 1)
  }

  const nameOf = namerFor(
    [...services].map(([name, { about }]) => ({ name, about }))
  )
  const named = new Map<string, Outside>()
  for (const [name, { about, by }] of services) {
    const service = nameOf({ name, about })
    const before = named.get(service.name)?.by ?? []
    named.set(service.name, { ...service, by: unique([...before, ...by]) })
  }

  const abouts = given.reduce((sum, { facts }) => sum + facts.about.length, 0)
  const files = given.map(
    ({ path, facts, lines, size, hash }): GraphFile => ({
      path,
      kind: kindOf(path),
      language: languageOf(path),
      lines,
      size,
      hash,
      about: abouts > ABOUTS ? "" : facts.about,
    })
  )
  const byUse = <T extends { by: number[]; name: string }>(list: T[]) =>
    list.sort((a, b) => b.by.length - a.by.length || (a.name < b.name ? -1 : 1))

  /** The settings at the top come first: they are about all of it. */
  const settings = given
    .filter(({ facts }) => facts.settings)
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length)
  const readme = given
    .filter(({ path }) => /(?:^|\/)readme\.[a-z]+$/i.test(path))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length)[0]

  return {
    version: VERSION,
    about:
      readme?.facts.about ||
      settings.find(({ facts }) => facts.settings?.about)?.facts.settings
        ?.about ||
      "",
    files,
    links: [...links].map(([key, weight]) => {
      const [from, to] = key.split(" ").map(Number)
      return [from, to, weight]
    }),
    missing: byUse(
      [...missing].map(([name, by]) => ({ name, about: "", by: [...by] }))
    ),
    services: byUse([...named.values()]),
    packages: unique([...packages])
      .sort()
      .slice(0, 300),
    tables,
    tableLinks: tableLinksOf(tables),
    tableUses: [...tableUses].map((key) => {
      const [file, table] = key.split(" ").map(Number)
      return [file, table]
    }),
    requests: requestsOf(given, linker, tables, nameOf),
  }
}
