/** Reads one file of a codebase: what it is made of, what it needs, what it answers and which tables it describes. Pure. */
import { NO_FACTS, unique, type Facts, type Settings } from "./facts"
import { familyOf, folderOf, kindOf, nameOf } from "./language"
import { lineStarts, lineAt, maskCode, shorten } from "./mask"
import { readJs } from "./read-js"
import { readOther } from "./read-other"
import { readPython } from "./read-python"
import { readTables } from "./read-tables"

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** JSON as people write it in settings: with comments, and commas at the end. */
function parsed(source: string): Record<string, unknown> {
  const { comments } = maskCode(source, { slash: true, quotes: `"` })
  let text = ""
  let at = 0
  for (const { start, end } of comments) {
    text += source.slice(at, start)
    at = end
  }
  text = (text + source.slice(at))
    .replace(/^\uFEFF/, "")
    .replace(/,(\s*[}\]])/g, "$1")
  try {
    const value: unknown = JSON.parse(text)
    return isObject(value) ? value : {}
  } catch {
    return {}
  }
}

const textOf = (value: unknown, most = 300) =>
  typeof value === "string" && value.trim()
    ? shorten(value.replace(/\s+/g, " ").trim(), most)
    : undefined

const keysOf = (...values: unknown[]) =>
  values.flatMap((value) => (isObject(value) ? Object.keys(value) : []))

/** What a settings file says that helps to understand the code. */
function settingsOf(path: string, source: string): Settings | undefined {
  const name = nameOf(path)
  if (name === "package.json" || name === "composer.json") {
    const file = parsed(source)
    return {
      name: textOf(file.name, 100),
      about: textOf(file.description),
      packages: keysOf(
        file.dependencies,
        file.devDependencies,
        file.require
      ).slice(0, 300),
    }
  }
  if (/^[jt]sconfig(?:\..+)?\.json$/.test(name)) {
    const { compilerOptions } = parsed(source)
    if (!isObject(compilerOptions)) return undefined
    const { baseUrl, paths } = compilerOptions
    const base = typeof baseUrl === "string" ? baseUrl : "."
    const aliases = isObject(paths)
      ? Object.entries(paths).flatMap(([start, places]) =>
          (Array.isArray(places) ? places : [])
            .filter((place): place is string => typeof place === "string")
            .map((place): [string, string] => [start, `${base}/${place}`])
        )
      : []
    // With a "baseUrl", "lib/db" is found from there.
    if (typeof baseUrl === "string") aliases.push(["*", `${base}/*`])
    return aliases.length ? { aliases: aliases.slice(0, 100) } : undefined
  }
  if (name === "go.mod") {
    const [, module] = /^module\s+(\S+)/m.exec(source) ?? []
    return module ? { name: module } : undefined
  }
  if (name === "pyproject.toml" || name === "Cargo.toml") {
    const text = (key: string) =>
      textOf(
        new RegExp(String.raw`^${key}\s*=\s*"([^"\n]*)"`, "m").exec(source)?.[1]
      )
    return { name: text("name"), about: text("description") }
  }
  return undefined
}

/** What a readme or another text says it is about: its first real paragraph. */
export function aboutText(source: string): string {
  const paragraphs = source
    .replace(/^\uFEFF?---\n[\s\S]*?\n---\n/, "")
    .replace(/```[\s\S]*?(?:```|$)|<!--[\s\S]*?-->/g, "")
    .split(/\n\s*\n/)
  for (const paragraph of paragraphs) {
    const text = paragraph
      .split("\n")
      // Titles, tables, lists and rules aren't sentences.
      .filter(
        (line) => !/^\s*(?:#|\||[-*+]\s|\d+\.\s|[=\-*_]{3,}\s*$)/.test(line)
      )
      .join(" ")
      .replace(/!\[[^\]]*\]\([^)]*\)|<[^>]+>/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_`>]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
    if (/\p{L}{2,}.*\s.*\p{L}{2,}/u.test(text)) return shorten(text, 300)
  }
  return ""
}

/** The title a readme starts with. */
export const titleOf = (source: string) =>
  shorten(
    (/^#\s+(.+)$/m.exec(source.replace(/```[\s\S]*?```/g, ""))?.[1] ?? "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>|[*_`#]+/g, "")
      .trim(),
    80
  )

/** Collections of MongoDB and Firestore are made by using them, so this is the only place that names them. */
function collectionsIn(source: string): Facts["tables"] {
  if (!/\bcollection\b/.test(source)) return []
  const starts = lineStarts(source)
  const found = new Map<string, number>()
  for (const { index, 1: name } of source.matchAll(
    /\bcollection\s*(?:<[^()]{0,200}>)?\(\s*(?:\w+\s*,\s*)?["'`]([\w.-]{2,60})["'`]/g
  ))
    if (!found.has(name)) found.set(name, index)
  return [...found].map(([name, index]) => ({
    name,
    line: lineAt(starts, index),
    fields: [],
    links: [],
  }))
}

export function factsOf(path: string, source: string): Facts {
  const kind = kindOf(path)
  if (kind === "docs") return { ...NO_FACTS, about: aboutText(source) }
  if (kind === "settings" || kind === "data") {
    const settings = settingsOf(path, source)
    return { ...NO_FACTS, ...(settings ? { settings } : {}) }
  }
  if (kind === "style") return NO_FACTS
  const family = familyOf(path)
  const facts =
    family === "js"
      ? readJs(path, source)
      : family === "python"
        ? readPython(source)
        : readOther(path, source)
  // What a test makes up isn't a table of the project.
  if (kind === "test") return facts
  const tables = [
    ...readTables(path, source),
    ...(family === "other" ? [] : collectionsIn(source)),
  ]
  // Migrations sit in a folder of their own, so that a schema in the code can go before them.
  return tables.length ? { ...facts, tables } : facts
}

/** Whether the tables in a file are steps on the way to how they are now, and not how they are. */
export const isMigration = (path: string) =>
  /(?:^|\/)(?:migrations?|migrate|drizzle|alembic|versions)\//i.test(
    folderOf(path)
  )

/** Every name another file could use to reach something in this one. */
export const namesOf = ({ items, exports }: Facts) =>
  unique([...items.map(({ name }) => name), ...Object.keys(exports)])
