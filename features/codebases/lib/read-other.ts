/**
 * Reads every other language: what is in a file, and which names it uses. It knows how these languages write their
 * functions and types, but not how they find other files. That is worked out from the names (graph.ts). Pure.
 */
import {
  MOST,
  NO_FACTS,
  unique,
  type Facts,
  type Import,
  type Item,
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
import { tablesIn } from "./read-js"
import { isKnownAt } from "./services"

const C_LIKE: Style = { slash: true, quotes: `"'` }

const STYLES: Record<string, Style> = {
  go: { slash: true, quotes: `"'`, backtick: "raw" },
  rb: { hash: true, quotes: `"'` },
  sh: { hash: true, quotes: `"'` },
  bash: { hash: true, quotes: `"'` },
  ps1: { hash: true, quotes: `"'` },
  r: { hash: true, quotes: `"'` },
  pl: { hash: true, quotes: `"'` },
  jl: { hash: true, quotes: `"`, triple: true },
  ex: { hash: true, quotes: `"'`, triple: true },
  exs: { hash: true, quotes: `"'`, triple: true },
  sql: { dash: true, slash: true, quotes: `'` },
  lua: { dash: true, quotes: `"'` },
  hs: { dash: true, quotes: `"` },
  kt: { slash: true, quotes: `"'`, triple: true },
  swift: { slash: true, quotes: `"`, triple: true },
  rs: { slash: true, quotes: `"` },
}

type Pattern = [kind: "function" | "class", pattern: RegExp]

const TYPE = String.raw`[ \t]*(?:@[\w.]+(?:\([^()\n]*\))?[ \t]*)*(?:(?:public|private|protected|internal|abstract|final|sealed|static|open|data|partial|export|pub(?:\([^)]*\))?|case|readonly|inline|value|fileprivate|indirect)[ \t]+)*`
/** How each language names what is in it. The last group is the name. */
const NAMES: Record<string, Pattern[]> = {
  go: [
    ["function", /^func[ \t]+(?:\([^()\n]*\)[ \t]*)?(\w+)/gm],
    ["class", /^type[ \t]+(\w+)[ \t]+(?:struct|interface)\b/gm],
  ],
  rs: [
    [
      "function",
      /^[ \t]*(?:pub(?:\([^)\n]*\))?[ \t]+)?(?:(?:async|const|unsafe)[ \t]+)*fn[ \t]+(\w+)/gm,
    ],
    [
      "class",
      /^[ \t]*(?:pub(?:\([^)\n]*\))?[ \t]+)?(?:struct|enum|trait)[ \t]+(\w+)/gm,
    ],
  ],
  rb: [
    ["function", /^[ \t]*def[ \t]+(?:self\.)?([\w?!]+)/gm],
    ["class", /^[ \t]*(?:class|module)[ \t]+(?:\w+::)*(\w+)/gm],
  ],
  php: [
    [
      "function",
      /^[ \t]*(?:(?:public|private|protected|static|final|abstract)[ \t]+)*function[ \t]+&?(\w+)/gm,
    ],
    [
      "class",
      /^[ \t]*(?:(?:abstract|final|readonly)[ \t]+)*(?:class|interface|trait|enum)[ \t]+(\w+)/gm,
    ],
  ],
  kt: [
    [
      "function",
      /^[ \t]*(?:@\w+[ \t]+)*(?:\w+[ \t]+)*fun[ \t]+(?:<[^<>\n]*>[ \t]*)?(?:[\w<>]+\.)?(\w+)/gm,
    ],
    [
      "class",
      new RegExp(
        `^${TYPE}(?:class|interface|object|enum class)[ \\t]+(\\w+)`,
        "gm"
      ),
    ],
  ],
  swift: [
    ["function", /^[ \t]*(?:@\w+[ \t]+)*(?:\w+[ \t]+)*func[ \t]+(\w+)/gm],
    [
      "class",
      new RegExp(
        `^${TYPE}(?:class|struct|enum|protocol|actor)[ \\t]+(\\w+)`,
        "gm"
      ),
    ],
  ],
  scala: [
    [
      "function",
      /^[ \t]*(?:(?:override|private|protected|final|implicit|inline)[ \t]+)*def[ \t]+(\w+)/gm,
    ],
    [
      "class",
      new RegExp(`^${TYPE}(?:class|object|trait|enum)[ \\t]+(\\w+)`, "gm"),
    ],
  ],
  ex: [
    ["function", /^[ \t]*defp?[ \t]+([\w?!]+)/gm],
    ["class", /^[ \t]*defmodule[ \t]+(?:\w+\.)*(\w+)/gm],
  ],
  lua: [
    ["function", /^[ \t]*(?:local[ \t]+)?function[ \t]+(?:\w+[.:])*(\w+)/gm],
  ],
  sh: [
    ["function", /^[ \t]*(?:function[ \t]+(\w[\w-]*)|(\w[\w-]*)[ \t]*\(\))/gm],
  ],
  ps1: [["function", /^[ \t]*function[ \t]+([\w-]+)/gim]],
}

/** Java, C#, C, C++, Dart and the like: a type, a name, its arguments and a bracket. */
const TYPED: Pattern[] = [
  [
    "class",
    new RegExp(
      // "struct row *find(" names what a function gives back.
      `^${TYPE}(?:class|interface|enum|record|struct|mixin|extension|contract|library|@interface)[ \\t]+(\\w+)\\b(?![ \\t]*[*&;]|[ \\t]+\\w+[ \\t]*[(;=,)])`,
      "gm"
    ),
  ],
  [
    "function",
    /^[ \t]*(?:[\w:*&<>,[\]?.~]+[ \t]+){1,6}[*&]*(?:\w+::)?(~?\w+)[ \t]*\([^;{}()]*(?:\([^()]*\)[^;{}()]*)*\)[^;{}()=]*(?:\{|=>)/gm,
  ],
  // Solidity, and scripts that are close to JavaScript.
  ["function", /^[ \t]*function[ \t]+(\w+)/gm],
]

const NOT_A_NAME =
  /^(?:if|for|foreach|while|switch|catch|return|else|new|throw|using|lock|sizeof|typeof|when|do|try|case|in|is|and|or|not|unless|until|elsif|elif|fi|done|then|end|begin|self|this|super|print|printf|println|echo|make|len|append|panic|range|func|fun|def|function|class|struct|interface|import|package|var|let|val|const|true|false|null|nil|none)$/i

/** What a language calls the file, the folder or the package it needs. */
const NEEDS: Record<string, RegExp> = {
  go: /^[ \t]*(?:import[ \t]+)?(?:[\w.]+[ \t]+)?"([^"\n]+)"[ \t]*$/gm,
  rb: /^[ \t]*require(?:_relative)?[ \t(]+["']([^"'\n]+)["']/gm,
  php: /(?:require|include)(?:_once)?[ \t(]+(?:__DIR__[ \t]*\.[ \t]*)?["']([^"'\n]+)["']|^use[ \t]+([\w\\]+)/gm,
  c: /^[ \t]*#[ \t]*include[ \t]+["<]([^">\n]+)[">]/gm,
  dart: /^[ \t]*(?:import|export|part)[ \t]+["']([^"'\n]+)["']/gm,
  rs: /^[ \t]*(?:pub[ \t]+)?(?:mod[ \t]+(\w+)[ \t]*;|use[ \t]+([\w:]+))/gm,
  java: /^[ \t]*import[ \t]+(?:static[ \t]+)?([\w.]+)/gm,
  cs: /^[ \t]*(?:global[ \t]+)?using[ \t]+(?:static[ \t]+)?([\w.]+)[ \t]*;/gm,
  sh: /^[ \t]*(?:source|\.)[ \t]+["']?([^\s"';]+)/gm,
  lua: /require[ \t(]+["']([^"'\n]+)["']/gm,
  css: /@(?:import|use|forward)[ \t]+(?:url\()?["']([^"'\n]+)["']/gm,
  html: /<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"'\n]+)["']/gm,
}
const SAME: Record<string, string> = {
  h: "c",
  cc: "c",
  cpp: "c",
  cxx: "c",
  hpp: "c",
  m: "c",
  kt: "java",
  kts: "java",
  scala: "java",
  bash: "sh",
  exs: "ex",
  htm: "html",
  scss: "css",
  less: "css",
  sass: "css",
}

/** Addresses these frameworks answer to: Spring, ASP.NET, Laravel, Rails, Gin, Echo, Chi, and Go itself. */
function routesIn(
  ending: string,
  code: string,
  source: string,
  starts: number[]
) {
  const routes: Route[] = []
  const add = (at: number, method: string, quote: number, item = "") => {
    const path = quote < 0 ? "" : textAt(source, quote)
    if (/\s/.test(path)) return
    routes.push({
      method: /^(?:any|map|request|handle|handlefunc|route)$/i.test(method)
        ? "ANY"
        : method.toUpperCase(),
      path: `/${path}`.replace(/\/{2,}/g, "/"),
      line: lineAt(starts, at),
      item,
    })
  }
  const last = (text: string) => text.split(/[.:>\\]+/).at(-1) ?? ""

  if (/^(?:java|kt|cs)$/.test(ending)) {
    // A path on the class goes before those of its methods.
    const top = /@RequestMapping\s*\(\s*(?:value\s*=\s*|path\s*=\s*)?["']/.exec(
      code
    )
    const isTop =
      top && /\bclass\b/.test(code.slice(top.index, top.index + 300))
    const under = isTop ? textAt(source, top.index + top[0].length - 1) : ""
    for (const match of code.matchAll(
      /(?:@(Get|Post|Put|Patch|Delete|Request)Mapping|\[Http(Get|Post|Put|Patch|Delete))\s*(?:\(\s*(?:value\s*=\s*|path\s*=\s*)?(["'])?[^)]*\))?\]?/g
    )) {
      if (isTop && match.index === top.index) continue
      const from = match.index + match[0].length
      const name = /\b(\w+)\s*\(/.exec(
        code
          .slice(from, from + 500)
          .replace(/[@[][\w.]+\s*(?:\([^()]*\))?\]?/g, "")
      )?.[1]
      const quote = match[3] ? match.index + match[0].indexOf(match[3]) : -1
      const own = quote < 0 ? "" : textAt(source, quote)
      routes.push({
        method: (match[1] ?? match[2]).toUpperCase().replace("REQUEST", "ANY"),
        path: `/${under}/${own}`
          .replace(/\/{2,}/g, "/")
          .replace(/(?<=.)\/$/, ""),
        line: lineAt(starts, match.index),
        item: name ?? "",
      })
    }
  }
  if (ending === "go")
    for (const match of code.matchAll(
      /\.(GET|POST|PUT|PATCH|DELETE|Any|Get|Post|Put|Patch|Delete|Handle|HandleFunc)\(\s*(["`])[^"`]*\2\s*,\s*([\w.]*)/g
    )) {
      const quote = match.index + match[0].indexOf(match[2])
      const [, method, address] =
        /^([A-Z]+) (\/.*)$/.exec(textAt(source, quote)) ?? []
      if (method)
        routes.push({
          method,
          path: address,
          line: lineAt(starts, match.index),
          item: last(match[3]),
        })
      else if (textAt(source, quote).startsWith("/"))
        add(match.index, match[1], quote, last(match[3]))
    }
  if (ending === "php")
    for (const match of source.matchAll(
      /Route::(get|post|put|patch|delete|any)\(\s*['"][^'"]*['"]\s*,\s*(?:\[\s*[\w\\]+::class\s*,\s*['"](\w+)|['"]\w+@(\w+))?/g
    ))
      add(
        match.index,
        match[1],
        match.index + match[0].search(/['"]/),
        match[2] ?? match[3]
      )
  if (ending === "rb" && /\broutes\.draw\b/.test(code))
    for (const match of source.matchAll(
      /^[ \t]*(get|post|put|patch|delete|resources?)[ \t(]+[:'"]([\w/:.-]+)['"]?(?:.*?(?:to:|=>)[ \t]*['"][\w/]+#(\w+))?/gm
    ))
      routes.push({
        method: /^resource/.test(match[1]) ? "ANY" : match[1].toUpperCase(),
        path: `/${match[2]}`.replace(/\/{2,}/g, "/"),
        line: lineAt(starts, match.index),
        item: match[3] ?? "",
      })
  return routes
}

/** A name that is called, or that starts with a capital letter as types do. */
const USED =
  /(?<![\w$])(?:([A-Z]\w{2,})|([a-z_]\w*[?!]?)(?=\s*(?:<[\w, ]*>)?\())/g

export function readOther(path: string, source: string): Facts {
  const ending = endingOf(path)
  const same = SAME[ending] ?? ending
  const { code, comments } = maskCode(source, STYLES[ending] ?? C_LIKE)
  const starts = lineStarts(source)

  const imports: Import[] = []
  const needs = NEEDS[same]
  // The names of files are in strings, which are blank in the masked code.
  if (needs)
    for (const match of source.matchAll(needs)) {
      const from = match[1] ?? match[2]
      const at = match.index + match[0].search(/\S/)
      // Not one that is in a comment.
      if (from && /\S/.test(code[at] ?? "") && imports.length < MOST.imports)
        imports.push({ from, line: lineAt(starts, at), names: [] })
    }

  const names = NAMES[ending === "kts" ? "kt" : ending] ?? NAMES[same] ?? TYPED
  const found = names
    .flatMap(([kind, pattern]) =>
      [...code.matchAll(pattern)].map((match) => ({
        kind,
        name: match.slice(1).findLast(Boolean) ?? "",
        start: match.index + match[0].search(/\S/),
      }))
    )
    .filter(({ name }) => name && !NOT_A_NAME.test(name))
    .sort((a, b) => a.start - b.start)
    .slice(0, MOST.items)

  const above = commentsAbove(source, comments)
  const items = new Map<string, Item>()
  for (const [index, { kind, name, start }] of found.entries()) {
    const text = code.slice(start, found[index + 1]?.start).trimEnd()
    const line = lineAt(starts, start)
    const uses = unique(
      [...text.matchAll(USED)].map(([, type, called]) => type ?? called)
    ).filter((use) => use !== name && !NOT_A_NAME.test(use))
    const tables = tablesIn(text, source.slice(start, start + text.length))
    const about = above.of(start)
    const calls = unique(
      [
        ...source
          .slice(start, start + text.length)
          .matchAll(/["'`](https?:\/\/[\w.-]+)/g),
      ].flatMap(([, address]) => (isKnownAt(address) ? [`ANY ${address}`] : []))
    )
    if (items.has(name)) continue
    items.set(name, {
      name,
      kind,
      line,
      end: Math.max(line, lineAt(starts, start + text.length - 1)),
      ...(about ? { about } : {}),
      shared: true,
      uses: uses.slice(0, MOST.uses),
      ...(tables.length ? { tables } : {}),
      ...(calls.length ? { calls } : {}),
    })
  }
  const all = [...items.values()]
  return {
    ...NO_FACTS,
    about: above.header(found[0]?.start ?? Infinity, all.length < 2),
    imports,
    items: all,
    routes: routesIn(ending, code, source, starts),
    tables: [],
    exports: {},
    mounts: [],
  }
}
