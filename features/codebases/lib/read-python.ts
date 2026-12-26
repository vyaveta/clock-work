/** Reads Python without running any of it. Pure. */
import {
  MOST,
  START,
  unique,
  type Facts,
  type Import,
  type Item,
  type Route,
} from "./facts"
import {
  commentsAbove,
  lineAt,
  lineStarts,
  maskCode,
  plainComment,
  textAt,
  type Style,
} from "./mask"
import { tablesIn } from "./read-js"

const PYTHON: Style = { hash: true, quotes: `"'`, triple: true }

/** Comes with Python, or is used everywhere. */
const EVERYDAY =
  /^(?:os|sys|re|io|json|math|time|datetime|typing|typing_extensions|collections|itertools|functools|operator|pathlib|logging|abc|enum|dataclasses|copy|random|string|uuid|hashlib|base64|decimal|inspect|contextlib|warnings|traceback|textwrap|__future__|pydantic|numpy|pandas|pytest|unittest|fastapi|flask|django|starlette)(?:\.|$)/

function importsIn(code: string, starts: number[]): Import[] {
  const imports: (Import & { at: number })[] = []
  /** Only looked at by tools that check types. */
  const checks = [
    ...code.matchAll(
      /^if\s+(?:typing\.)?TYPE_CHECKING\s*:.*\n(?:[^\S\n]+.*\n|\n)*/gm
    ),
  ].map(({ index, 0: block }) => [index, index + block.length])
  const add = (at: number, from: string, names: Import["names"]) =>
    imports.push({
      at,
      from,
      line: lineAt(starts, at),
      names,
      ...(checks.some(([start, end]) => at >= start && at < end)
        ? { types: true as const }
        : {}),
    })
  const namesOf = (list: string) =>
    list.split(",").flatMap((part): [string, string][] => {
      const [, there, here = there] =
        /^\s*([\w.]+|\*)(?:\s+as\s+(\w+))?/.exec(part) ?? []
      return there ? [[here, there]] : []
    })
  for (const match of code.matchAll(
    /^([^\S\n]*)from[^\S\n]+(\.*[\w.]*)[^\S\n]+import[^\S\n]*(?:\(([^()]*)\)|((?:[^\n\\]|\\\n)*))/gm
  )) {
    const [, indent, from, several, one = ""] = match
    if (from)
      add(
        match.index + indent.length,
        from,
        namesOf((several ?? one).replace(/\\\n/g, " "))
      )
  }
  for (const match of code.matchAll(/^([^\S\n]*)import[^\S\n]+([^\n(]+)$/gm))
    for (const [here, from] of namesOf(match[2]))
      // "import app.users" is used as "app.users.find()".
      add(match.index + match[1].length, from, [[here.split(".")[0], "*"]])
  return imports
    .sort((a, b) => a.at - b.at)
    .slice(0, MOST.imports)
    .map(({ at, ...found }) => (void at, found))
}

type Block = {
  name: string
  kind: Item["kind"]
  /** The numbers of its lines, counted from 0. `head`: the one with its name. */
  from: number
  head: number
  to: number
  self?: string
}

/** Functions, classes and what is in them. How far each goes shows in how its lines are indented. */
function blocksIn(lines: string[]): Block[] {
  const blocks: Block[] = []
  const indents = lines.map((line) => line.search(/\S/))
  const endOf = (head: number) => {
    let last = head
    for (let index = head + 1; index < lines.length; index++) {
      if (indents[index] < 0) continue
      if (indents[index] <= indents[head] && !/^\s*[)\]}]/.test(lines[index]))
        break
      last = index
    }
    return last
  }
  let mark: number | null = null
  let owner: (Block & { indent: number }) | null = null
  for (const [index, line] of lines.entries()) {
    if (indents[index] < 0) continue
    if (owner && index > owner.to) owner = null
    const inner = owner !== null && indents[index] === owner.indent
    if (indents[index] !== 0 && !inner) continue
    if (/^\s*@/.test(line)) {
      mark ??= index
      continue
    }
    const [, word, name] =
      /^\s*(?:async\s+)?(def|class)\s+(\w+)/.exec(line) ?? []
    if (word) {
      const block: Block = {
        name: inner ? `${owner!.name}.${name}` : name,
        kind: inner ? "method" : word === "class" ? "class" : "function",
        from: mark ?? index,
        head: index,
        to: endOf(index),
        ...(inner ? { self: owner!.name } : {}),
      }
      // A class inside of a class only holds settings for it.
      if (!inner || word === "def") blocks.push(block)
      if (word === "class" && !inner) {
        const body = indents.findIndex(
          (indent, at) =>
            at > index && indent > 0 && !/^\s*[)\]}]/.test(lines[at])
        )
        owner = { ...block, indent: body < 0 ? -1 : indents[body] }
      }
    } else if (!inner) {
      const value = /^(\w+)\s*(?::[^=\n]+)?=(?!=)/.exec(line)?.[1]
      if (value && !/^__/.test(value))
        blocks.push({
          name: value,
          kind: "value",
          from: index,
          head: index,
          to: endOf(index),
        })
    }
    // The arguments of a mark can go over several lines.
    if (!/^\s*[)\]}]/.test(line)) mark = null
  }
  return blocks
}

const NAME =
  /(?<![\w.])([A-Za-z_]\w*)(?:\.([A-Za-z_]\w*))?(?:\.([A-Za-z_]\w*))?/g

const REQUEST =
  /(?<![\w.])(?:requests|httpx|(?:self\.)?_?(?:session|client|http))\.(get|post|put|patch|delete)\(\s*[fF]?["']/g

/** The addresses a piece of code calls. */
function callsIn(text: string, start: number, source: string): string[] {
  const calls = [...text.matchAll(REQUEST)].flatMap((match) => {
    const address = textAt(source, start + match.index + match[0].length - 1)
      .replace(/\{[^{}]*\}/g, "*")
      .split(/[?#]/)[0]
      .replace(/^\*(?=\/)/, "")
    return /^(?:\/|https?:\/\/)/.test(address)
      ? [`${match[1].toUpperCase()} ${address}`]
      : []
  })
  return unique(calls).slice(0, MOST.uses)
}

const withSlash = (path: string) => (path.startsWith("/") ? path : `/${path}`)

/** Routes from decorators (Flask, FastAPI) and from lists of addresses (Django). */
function routesIn(
  code: string,
  source: string,
  starts: number[],
  blocks: (Block & { start: number; text: string })[]
) {
  const routes: Route[] = []
  const mounts: Facts["mounts"] = []
  const text = (place: number) => textAt(source, place)

  const under = new Map<string, string>()
  for (const match of code.matchAll(
    /^(\w+)\s*=\s*(?:\w+\.)?(?:APIRouter|Blueprint)\((?:[^()]|\([^()]*\))*?(?:url_)?prefix\s*=\s*["']/gm
  ))
    under.set(match[1], text(match.index + match[0].length - 1))

  for (const { name, kind, start, text: own } of blocks) {
    if (kind !== "function" && kind !== "method") continue
    for (const match of own.matchAll(
      /^\s*@(\w+)\.(route|get|post|put|patch|delete|websocket|api_route)\(\s*["']/gm
    )) {
      const at = start + match.index
      const path = text(at + match[0].length - 1)
      const listed = /methods\s*=\s*[[({]([^\])}]*)/.exec(
        source.slice(at, at + 400).split("\ndef ")[0]
      )?.[1]
      const methods = /^(?:api_)?route$/.test(match[2])
        ? (listed?.match(/[A-Za-z]+/g) ?? ["GET"])
        : [match[2] === "websocket" ? "SOCKET" : match[2]]
      for (const method of methods)
        routes.push({
          method: method.toUpperCase(),
          path: withSlash(`${under.get(match[1]) ?? ""}${path}`),
          line: lineAt(starts, at + match[0].search(/@/)),
          item: name,
        })
    }
  }
  for (const match of code.matchAll(
    /(?<![\w.])(?:path|re_path|url)\(\s*r?(["'])[^"']*\1\s*,\s*(include\(\s*(["'])?)?([\w.]*)/g
  )) {
    const [whole, quote, include, named, view] = match
    const path = withSlash(text(match.index + whole.indexOf(quote)))
    if (include) {
      const name = named ? text(match.index + whole.lastIndexOf(named)) : view
      if (name) mounts.push([path, name])
    } else if (view)
      routes.push({
        method: "ANY",
        path,
        line: lineAt(starts, match.index),
        item: view.replace(/\.as_view$/, ""),
      })
  }
  for (const match of code.matchAll(
    /\w*router\w*\.register\(\s*r?["'][^"']*["']\s*,\s*([\w.]+)/g
  ))
    routes.push({
      method: "ANY",
      path: withSlash(text(match.index + match[0].search(/["']/))),
      line: lineAt(starts, match.index),
      item: match[1],
    })
  for (const match of code.matchAll(
    /\.(?:include_router|register_blueprint)\(\s*([\w.]+)([^()]*)/g
  )) {
    const at = /(?:url_)?prefix\s*=\s*["']/.exec(match[2])
    const from = match.index + match[0].length - match[2].length
    mounts.push([at ? text(from + at.index + at[0].length - 1) : "", match[1]])
  }
  return { routes, mounts }
}

export function readPython(source: string): Facts {
  const { code, comments } = maskCode(source, PYTHON)
  const starts = lineStarts(source)
  const lines = code.split("\n")
  const imports = importsIn(code, starts)
  const above = commentsAbove(source, comments)
  const blocks = blocksIn(lines).map((block) => {
    const start = starts[block.from]
    const end = starts[block.to] + lines[block.to].trimEnd().length
    return { ...block, start, end, text: code.slice(start, end) }
  })
  const known = new Set([
    ...imports.flatMap(({ from, names, types }) =>
      types || EVERYDAY.test(from) ? [] : names.map(([here]) => here)
    ),
    ...blocks.flatMap(({ name, kind }) => (kind === "method" ? [] : [name])),
  ])

  /** The text a function, a class or the file starts with is about it. */
  const docAfter = (line: number, to: number) => {
    for (let index = line; index <= to; index++) {
      const at = lines[index].search(/\S/)
      if (at < 0) continue
      const quote = /^[rRuU]?("""|'''|"|')/.exec(lines[index].slice(at))?.[1]
      if (!quote) return ""
      const from = source.indexOf(quote, starts[index] + at) + quote.length
      const end = source.indexOf(quote, from)
      return plainComment(source.slice(from, end < 0 ? from + 600 : end))
    }
    return ""
  }
  /** The line after the one that ends with the colon. */
  const bodyOf = ({ head, to }: Block) => {
    for (let index = head; index < to; index++)
      if (/:\s*$/.test(lines[index])) return index + 1
    return to + 1
  }

  const helpers = new Map(
    [...code.matchAll(/self\.(\w+)\s*(?::[^=\n]+)?=\s*([A-Z]\w*)\(/g)].map(
      ([, name, type]): [string, string] => [name, type]
    )
  )
  const usesIn = (text: string, self?: string) => {
    const uses: string[] = []
    for (const [, root, member, more] of text.matchAll(NAME)) {
      if ((root === "self" || root === "cls") && member) {
        const helper = helpers.get(member)
        if (helper) uses.push(more ? `${helper}.${more}` : helper)
        else if (self) uses.push(`${self}.${member}`)
      } else if (known.has(root)) uses.push(member ? `${root}.${member}` : root)
    }
    return unique(uses)
  }

  const items: Item[] = blocks.slice(0, MOST.items).map((block) => {
    const { name, kind, start, end, text, self } = block
    const about =
      kind === "value"
        ? above.of(start)
        : docAfter(bodyOf(block), block.to) || above.of(start)
    const tables =
      kind === "class" ? [] : tablesIn(text, source.slice(start, end))
    const calls = kind === "class" ? [] : callsIn(text, start, source)
    return {
      name,
      kind,
      line: block.from + 1,
      end: block.to + 1,
      ...(about ? { about } : {}),
      ...(!/(?:^|\.)_/.test(name) ? { shared: true } : {}),
      uses: usesIn(text, self)
        .filter((use) => use !== name && (self || use.split(".")[0] !== name))
        .slice(0, MOST.uses),
      ...(tables.length ? { tables } : {}),
      ...(calls.length ? { calls } : {}),
    }
  })

  // What runs right away: everything at the top that isn't one of these, or an import.
  const taken = new Set(
    blocks.flatMap(({ from, to }) =>
      Array.from({ length: to - from + 1 }, (_, index) => from + index)
    )
  )
  const running = lines.flatMap((line, index) =>
    /\S/.test(line) &&
    !taken.has(index) &&
    !/^\s*(?:from|import)\b|^[^\S\n]*[)\]}"'\w, ]*$/.test(line)
      ? [index]
      : []
  )
  const startUses = unique(running.flatMap((index) => usesIn(lines[index])))
  if (running.length && (startUses.length || !items.length))
    items.push({
      name: START,
      kind: "start",
      line: running[0] + 1,
      end: running.at(-1)! + 1,
      uses: startUses.slice(0, MOST.uses),
    })

  return {
    about:
      docAfter(0, lines.length - 1) ||
      above.header(blocks[0]?.start ?? Infinity, blocks.length < 2),
    imports,
    items,
    ...routesIn(code, source, starts, blocks),
    tables: [],
    exports: {},
  }
}
