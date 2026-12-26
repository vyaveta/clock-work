/** Reads JavaScript and TypeScript, also in Vue, Svelte and Astro files, without running any of it. Pure. */
import {
  MOST,
  START,
  unique,
  type Facts,
  type Import,
  type Item,
  type ItemKind,
  type Route,
} from "./facts"
import { endingOf } from "./language"
import {
  commentsAbove,
  lineAt,
  lineStarts,
  maskCode,
  textAt,
  type Style,
} from "./mask"
import { pageRoute } from "./pages"

const JS: Style = { slash: true, quotes: `"'`, backtick: "code", regex: true }

/** Used everywhere, so using them says nothing about what a piece of code is for. */
const EVERYDAY =
  /^(?:react|react-dom|next|zod|yup|clsx|classnames|tailwind-merge|class-variance-authority|lucide-react|react-icons|lodash|date-fns|dayjs|radix-ui|@radix-ui|@tanstack|@heroicons|vue|svelte|solid-js|@angular|rxjs|prop-types|server-only|client-only)(?:[/.-]|$)|^node:|^@\/components\/ui\//

const blank = (text: string) => text.replace(/[^\n]/g, " ")

/** The scripts of a file that also has a template and styles in it. */
function scriptsOf(path: string, source: string) {
  if (!/^(?:vue|svelte|astro)$/.test(endingOf(path))) return source
  let kept = ""
  let at = 0
  for (const { index, 1: open = "", 2: script = "", 3: top } of source.matchAll(
    /(<script\b[^>]*>)([\s\S]*?)<\/script>|^---\n([\s\S]*?)\n---/g
  )) {
    const start = index + (top === undefined ? open.length : 4)
    const inner = top ?? script
    kept += blank(source.slice(at, start)) + inner
    at = start + inner.length
  }
  return kept + blank(source.slice(at))
}

/* What it takes from other files. */

function namesIn(list: string) {
  const all = list
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
  const values = all.filter((part) => !/^type\s/.test(part))
  const names = values.flatMap((part): Import["names"] => {
    const [, there, here = there] =
      /^([\w$]+)(?:\s*(?:as|:)\s*([\w$]+))?/.exec(part) ?? []
    return there ? [[here, there]] : []
  })
  return { names, types: all.length > 0 && !values.length }
}

const IMPORT =
  /(?<![\w$.])import\s+(type\s+)?(?:([\w$]+)\s*,?\s*)?(?:\*\s*as\s+([\w$]+)|\{([^{}]*)\})?\s*from\s*["']/g
const PASS_ON =
  /(?<![\w$.])export\s+(type\s+)?(?:\*(?:\s*as\s+([\w$]+))?|\{([^{}]*)\})\s*from\s*["']/g
const BARE = /(?<![\w$.])import\s*["']/g
const LOADED =
  /(?:(?:const|let|var)\s+(?:([\w$]+)|\{([^{}]*)\})\s*=\s*(?:await\s+)?)?(?<![\w$.])(?:import|require)\s*\(\s*["'`]/g

function importsIn(code: string, source: string, starts: number[]): Import[] {
  const imports: (Import & { at: number })[] = []
  const add = (
    match: RegExpExecArray,
    names: Import["names"],
    marks: { types?: true; again?: true } = {}
  ) => {
    const from = textAt(source, match.index + match[0].length - 1)
    // One that is put together while it runs could be anything.
    if (from && !from.includes("*"))
      imports.push({
        at: match.index,
        from,
        line: lineAt(starts, match.index),
        names,
        ...marks,
      })
  }
  const only = (types: unknown) => (types ? { types: true as const } : {})

  for (const match of code.matchAll(IMPORT)) {
    const [, type, main, all, some = ""] = match
    const { names, types } = namesIn(some)
    if (all) names.unshift([all, "*"])
    if (main) names.unshift([main, "default"])
    add(match, names, only(type || (types && !main)))
  }
  for (const match of code.matchAll(PASS_ON)) {
    const [, type, all = "*", some] = match
    const { names, types } = namesIn(some ?? "")
    add(match, some === undefined ? [[all, "*"]] : names, {
      ...only(type || types),
      again: true,
    })
  }
  for (const match of code.matchAll(BARE)) add(match, [])
  for (const match of code.matchAll(LOADED)) {
    const [, all, some = ""] = match
    add(match, all ? [[all, "*"]] : namesIn(some).names)
  }
  return imports
    .sort((a, b) => a.at - b.at)
    .slice(0, MOST.imports)
    .map(({ at, ...found }) => (void at, found))
}

/* What it is made of. */

/** The code of something, and where it is. `text` is without comments and what is in strings. */
type Piece = { start: number; end: number; text: string }

/**
 * The lines on which something starts that isn't inside of anything. Told by how lines are indented, or by the brackets
 * where nobody indented them.
 */
function topLines(code: string): number[] {
  let depth = 0
  const written = code.split("\n").flatMap((text, number) => {
    const before = depth
    for (const char of text)
      if (char === "{") depth++
      else if (char === "}") depth = Math.max(0, depth - 1)
    const indent = text.search(/\S/)
    return indent < 0 ? [] : [{ text, number, depth: before, indent }]
  })
  const least = written.reduce(
    (min, { indent }) => Math.min(min, indent),
    Infinity
  )
  const inner = written.filter(
    ({ text, depth }) => depth > 0 && !/^\s*[)\]}]/.test(text)
  )
  const indented =
    inner.filter(({ indent }) => indent > least).length >= inner.length * 0.8
  return written
    .filter(
      ({ text, depth, indent }) =>
        (indented ? indent === least : depth === 0) &&
        /^\s*[\w$@("'`[!;]/.test(text)
    )
    .map(({ number }) => number)
}

/** The code from each of these lines to the next. What starts with an "@" belongs to what is under it. */
function piecesAt(
  code: string,
  starts: number[],
  lines: number[],
  until: number
): Piece[] {
  const own = lines.filter((_, index) => {
    const before = lines[index - 1]
    return (
      before === undefined ||
      !/^\s*@/.test(code.slice(starts[before], starts[before] + 80))
    )
  })
  return own.map((line, index) => {
    const next = own[index + 1]
    const from = starts[line]
    const all = code.slice(from, next === undefined ? until : starts[next])
    const text = all.trim()
    const start = from + all.indexOf(text)
    return { start, end: start + text.length, text }
  })
}

/** Where a class or a method starts, after what stands above it with an "@". */
function afterMarks(text: string): string {
  let rest = text
  while (rest.startsWith("@")) {
    const name = /^@[\w$.]+\s*/.exec(rest)
    if (!name) break
    const at = name[0].length
    rest = rest.slice(rest[at] === "(" ? closing(rest, at) + 1 : at).trimStart()
  }
  return rest
}

/** Where the bracket that opens at `at` closes. */
function closing(code: string, at: number): number {
  let depth = 0
  for (let index = at; index < code.length; index++) {
    const char = code[index]
    if (char === "(" || char === "[" || char === "{") depth++
    else if (char === ")" || char === "]" || char === "}")
      if (!--depth) return index
  }
  return code.length
}

const FUNCTION =
  /^(export\s+)?(default\s+)?(?:declare\s+)?(?:async\s+)?function\b\s*\*?\s*([\w$]+)?/
const CLASS =
  /^(export\s+)?(default\s+)?(?:declare\s+)?(?:abstract\s+)?class\b\s*(?!extends\b)([\w$]+)?/
const TYPE =
  /^(export\s+)?(?:declare\s+)?(?:interface|type|enum|const\s+enum|namespace)\s+([\w$]+)/
const VALUE =
  /^(export\s+)?(?:declare\s+)?(?:const|let|var)\s+([\w$]+)\s*(?::|=(?!=))/
const MAIN = /^export\s+default\s+/
const COMMON_JS = /^(?:module\.)?exports(?:\.([\w$]+))?\s*=(?!=)\s*/
/** What was read as an import, or as the names for others. */
const NOTHING =
  /^(?:import\b(?!\s*\()|export\s*(?:type\s*)?[*{]|(?:const|let|var)\s+(?:[\w$]+|\{[^{}]*\})\s*=\s*(?:await\s+)?(?:require|import)\s*\()/

const METHOD =
  /^(?:(?:public|private|protected|static|async|override|readonly|abstract|get|set|accessor)\s+)*\*?\s*(#?[\w$]+)\s*[?!]?(?:(?:<[^()]*>)?\s*\(|(?:\s*:[^=]*)?\s*=\s*(?:async\s*)?(?:\(|[\w$]+\s*=>))/
/** Words that look like a method, but aren't. */
const NOT_A_METHOD =
  /^(?:if|for|while|switch|catch|return|function|await|super|do|else|new|throw|typeof|with|constructor)$/

const hasFunction = (text: string) => /=>|\bfunction\b/.test(text)

/** "betterAuth({ … })" makes something with settings. It isn't a function, although there can be some in the settings. */
const isMade = (text: string) => {
  const maker =
    /^[^=]*=\s*(?:await\s+)?(new\s+)?([\w$.]+)\s*(?:<[^()]*>\s*)?\(\s*(\{)?/.exec(
      text
    )
  return Boolean(
    maker &&
    (maker[1] || maker[3]) &&
    !/function|handler|component|hook|middleware|action|procedure|query|mutation/i.test(
      maker[2]
    )
  )
}

/** The names a class gives to other classes it works with: "this.users" is a "UsersService". */
function helpersOf(text: string): Map<string, string> {
  const given = text.matchAll(
    /(?:private|public|protected|readonly)\s+(?:readonly\s+)?([\w$]+)\s*[?!]?:\s*([A-Z][\w$]*)/g
  )
  const made = text.matchAll(
    /(?:this\.)?(#?[\w$]+)\s*(?::\s*[\w$<>]+\s*)?=\s*(?:new\s+|inject\(\s*)([A-Z][\w$]*)/g
  )
  return new Map(
    [...given, ...made].map(([, name, type]): [string, string] => [name, type])
  )
}

type Found = Piece & {
  name: string
  kind: ItemKind
  shared?: true
  /** The class it is in. */
  self?: string
  helpers?: Map<string, string>
}

function methodsOf(
  { name, start, end, text }: Found,
  code: string,
  starts: number[]
): Found[] {
  const helpers = helpersOf(text)
  const lines = text.split("\n")
  const open = lines.findIndex((line) => /\{\s*$/.test(line))
  if (open < 0) return []
  const indent = lines
    .slice(open + 1)
    .find((line) => /\S/.test(line))
    ?.search(/\S/)
  const first = lineAt(starts, start) - 1
  const members = lines.flatMap((line, index) =>
    index > open && line.search(/\S/) === indent && /^\s*[\w$@#*]/.test(line)
      ? [first + index]
      : []
  )
  return piecesAt(code, starts, members, end).flatMap((member): Found[] => {
    const method = METHOD.exec(afterMarks(member.text))?.[1]
    return method && !NOT_A_METHOD.test(method)
      ? [
          {
            ...member,
            name: `${name}.${method}`,
            kind: "method",
            self: name,
            helpers,
          },
        ]
      : []
  })
}

/* What it does: which names it uses, which tables, and whom it calls. */

const NAME =
  /(?<![\w$.#])(#?[A-Za-z_$][\w$]*)(?:\s*[?!]?\.\s*(#?[A-Za-z_$][\w$]*))?(?:\s*[?!]?\.\s*([A-Za-z_$][\w$]*))?(?!\s*:(?!:))/g

/** What a piece of code uses of the names that mean something in this file, in order. */
function usesIn(
  { text, self, helpers }: Pick<Found, "text" | "self" | "helpers">,
  known: Set<string>
): string[] {
  const uses: string[] = []
  for (const [, root, member, more] of text.matchAll(NAME)) {
    if (root === "this" && member) {
      const helper = helpers?.get(member)
      if (helper) uses.push(more ? `${helper}.${more}` : helper)
      else if (self) uses.push(`${self}.${member}`)
    } else if (known.has(root)) uses.push(member ? `${root}.${member}` : root)
  }
  return unique(uses)
}

const PRISMA =
  /\.\s*([A-Za-z_]\w*)\s*\.\s*(?:find(?:Many|First|Unique)(?:OrThrow)?|create(?:Many(?:AndReturn)?)?|update(?:Many)?|upsert|delete(?:Many)?|count|aggregate|groupBy)\s*\(/g
const COLLECTION =
  /\bcollection\s*(?:<[^()]{0,200}>)?\(\s*(?:\w+\s*,\s*)?["'`]([\w.-]{2,60})["'`]/g
const SQL =
  /\b(?:from|join|into|update)\s+(?:only\s+)?["`[]?(?:[a-z_]\w*["`\]]?\.["`[]?)?([a-z_]\w*)/gi

/** Names in database queries. Which of them are tables is known once all files are read. */
export function tablesIn(code: string, source: string): string[] {
  const names = [...code.matchAll(PRISMA), ...source.matchAll(COLLECTION)].map(
    ([, name]) => name
  )
  if (/\b(?:select|insert|update|delete)\b/i.test(source))
    for (const [, name] of source.matchAll(SQL)) names.push(name)
  return unique(names).slice(0, MOST.uses)
}

const REQUEST =
  /(?<![\w$])(?:fetch|\$fetch|ofetch|useFetch|useSWR|axios|ky|got|request|(?:axios|ky|got|http|https|client|api|apiClient|httpClient|instance)\s*\.\s*(get|post|put|patch|delete|request))\s*(?:<[^()]*>)?\(\s*["'`]/gi
const TRPC_CALL =
  /\b(?:trpc|api|client|utils)\s*\.\s*([\w$]+)\s*\.\s*([\w$]+)\s*\.\s*(?:use(?:Suspense)?(?:Infinite)?(?:Query|Mutation|Subscription)|query|mutate|queryOptions|mutationOptions|infiniteQueryOptions|subscribe)\b/g

/** Addresses that are kept under a name: `const API = "https://api.telegram.org"`. */
function addressesIn(code: string, source: string): Map<string, string> {
  const found = new Map<string, string>()
  for (const match of code.matchAll(
    /(?<![\w$])(?:const|let|var)\s+([\w$]+)\s*(?::\s*string\s*)?=\s*["'`]/g
  )) {
    const text = textAt(source, match.index + match[0].length - 1)
    if (/^(?:https?:\/\/|\/)[^\s*]+$/.test(text))
      found.set(match[1], text.replace(/\/$/, ""))
  }
  return found
}

/** The addresses a piece of code calls. */
function callsIn(
  { text, start }: Piece,
  { source, addresses }: Pick<Context, "source" | "addresses">
): string[] {
  const calls: string[] = []
  for (const match of text.matchAll(REQUEST)) {
    const place = start + match.index + match[0].length - 1
    const name = /^`\$\{([\w$]+)\}/.exec(source.slice(place, place + 60))?.[1]
    // "`${BASE}/users`" is about "/users", wherever that is.
    const address = textAt(source, place)
      .split(/[?#]/)[0]
      .replace(/^\*(?=\/|$)/, (name && addresses.get(name)) ?? "")
    if (!/^(?:\/|https?:\/\/)/.test(address)) continue
    const open = text.lastIndexOf("(", place - start)
    const named = /\bmethod\s*:\s*["'`]/.exec(
      text.slice(open, closing(text, open))
    )
    const method = /^(?:get|post|put|patch|delete)$/i.test(match[1] ?? "")
      ? match[1]
      : named
        ? textAt(source, start + open + named.index + named[0].length - 1)
        : "GET"
    calls.push(`${method.toUpperCase()} ${address}`)
  }
  for (const [, router, name] of text.matchAll(TRPC_CALL))
    calls.push(`TRPC ${router}.${name}`)
  return unique(calls).slice(0, MOST.uses)
}

type Context = {
  source: string
  starts: number[]
  /** The names that mean something in this file. */
  known: Set<string>
  addresses: Map<string, string>
}

/** An item with everything it does. */
function itemOf(found: Found, context: Context): Item {
  const { source, starts, known } = context
  const { name, kind, shared, start, end, text, self } = found
  const line = lineAt(starts, start)
  const base: Item = {
    name,
    kind,
    line,
    end: Math.max(line, lineAt(starts, Math.max(start, end - 1))),
    ...(shared ? { shared } : {}),
    uses: [],
  }
  if (kind === "type") return base
  base.uses = usesIn(found, known)
    .filter((use) => use !== name && (self || use.split(".")[0] !== name))
    .slice(0, MOST.uses)
  // What a class does is in its methods.
  if (kind === "class") return base
  const tables = tablesIn(text, source.slice(start, end))
  const calls = callsIn(found, context)
  if (tables.length) base.tables = tables
  if (calls.length) base.calls = calls
  return base
}

/* What answers requests. */

/** The arguments of a call, each on its own. */
function argumentsOf(text: string): string[] {
  const list: string[] = []
  let depth = 0
  let from = 0
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if ("([{".includes(char)) depth++
    else if (")]}".includes(char)) depth--
    else if (char === "," && !depth) {
      list.push(text.slice(from, index))
      from = index + 1
    }
  }
  return [...list, text.slice(from)].map((part) => part.trim()).filter(Boolean)
}

/** What a server, or a part of one, is usually called. */
const SERVER_NAME =
  "[\\w$]*(?:app|router|server|api|routes?|fastify|hono|express|koa|instance)[\\w$]*"
/** Whatever it is called, this makes one. */
const MAKES_SERVER =
  /(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?::[^=;\n]{0,120})?=\s*(?:await\s+)?(?:new\s+)?(?:express(?:\s*\.\s*Router)?|(?:Koa|Express|Hono)?Router|createRouter|(?:OpenAPI)?Hono|[fF]astify|Elysia|polka)\s*(?:<[^()]*>)?\(/g

const serverCalls = (code: string) => {
  const names = [...code.matchAll(MAKES_SERVER)].map(([, name]) =>
    name.replace(/\$/g, "\\$&")
  )
  return new RegExp(
    `(?<![\\w$.])(await\\s+)?(?:${[SERVER_NAME, ...unique(names)].join("|")})\\s*\\.\\s*(get|post|put|patch|delete|all|use|route)\\s*(?:<[^()]*>)?\\(\\s*["'\`]`,
    "gi"
  )
}

const methodName = (word: string) => word.toUpperCase().replace("ALL", "ANY")

/** Routes as Express, Fastify, Hono and the like write them: `app.get("/users", listUsers)`. */
function serverRoutes(code: string, source: string) {
  const routes: (Piece & { method: string; path: string; at: number })[] = []
  const mounts: Facts["mounts"] = []
  const add = (method: string, path: string, at: number, open: number) => {
    const end = closing(code, open) + 1
    const text = code.slice(open, end)
    routes.push({
      method: methodName(method),
      path,
      at,
      start: open,
      end,
      text,
    })
    return end
  }
  for (const match of code.matchAll(serverCalls(code))) {
    const [whole, awaited, word] = match
    const quote = match.index + whole.length - 1
    const path = textAt(source, quote)
    if (awaited || !/^[/*]/.test(path)) continue
    const open = code.lastIndexOf("(", quote)
    const end = closing(code, open)
    const rest = argumentsOf(code.slice(open + 1, end)).slice(1)
    const last = rest.at(-1) ?? ""
    const method = word.toLowerCase()
    if (method === "use") {
      const name = /^[\w$.]+/.exec(last)?.[0]
      if (name && !hasFunction(last)) mounts.push([path, name])
    } else if (method === "route") {
      // Hono puts other routes under an address with it: app.route("/users", users)
      if (/^[\w$.]+$/.test(last)) mounts.push([path, last])
      // router.route("/users").get(list).post(create)
      const next = /\s*\.\s*(get|post|put|patch|delete|all)\s*\(/y
      next.lastIndex = end + 1
      for (let more = next.exec(code); more; more = next.exec(code))
        next.lastIndex = add(more[1], path, more.index, next.lastIndex - 1)
    }
    // `api.get("/users", { params })` asks a server. It isn't one.
    else if (last && !last.startsWith("{")) add(method, path, match.index, open)
  }
  return { routes, mounts }
}

/** Routes that are methods of a class with "@Controller", as NestJS has them. */
function controllerRoutes(found: Found[], source: string, starts: number[]) {
  const routes: Route[] = []
  const pathAfter = (item: Found, match: RegExpExecArray) =>
    match.at(-1)
      ? textAt(source, item.start + match.index + match[0].length - 1)
      : ""
  for (const item of found) {
    const controller =
      item.kind === "class" && /@Controller\s*\(\s*(["'`])?/.exec(item.text)
    if (!controller) continue
    const under = pathAfter(item, controller)
    for (const method of found) {
      if (method.self !== item.name) continue
      const asked = /@(Get|Post|Put|Patch|Delete|All)\s*\(\s*(["'`])?/.exec(
        method.text
      )
      if (asked)
        routes.push({
          method: methodName(asked[1]),
          path: `/${under}/${pathAfter(method, asked)}`
            .replace(/\/{2,}/g, "/")
            .replace(/(?<=.)\/$/, ""),
          line: lineAt(starts, method.start),
          item: method.name,
        })
    }
  }
  return routes
}

/** The procedures of a tRPC router, each with its own piece of code. */
function proceduresOf(router: Found): Found[] {
  if (!/\b\w*[rR]outer\s*\(\s*\{/.test(router.text)) return []
  const names = [
    ...router.text.matchAll(/^[^\S\n]*([\w$]+)\s*:\s*[\w$.]*[pP]rocedure\b/gm),
  ]
  return names.map((match, index) => {
    const from = match.index + match[0].search(/\S/)
    const text = router.text.slice(from, names[index + 1]?.index).trimEnd()
    const start = router.start + from
    return {
      name: `${router.name.replace(/Router$/, "")}.${match[1]}`,
      kind: "route",
      start,
      end: start + text.length,
      text,
    }
  })
}

export function readJs(path: string, source: string): Facts {
  const { code, comments } = maskCode(scriptsOf(path, source), JS)
  const starts = lineStarts(source)
  const imports = importsIn(code, source, starts)
  const exports: Record<string, string> = {}
  for (const [, list] of code.matchAll(
    /(?<![\w$.])export\s*\{([^{}]*)\}(?!\s*from\b)/g
  ))
    for (const [outside, inside] of namesIn(list).names)
      exports[outside] = inside

  const isView = /^(?:tsx|jsx|vue|svelte|astro)$/.test(endingOf(path))
  const kindOf = (name: string, runs: boolean): ItemKind =>
    !runs
      ? "value"
      : isView && /^[A-Z][a-z\d]/.test(name)
        ? "component"
        : "function"

  const found: Found[] = []
  const loose: Piece[] = []
  for (const piece of piecesAt(code, starts, topLines(code), code.length)) {
    const text = afterMarks(piece.text)
    if (NOTHING.test(text)) continue
    const add = (name: string, kind: ItemKind, shared: unknown) => {
      const item: Found = {
        ...piece,
        name,
        kind,
        ...(shared ? { shared: true } : {}),
      }
      found.push(item)
      return item
    }
    const runs = hasFunction(text.slice(0, 1500))
    let head: RegExpExecArray | null
    if ((head = FUNCTION.exec(text))) {
      const [, shared, main, name = "default"] = head
      if (main) exports.default = name
      add(name, kindOf(name, true), shared)
    } else if ((head = CLASS.exec(text))) {
      const [, shared, main, name = "default"] = head
      if (main) exports.default = name
      const item = add(name, "class", shared)
      item.helpers = helpersOf(piece.text)
      found.push(...methodsOf(item, code, starts))
    } else if ((head = TYPE.exec(text))) add(head[2], "type", head[1])
    else if ((head = VALUE.exec(text))) {
      const item = add(head[2], kindOf(head[2], runs && !isMade(text)), head[1])
      found.push(...proceduresOf(item))
    } else if ((head = MAIN.exec(text))) {
      const name = /^([\w$]+)\s*;?$/.exec(text.slice(head[0].length))?.[1]
      exports.default = name ?? "default"
      if (!name) add("default", kindOf("default", runs), true)
    } else if ((head = COMMON_JS.exec(text))) {
      const rest = text.slice(head[0].length)
      const name = head[1] ?? "default"
      const same = /^([\w$]+)\s*;?$/.exec(rest)?.[1]
      const list = head[1] ? undefined : /^\{([^{}]*)\}\s*;?$/.exec(rest)?.[1]
      if (same) exports[name] = same
      else if (list !== undefined)
        for (const [inside, outside] of namesIn(list).names)
          exports[outside] = inside
      else add(name, kindOf(name, runs), true)
    } else loose.push(piece)
  }

  const server = serverRoutes(code, source)
  // A router made of routers: "users: usersRouter".
  for (const { kind, text } of found)
    if (kind !== "method" && /\b\w*[rR]outer\s*\(\s*\{/.test(text))
      for (const [, key, name] of text.matchAll(
        /(?<=[{,\n])\s*([\w$]+)\s*:\s*([\w$]*[rR]outer[\w$]*)\s*(?=[,}\n])/g
      ))
        server.mounts.push([key, name])
  const routes: Route[] = server.routes.map(({ method, path, at }) => ({
    method,
    path,
    line: lineAt(starts, at),
    item: `${method} ${path}`,
  }))
  for (const { method, path, start, end, text } of server.routes)
    found.push({ start, end, text, name: `${method} ${path}`, kind: "route" })
  routes.push(...controllerRoutes(found, source, starts))
  for (const { name, kind, start } of found)
    if (kind === "route" && /^[\w$]+\.[\w$]+$/.test(name))
      routes.push({
        method: "TRPC",
        path: name,
        line: lineAt(starts, start),
        item: name,
      })

  const known = new Set([
    ...imports.flatMap(({ from, names, types }) =>
      types || EVERYDAY.test(from) ? [] : names.map(([here]) => here)
    ),
    ...found.flatMap(({ name, kind }) =>
      kind === "type" || kind === "method" ? [] : [name]
    ),
  ])
  const outside = new Set(Object.values(exports))
  const above = commentsAbove(source, comments)
  found.sort((a, b) => a.start - b.start || b.end - a.end)

  const context = {
    source,
    starts,
    known,
    addresses: addressesIn(code, source),
  }
  const items = new Map<string, Item>()
  for (const piece of found.slice(0, MOST.items)) {
    const item = itemOf(piece, context)
    const about = above.of(piece.start)
    if (about) item.about = about
    if (outside.has(item.name)) item.shared = true
    const other = items.get(item.name)
    // A function that is described several times is written out once.
    if (!other || item.end - item.line > other.end - other.line)
      items.set(item.name, item)
  }

  // What runs right away, without having a name.
  const running = loose.filter(
    ({ text, start, end }) =>
      !/^["'`\s;]*$/.test(text) &&
      !server.routes.some((route) => route.at >= start && route.end <= end)
  )
  if (running.length) {
    const all = running.map((piece) =>
      itemOf({ ...piece, name: START, kind: "start" }, context)
    )
    const join = (lists: (string[] | undefined)[]) =>
      unique(lists.flatMap((list) => list ?? [])).slice(0, MOST.uses)
    const uses = join(all.map((item) => item.uses))
    const tables = join(all.map((item) => item.tables))
    const calls = join(all.map((item) => item.calls))
    if (uses.length || calls.length || tables.length || !items.size)
      items.set(START, {
        name: START,
        kind: "start",
        line: all[0].line,
        end: all.at(-1)!.end,
        uses,
        ...(tables.length ? { tables } : {}),
        ...(calls.length ? { calls } : {}),
      })
  }

  const page = pageRoute(path)
  if (page?.methods) {
    for (const { name, line } of items.values())
      if (page.methods.includes(name))
        routes.push({ method: name, path: page.path, line, item: name })
  } else if (page)
    routes.push({
      method: page.method,
      path: page.path,
      line: 1,
      item: exports.default ?? START,
    })

  const all = [...items.values()]
  const first = found[0]
  const alone = all.filter(({ shared }) => shared).length < 2
  return {
    about: above.header(first?.start ?? Infinity, alone),
    imports,
    items: all,
    routes,
    tables: [],
    exports,
    mounts: server.mounts,
  }
}
