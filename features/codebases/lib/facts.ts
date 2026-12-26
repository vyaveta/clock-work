/** What is found in one file by reading it, without an AI: what it takes from where, and what it is made of. */

export type Import = {
  /** As it is written: "./login", "@/lib/db", "stripe". */
  from: string
  line: number
  /** What each thing is called here, and what it is called there. "*" is all of it, "default" the main thing. */
  names: [here: string, there: string][]
  /** Only descriptions of data are taken, so nothing of it runs. */
  types?: true
  /** Passed on to whoever imports this file. */
  again?: true
}

export type ItemKind =
  | "function"
  | "component"
  | "class"
  | "method"
  | "type"
  | "value"
  /** What answers a request, written right where the request is named. */
  | "route"
  /** What runs as soon as the file is loaded. */
  | "start"

export type Item = {
  name: string
  kind: ItemKind
  line: number
  end: number
  /** What the comment above it says. */
  about?: string
  /** Other files can use it. */
  shared?: true
  /** What it uses, in order: other items of the file, and what was imported, like "db" or "users.find". */
  uses: string[]
  /** Names in its queries. Some of them are tables. */
  tables?: string[]
  /** Addresses it calls: "POST /api/login", "ANY https://api.stripe.com/v1". */
  calls?: string[]
}

export type Route = {
  /** "GET", "POST", ..., "ANY", "PAGE" for a page, "TRPC" for a procedure. */
  method: string
  path: string
  line: number
  /** What answers it: the name of an item here, or of something that was imported. */
  item: string
}

export type Field = { name: string; type: string; key?: true }

export type Table = {
  name: string
  /** What else it is called: in the code, or in the database. */
  also?: string
  line: number
  fields: Field[]
  /** `to`: a table, by either of its names. */
  links: { field: string; to: string; many?: true }[]
  /** Only a change to a table that is made somewhere else: more fields, or that it is dropped. */
  change?: "more" | "gone"
}

/** What a settings file says about finding other files. */
export type Settings = {
  /** What a package of the codebase is called. */
  name?: string
  /** What the project says it is. */
  about?: string
  /** What an import can start with, and where that is: ["@/*", "./src/*"]. */
  aliases?: [start: string, place: string][]
  packages?: string[]
}

export type Facts = {
  /** What the file says about itself. */
  about: string
  imports: Import[]
  items: Item[]
  routes: Route[]
  tables: Table[]
  /** What others call something here, when it has another name inside: { default: "LoginPage" }. */
  exports: Record<string, string>
  /** Other routes that are put under an address: ["/api/users", "usersRouter"]. */
  mounts: [path: string, name: string][]
  settings?: Settings
}

/** The name of what runs right away. Nothing in code can be called this. */
export const START = "(start)"

export const NO_FACTS: Facts = {
  about: "",
  imports: [],
  items: [],
  routes: [],
  tables: [],
  exports: {},
  mounts: [],
}

/** More of these than a person could read says nothing any more, and has to fit in a database. */
export const MOST = { items: 400, uses: 48, imports: 200, fields: 120 }

export const unique = <T>(list: T[]): T[] => [...new Set(list)]
