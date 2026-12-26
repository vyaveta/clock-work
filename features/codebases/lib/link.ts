/** Finds out what a name in one file means in another: a function there, a table, a service, or something that is missing. Pure. */
import type { Facts, Import, Item, Table } from "./facts"
import { endingOf, familyOf, folderOf } from "./language"
import { isMigration } from "./read"
import { resolverFor, type Target } from "./resolve"
import { isOnlyShape, serviceOf, type Service } from "./services"

export type FileIn = {
  path: string
  facts: Facts
  lines: number
  size: number
  hash: string
}

export type TableNode = Omit<Table, "change"> & { file: number }

export type Place =
  | { kind: "item"; file: number; item: Item }
  | { kind: "file"; file: number }
  | { kind: "table"; table: number }
  | { kind: "service"; service: Service }
  | { kind: "missing"; name: string }

/* Tables */

const lower = (name: string) => name.toLowerCase()

/**
 * The tables as they are now. Migrations only say how they came to be, so they count when nothing else describes the
 * tables. Then each one changes what those before it made.
 */
export function tablesOf(files: FileIn[]): TableNode[] {
  const all = files.flatMap(({ path, facts }, file) =>
    facts.tables.map((table) => ({ table, file, old: isMigration(path), path }))
  )
  const isKnown = all.some(({ table, old }) => !old && table.fields.length > 0)
  const tables = new Map<string, TableNode>()
  const used = all
    .filter(({ old }) => !old || !isKnown)
    .sort(
      (a, b) =>
        Number(b.old) - Number(a.old) ||
        (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
    )
  for (const { table, file, old } of used) {
    const { change, ...rest } = table
    const key = lower(table.name)
    const before = tables.get(key)
    if (change === "gone") {
      // "drop table if exists" often stands right before it is made.
      if (before && (old || before.file === file)) tables.delete(key)
    } else if (change === "more") {
      if (!before) continue
      const has = new Set(before.fields.map(({ name }) => lower(name)))
      before.fields = [
        ...before.fields,
        ...rest.fields.filter(({ name }) => !has.has(lower(name))),
      ]
      before.links = [...before.links, ...rest.links]
    } else if (!before || (!before.fields.length && rest.fields.length) || old)
      tables.set(key, {
        ...rest,
        fields: [...rest.fields],
        links: [...rest.links],
        file,
      })
  }
  return [...tables.values()]
}

export type TableLink = { from: number; to: number; field: string; many?: true }

export function tableLinksOf(tables: TableNode[]): TableLink[] {
  const find = tableFinder(tables)
  const links = new Map<string, TableLink>()
  const exact = new Set<string>()
  const add = (from: number, { field, to, many }: Table["links"][number]) => {
    const target = find(to)
    if (target === undefined) return
    const pair = [from, target].sort((a, b) => a - b).join()
    if (many) {
      // Both sides name a relation. The one that holds the key says more.
      if (exact.has(pair) || links.has(`many ${pair}`)) return
      links.set(`many ${pair}`, { from, to: target, field, many })
    } else {
      exact.add(pair)
      links.delete(`many ${pair}`)
      links.set(`${from} ${target} ${field}`, { from, to: target, field })
    }
  }
  for (const [index, { links }] of tables.entries())
    for (const link of links) if (!link.many) add(index, link)
  for (const [index, { links }] of tables.entries())
    for (const link of links) if (link.many) add(index, link)
  return [...links.values()]
}

/** Finds a table by any of its names: "User", "users", "user". */
export function tableFinder(tables: Pick<TableNode, "name" | "also">[]) {
  const exact = new Map<string, number>()
  const loose = new Map<string, number>()
  const plain = (name: string) =>
    lower(name).replace(/_/g, "").replace(/s$/, "")
  for (const [index, { name, also }] of tables.entries())
    for (const own of [name, also ?? name]) {
      if (!exact.has(lower(own))) exact.set(lower(own), index)
      if (!loose.has(plain(own))) loose.set(plain(own), index)
    }
  return (name: string) => exact.get(lower(name)) ?? loose.get(plain(name))
}

/* Names */

/** Languages that can use each other's code are one group. */
const groupOf = (path: string) => {
  const ending = endingOf(path)
  if (/^(?:java|kts?|scala)$/.test(ending)) return "jvm"
  if (/^(?:c|h|cc|cpp|cxx|hpp|m)$/.test(ending)) return "c"
  return ending
}
/** There, a function on its own is found by its name. Elsewhere it is mostly a method, and many things have one called "save". */
const BY_FUNCTION = new Set(["c", "go", "rs", "sh", "bash", "lua", "ps1", "r"])

type Named = { target: Target; there: string }

export function linkerFor(files: FileIn[], tables: TableNode[]) {
  const resolve = resolverFor(files)
  const at = new Map(files.map(({ path }, index) => [path, index]))
  const items = files.map(
    ({ facts }) => new Map(facts.items.map((item) => [item.name, item]))
  )
  /** Each import with what it means. */
  const imports = files.map(({ path, facts }) =>
    facts.imports.map((found) => ({ found, resolved: resolve(path, found) }))
  )
  const names = imports.map((list) => {
    const map = new Map<string, Named>()
    for (const { resolved } of list)
      for (const { target, names } of resolved)
        for (const [here, there] of names)
          if (here !== "*" && !map.has(here)) map.set(here, { target, there })
    return map
  })
  /** Files that pass on everything of another. */
  const stars = imports.map((list) =>
    list.flatMap(({ found, resolved }) =>
      resolved.flatMap(({ target, names }) =>
        target.kind === "file" &&
        names.some(([here]) => here === "*") &&
        (found.again || familyOf(target.path) === "python")
          ? [at.get(target.path)!]
          : []
      )
    )
  )

  const tableItems = new Map<string, number>()
  for (const [index, { file, name, also }] of tables.entries())
    for (const own of [name, also ?? name])
      if (items[file].has(own)) tableItems.set(`${file} ${own}`, index)
  const ofItem = (file: number, item: Item): Place => {
    const table = tableItems.get(`${file} ${item.name.split(".")[0]}`)
    return table === undefined
      ? { kind: "item", file, item }
      : { kind: "table", table }
  }

  /** What `name` is in a file, seen from another. Null: it has no such thing. */
  function inside(
    file: number,
    name: string,
    member: string | undefined,
    depth: number
  ): Place | null {
    if (name === "*")
      return member
        ? inside(file, member, undefined, depth)
        : { kind: "file", file }
    const inner = files[file].facts.exports[name] ?? name
    const own = items[file]
    const item = (member && own.get(`${inner}.${member}`)) || own.get(inner)
    if (item) return ofItem(file, item)
    if (depth > 6) return null
    const imported = names[file].get(inner)
    if (imported) return through(imported, member, depth + 1)
    for (const next of stars[file]) {
      const found = next === file ? null : inside(next, name, member, depth + 1)
      if (found) return found
    }
    return null
  }

  function through(
    { target, there }: Named,
    member?: string,
    depth = 0
  ): Place | null {
    if (target.kind === "gone") return { kind: "missing", name: target.name }
    if (target.kind === "package") {
      const service = isOnlyShape(there) ? null : serviceOf(target.name)
      return service && { kind: "service", service }
    }
    const file = at.get(target.path)
    if (file === undefined) return null
    return inside(file, there, member, depth) ?? { kind: "file", file }
  }

  /* Languages in which a name is enough. */

  const byName = new Map<string, number[]>()
  const folders = new Map<string, number[]>()
  for (const [index, { path, facts }] of files.entries()) {
    const folder = folderOf(path)
    folders.set(folder, [...(folders.get(folder) ?? []), index])
    if (familyOf(path) !== "other") continue
    for (const { name } of facts.items) {
      const key = `${groupOf(path)} ${name}`
      const list = byName.get(key)
      if (list) list.push(index)
      else byName.set(key, [index])
    }
  }
  const goModules = files.flatMap(({ path, facts }) =>
    path.endsWith("go.mod") && facts.settings?.name
      ? [{ name: facts.settings.name, folder: folderOf(path) }]
      : []
  )
  /** The folders of the codebase whose packages a Go file imports, and those that aren't there. */
  const goFolders = files.map(({ path, facts }) => {
    const found: string[] = []
    const gone: string[] = []
    if (endingOf(path) === "go")
      for (const { from } of facts.imports) {
        const own = goModules.find(
          ({ name }) => from === name || from.startsWith(`${name}/`)
        )
        if (own) {
          const rest = from.slice(own.name.length + 1)
          const folder = `${own.folder}${rest}${rest ? "/" : ""}`
          ;(folders.has(folder) ? found : gone).push(folder)
          continue
        }
        const parts = from.split("/")
        if (goModules.length || !parts[0].includes(".")) continue
        for (let start = 3; start < parts.length; start++) {
          const folder = `${parts.slice(start).join("/")}/`
          if (!folders.has(folder)) continue
          found.push(folder)
          break
        }
      }
    return { found, gone }
  })

  function byNameFrom(file: number, name: string): Place | null {
    const { path } = files[file]
    const group = groupOf(path)
    if (!/^[A-Z]/.test(name) && !BY_FUNCTION.has(group)) return null
    let found = byName.get(`${group} ${name}`) ?? []
    if (group === "go") {
      const near = new Set([folderOf(path), ...goFolders[file].found])
      found = found.filter((other) => near.has(folderOf(files[other].path)))
    }
    if (found.length > 1) {
      const beside = found.filter(
        (other) => folderOf(files[other].path) === folderOf(path)
      )
      if (beside.length === 1) found = beside
    }
    if (found.length !== 1 || found[0] === file) return null
    return ofItem(found[0], items[found[0]].get(name)!)
  }

  /** What something that a file uses is: "findUser", "db.users", "UsersService.find". */
  function placeOf(file: number, use: string): Place | null {
    const [root, member] = use.split(".")
    const own = items[file].get(use) ?? items[file].get(root)
    if (own) return ofItem(file, own)
    const imported = names[file].get(root)
    if (imported) return through(imported, member)
    return familyOf(files[file].path) === "other"
      ? byNameFrom(file, root)
      : null
  }

  return {
    placeOf,
    /** The place of a file among the others. */
    at: (path: string) => at.get(path) ?? -1,
    imports,
    goFolders,
    folders,
    /** The file a name like "app.users.urls" means. */
    fileOf(file: number, from: string): number | undefined {
      const found: Import = { from, line: 0, names: [] }
      const target = resolve(files[file].path, found)[0]?.target
      return target?.kind === "file" ? at.get(target.path) : undefined
    },
  }
}

export type Linker = ReturnType<typeof linkerFor>
