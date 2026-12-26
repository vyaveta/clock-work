/** What happens when a request comes in: from its address through the functions that answer it, to tables and services. Pure. */
import { START, type Item, type Route } from "./facts"
import { kindOf, nameOf } from "./language"
import {
  tableFinder,
  type FileIn,
  type Linker,
  type Place,
  type TableNode,
} from "./link"
import { isDatabase, serviceAt, type Service } from "./services"

export type Step = {
  kind: "item" | "file" | "table" | "service" | "missing" | "request"
  name: string
  /** The place of its file, and the lines in it. */
  file?: number
  line?: number
  end?: number
  about?: string
}

export type RequestPath = {
  /** "GET", "PAGE", "TRPC", ..., "RUN": what happens when the file is started. */
  method: string
  path: string
  file: number
  line: number
  steps: Step[]
  /** From which step to which. The first step is what answers it. */
  links: [from: number, to: number][]
}

/** More than this can't be followed any more. */
const MOST = { requests: 1500, steps: 16, depth: 9, first: 6, each: 3 }

const joinPath = (...parts: string[]) =>
  `/${parts.join("/")}`.replace(/\/{2,}/g, "/").replace(/(?<=.)\/$/, "")

/** Numbers the steps as they happen: each with all that comes of it, before the next. */
function inOrder(
  steps: Step[],
  links: [from: number, to: number, order: number][]
): Pick<RequestPath, "steps" | "links"> {
  const after = steps.map((_, index) =>
    links
      .filter(([from]) => from === index)
      .sort((a, b) => a[2] - b[2])
      .map(([, to]) => to)
  )
  const places = new Map<number, number>()
  const visit = (index: number) => {
    if (places.has(index)) return
    places.set(index, places.size)
    after[index].forEach(visit)
  }
  visit(0)
  return {
    steps: [...places.keys()].map((index) => steps[index]),
    links: [...places.keys()].flatMap((index) =>
      after[index].map((to): [number, number] => [
        places.get(index)!,
        places.get(to)!,
      ])
    ),
  }
}

type Entry = Route & { file: number }

/** Every address, with what other files put before it. */
function entriesOf(files: FileIn[], linker: Linker): Entry[] {
  /** What is put before the routes of a file. */
  const before = new Map<number, { file: number; path: string }[]>()
  /** What a tRPC router is called in the one that holds it. */
  const called = new Map<number, string>()
  for (const [file, { facts }] of files.entries())
    for (const [path, name] of facts.mounts) {
      const place = linker.placeOf(file, name)
      const target =
        place?.kind === "item" || place?.kind === "file"
          ? place.file
          : linker.fileOf(file, name)
      if (target === undefined || target === file) continue
      if (/^[\w$]+$/.test(path) && !path.startsWith("/"))
        called.set(target, path)
      else before.set(target, [...(before.get(target) ?? []), { file, path }])
    }
  const prefixesOf = (file: number, seen: number[] = []): string[] => {
    const own = before.get(file)
    if (!own || seen.includes(file) || seen.length > 6) return [""]
    return own.flatMap(({ file: from, path }) =>
      prefixesOf(from, [...seen, file]).map((start) => `${start}/${path}`)
    )
  }
  return files.flatMap(({ path, facts }, file) => {
    if (kindOf(path) !== "code") return []
    return facts.routes.flatMap((route): Entry[] => {
      if (route.method === "TRPC") {
        const [, name] = route.path.split(".")
        const start = called.get(file)
        return [
          {
            ...route,
            file,
            path: start && name ? `${start}.${name}` : route.path,
          },
        ]
      }
      return prefixesOf(file)
        .slice(0, 4)
        .map((start) => ({ ...route, file, path: joinPath(start, route.path) }))
    })
  })
}

/** Programs that nobody asks something: what happens when they are started. */
function startsOf(files: FileIn[], imported: Set<number>): Entry[] {
  return files.flatMap(({ path, facts }, file) => {
    if (kindOf(path) !== "code" || imported.has(file)) return []
    const does = ({ uses, calls }: Item) => uses.length > 0 || calls
    const main =
      facts.items.find((item) => item.kind === "start" && does(item)) ??
      facts.items.find((item) => /^main$/i.test(item.name) && does(item))
    return main
      ? [{ method: "RUN", path, file, line: main.line, item: main.name }]
      : []
  })
}

/** "/users/:id" as something "/users/42" or "/users/*" fits. */
function patternOf(path: string) {
  const parts = path
    .split("/")
    .map((part) =>
      /^:.*\*$|^\*/.test(part)
        ? ".*"
        : /^[:{<]|\*/.test(part)
          ? "[^/]+"
          : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    )
  return new RegExp(`^${parts.join("/")}$`)
}

export function requestsOf(
  files: FileIn[],
  linker: Linker,
  tables: TableNode[],
  named: (service: Service) => Service
): RequestPath[] {
  const findTable = tableFinder(tables)
  const entries = entriesOf(files, linker)

  const procedures = new Map<string, number>()
  const answers: { pattern: RegExp; method: string; entry: number }[] = []
  for (const [entry, { method, path }] of entries.entries())
    if (method === "TRPC") procedures.set(path, entry)
    else if (method !== "PAGE")
      answers.push({ pattern: patternOf(path), method, entry })
  // One without a part that can be anything fits better.
  answers.sort((a, b) => a.pattern.source.length - b.pattern.source.length)
  /** The entry of this codebase that answers a call. */
  const answerTo = (call: string): number | undefined => {
    const [method, address] = [
      call.slice(0, call.indexOf(" ")),
      call.slice(call.indexOf(" ") + 1),
    ]
    if (method === "TRPC") return procedures.get(address)
    if (!address.startsWith("/")) return undefined
    // "/api/users*" is mostly "/api/users" with something that is only looked for.
    const plain = address.replace(/(?<=\w)\*$/, "").replace(/(?<=.)\/$/, "")
    const found = answers.filter(({ pattern }) => pattern.test(plain))
    return (
      found.find((answer) => answer.method === method) ??
      found.find((answer) => answer.method === "ANY")
    )?.entry
  }

  type Next = Place | { kind: "request"; entry: number }
  const keyOf = (next: Next) => {
    switch (next.kind) {
      case "item":
        return `${next.file} ${next.item.name}`
      case "file":
        return `${next.file}`
      case "table":
        return `t${next.table}`
      case "service":
        return `s${next.service.name}`
      case "missing":
        return `m${next.name}`
      case "request":
        return `r${next.entry}`
    }
  }

  const known = new Map<string, Next[]>()
  /** What an item uses, in order. */
  const nextOf = (file: number, item: Item): Next[] => {
    const key = `${file} ${item.name}`
    const before = known.get(key)
    if (before) return before
    // Something that uses itself in a circle ends here.
    known.set(key, [])
    const list: Next[] = []
    for (const use of item.uses) {
      const place = linker.placeOf(file, use)
      if (!place) continue
      if (place.kind === "item" && place.item.kind === "type") continue
      // "db" or "stripe" is only the way to a service: that is what is shown.
      const end = place.kind === "item" ? endOf(place) : undefined
      list.push(end ?? place)
    }
    for (const call of item.calls ?? []) {
      const entry = answerTo(call)
      const service = serviceAt(call.slice(call.indexOf(" ") + 1))
      if (entry !== undefined) list.push({ kind: "request", entry })
      else if (service) list.push({ kind: "service", service })
    }
    for (const name of item.tables ?? []) {
      const table = findTable(name)
      if (table !== undefined) list.push({ kind: "table", table })
    }
    const hasTable = list.some(({ kind }) => kind === "table")
    const seen = new Set<string>([key])
    const all = list
      .map((next) =>
        next.kind === "service"
          ? { ...next, service: named(next.service) }
          : next
      )
      // A table is in the database already.
      .filter(
        (next) =>
          !(hasTable && next.kind === "service" && isDatabase(next.service))
      )
      .filter((next) => {
        const own = keyOf(next)
        return !seen.has(own) && Boolean(seen.add(own))
      })
    known.set(key, all)
    return all
  }
  /** The service or table that something stands for that isn't a function. */
  const endOf = ({ file, item }: Extract<Place, { kind: "item" }>) => {
    let list: Next[] = [{ kind: "item", file, item }]
    for (let depth = 0; depth < 4 && list.length; depth++) {
      if (
        list.some((next) => next.kind === "item" && next.item.kind !== "value")
      )
        return undefined
      const next = list.flatMap((one) =>
        one.kind === "item" ? nextOf(one.file, one.item) : []
      )
      const end = next.find(
        ({ kind }) => kind === "service" || kind === "table"
      )
      if (end) return end
      list = next
    }
    return undefined
  }

  const itemOf = (file: number, name: string) =>
    files[file].facts.items.find((item) => item.name === name)
  /** Where an entry goes on. */
  const startOf = ({ file, item }: Entry): Place => {
    const own = itemOf(file, item)
    if (own) return { kind: "item", file, item: own }
    return (item ? linker.placeOf(file, item) : null) ?? { kind: "file", file }
  }
  const after = (next: Next): Next[] =>
    next.kind === "item"
      ? nextOf(next.file, next.item)
      : next.kind === "request"
        ? [startOf(entries[next.entry])]
        : []

  const costs = new Map<string, number>()
  const FAR = 99
  /** How far it is to where a path ends: at a table, or a service. */
  const costOf = (next: Next): number => {
    if (next.kind === "table") return 0
    if (next.kind === "service") return 1
    if (next.kind === "missing") return 3
    if (next.kind === "file") return FAR
    const key = keyOf(next)
    const before = costs.get(key)
    if (before !== undefined) return before
    // While it is being worked out, a circle leads nowhere.
    costs.set(key, FAR)
    const least = Math.min(FAR - 1, ...after(next).map(costOf))
    costs.set(key, least + 1)
    return least + 1
  }
  type Way = { other: Next; cost: number; order: number }
  /** What comes next, the ones that lead somewhere first. */
  const waysOf = (next: Next): Way[] =>
    after(next)
      .map((other, order) => ({ other, cost: costOf(other), order }))
      .sort((a, b) => a.cost - b.cost || a.order - b.order)
  /** Whether one that leads nowhere still says something about what happens. */
  const isTelling = (next: Next, from: number) =>
    next.kind === "file" ||
    (next.kind === "item" &&
      next.item.kind !== "value" &&
      (next.file !== from || next.item.uses.length > 0))

  const stepOf = (next: Next): Step => {
    switch (next.kind) {
      case "item": {
        const { name, line, end, about } = next.item
        return {
          kind: "item",
          name:
            name === "default" || name === START
              ? nameOf(files[next.file].path)
              : name,
          file: next.file,
          line,
          end,
          ...(about ? { about } : {}),
        }
      }
      case "file":
        return {
          kind: "file",
          name: nameOf(files[next.file].path),
          file: next.file,
          line: 1,
        }
      case "table": {
        const { name, file, line } = tables[next.table]
        return { kind: "table", name, file, line }
      }
      case "service":
        return {
          kind: "service",
          name: next.service.name,
          about: next.service.about,
        }
      case "missing":
        return { kind: "missing", name: next.name }
      case "request": {
        const { method, path, file, line } = entries[next.entry]
        return { kind: "request", name: `${method} ${path}`, file, line }
      }
    }
  }

  const pathOf = (entry: Entry): RequestPath => {
    const first = startOf(entry)
    const steps: Next[] = [first]
    const at = new Map([[keyOf(first), 0]])
    const links = new Map<string, [from: number, to: number, order: number]>()
    const link = (from: number, to: number, order: number) => {
      if (from !== to && !links.has(`${to} ${from}`))
        links.set(`${from} ${to}`, [from, to, order])
    }
    /** Adds a step, and the shortest way from there to where it ends. */
    const follow = (from: number, next: Next, order: number) => {
      let last = from
      let step: Next | undefined = next
      let place = order
      for (let depth = 0; step && depth < MOST.depth; depth++) {
        const key = keyOf(step)
        const before = at.get(key)
        if (before !== undefined) return link(last, before, place)
        const index = steps.push(step) - 1
        at.set(key, index)
        link(last, index, place)
        last = index
        const way: Way | undefined = waysOf(step)[0]
        step = way && way.cost < FAR ? way.other : undefined
        place = way?.order ?? 0
      }
    }

    // One that only hands over to another isn't where it splits up.
    let split = 0
    for (let only = waysOf(first); only.length === 1 && split < 3; split++) {
      const next = only[0].other
      if (at.has(keyOf(next)) || next.kind === "table") break
      at.set(keyOf(next), steps.push(next) - 1)
      link(steps.length - 2, steps.length - 1, 0)
      only = waysOf(next)
    }
    const from = steps.at(-1)!
    const start = steps.length - 1
    const file = from.kind === "item" ? from.file : entry.file
    const ways = waysOf(from)
    const leading = ways.filter(({ cost }) => cost < FAR).slice(0, MOST.first)
    const others = ways
      .filter(({ other, cost }) => cost >= FAR && isTelling(other, file))
      .slice(0, Math.max(0, 4 - leading.length))
    // What it does itself comes first, so that a long way can't leave it out.
    const isDirect = ({ cost }: Way) => (cost <= 1 ? 0 : 1)
    for (const { other, order } of [...leading, ...others].sort(
      (a, b) => isDirect(a) - isDirect(b) || a.order - b.order
    ))
      if (steps.length < MOST.steps) follow(start, other, order)
    // With room left, what else the steps do.
    for (let round = 1; round < MOST.each; round++)
      for (let index = 0; index < steps.length; index++) {
        if (index === start || steps.length >= MOST.steps) continue
        const way = waysOf(steps[index])[round]
        if (way && way.cost < FAR) follow(index, way.other, way.order)
      }
    const { method, path, line } = entry
    return {
      method,
      path,
      file: entry.file,
      line,
      ...inOrder(steps.map(stepOf), [...links.values()]),
    }
  }

  const found = entries.length
    ? entries
    : startsOf(
        files,
        new Set(
          linker.imports.flatMap((list, from) =>
            list.flatMap(({ resolved }) =>
              resolved.flatMap(({ target }) => {
                const to = target.kind === "file" ? linker.at(target.path) : -1
                return to >= 0 && to !== from ? [to] : []
              })
            )
          )
        )
      )
  return found.slice(0, MOST.requests).map(pathOf)
}
