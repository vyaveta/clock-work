/** What a file is, going by its path. Pure. */

export const LANGUAGES: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  cts: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  vue: "Vue",
  svelte: "Svelte",
  astro: "Astro",
  py: "Python",
  pyi: "Python",
  go: "Go",
  java: "Java",
  kt: "Kotlin",
  kts: "Kotlin",
  scala: "Scala",
  cs: "C#",
  rb: "Ruby",
  php: "PHP",
  rs: "Rust",
  swift: "Swift",
  dart: "Dart",
  c: "C",
  h: "C",
  cpp: "C++",
  cc: "C++",
  cxx: "C++",
  hpp: "C++",
  m: "Objective-C",
  sql: "SQL",
  prisma: "Prisma",
  graphql: "GraphQL",
  gql: "GraphQL",
  proto: "Protocol Buffers",
  sh: "Shell",
  bash: "Shell",
  ps1: "PowerShell",
  lua: "Lua",
  r: "R",
  jl: "Julia",
  ex: "Elixir",
  exs: "Elixir",
  erl: "Erlang",
  hs: "Haskell",
  clj: "Clojure",
  zig: "Zig",
  sol: "Solidity",
  pl: "Perl",
  html: "HTML",
  htm: "HTML",
  erb: "HTML",
  ejs: "HTML",
  hbs: "HTML",
}

const DOCS = new Set(["md", "mdx", "markdown", "rst", "adoc", "txt"])
const STYLES = new Set(["css", "scss", "sass", "less", "styl", "pcss"])
const DATA = new Set(["json", "jsonc", "json5", "xml", "csv", "tsv", "geojson"])
const SETTINGS = new Set([
  "yml",
  "yaml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "env",
  "properties",
  "gradle",
  "tf",
  "lock",
  "editorconfig",
])

export type Kind = "code" | "test" | "docs" | "settings" | "style" | "data"

export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1)
/** The folder a file is in, with a slash at its end. Empty at the top. */
export const folderOf = (path: string) =>
  path.slice(0, path.lastIndexOf("/") + 1)
export const endingOf = (path: string) => {
  const name = nameOf(path)
  const dot = name.lastIndexOf(".")
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase()
}

const SETTINGS_FILE =
  /^(?:package|composer|deno|tsconfig.*|jsconfig.*|components|vercel|angular|nx|turbo|lerna|biome|renovate|manifest)\.jsonc?$|\.config\.[cm]?[jt]s$|^\.|rc(?:\.[cm]?js|\.json)?$|^(?:Dockerfile.*|Makefile|Procfile|Pipfile|Gemfile|go\.mod|requirements.*\.txt|CMakeLists\.txt|setup\.(?:py|cfg)|conftest\.py|next-env\.d\.ts)$/i

const TEST =
  /(?:^|\/)(?:__tests__|__mocks__|tests?|specs?|e2e|cypress|fixtures)\/|\.(?:test|spec|e2e|cy|stories)\.[^/]+$|(?:^|\/)test_[^/]+\.py$|_test\.(?:go|py|dart|exs)$|(?:Tests?|Spec)\.(?:java|kt|cs|swift|scala)$|_spec\.rb$/

export function kindOf(path: string): Kind {
  const name = nameOf(path)
  const ending = endingOf(path)
  if (SETTINGS_FILE.test(name)) return "settings"
  if (DOCS.has(ending) || /^(?:readme|license|changelog)$/i.test(name))
    return "docs"
  if (STYLES.has(ending)) return "style"
  if (DATA.has(ending)) return "data"
  if (SETTINGS.has(ending)) return "settings"
  if (TEST.test(path)) return "test"
  // Without an ending nobody can tell, unless it is a script like "bin/start".
  return LANGUAGES[ending] || ending || /(?:^|\/)bin\//.test(path)
    ? "code"
    : "settings"
}

export const languageOf = (path: string) => LANGUAGES[endingOf(path)] ?? ""

/** Which of the readers knows a language best. */
export function familyOf(path: string): "js" | "python" | "other" {
  const ending = endingOf(path)
  if (/^(?:[cm]?[jt]sx?|vue|svelte|astro)$/.test(ending)) return "js"
  return ending === "py" || ending === "pyi" ? "python" : "other"
}

export const isReadme = (path: string) =>
  /^readme(?:\.[a-z]+)?$/i.test(nameOf(path))
