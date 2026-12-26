/** Which file an import means. It only looks at the paths that are there, never at a disk. Pure. */
import type { Facts, Import, Settings } from "./facts"
import { endingOf, familyOf, folderOf } from "./language"

export type Target =
  | { kind: "file"; path: string }
  /** It belongs to the codebase, but wasn't added. */
  | { kind: "gone"; name: string }
  | { kind: "package"; name: string }

export type Resolved = { target: Target; names: Import["names"] }

/** "a/b/../c/./d" is "a/c/d". Null when it leaves the codebase. */
export function joined(folder: string, path: string): string | null {
  const parts: string[] = []
  for (const part of `${folder}/${path}`.split("/")) {
    if (!part || part === ".") continue
    if (part !== "..") parts.push(part)
    else if (parts.pop() === undefined) return null
  }
  return parts.join("/")
}

const JS_ENDINGS =
  ".ts .tsx .js .jsx .mts .mjs .cts .cjs .d.ts .vue .svelte .astro .json".split(
    " "
  )

/** Pictures, styles and what a tool makes: nothing that could be missing. */
const NO_CODE =
  /\.(?:css|scss|sass|less|styl|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|mp[34]|webm|pdf|mdx?|txt|html|wasm|glsl|json|ya?ml)(?:\?.*)?$|(?:^|\/)(?:generated|__generated__|\+types)(?:\/|$)|\?(?:raw|url|worker)$/

const NODE =
  /^(?:node:|(?:assert|async_hooks|buffer|child_process|cluster|console|constants|crypto|dgram|diagnostics_channel|dns|domain|events|fs|http|http2|https|inspector|module|net|os|path|perf_hooks|process|punycode|querystring|readline|repl|stream|string_decoder|timers|tls|tty|url|util|v8|vm|wasi|worker_threads|zlib)(?:\/|$))/

const PYTHON_ITSELF =
  /^(?:__future__|abc|argparse|array|ast|asyncio|atexit|base64|bisect|builtins|calendar|cmath|collections|concurrent|configparser|contextlib|copy|csv|ctypes|dataclasses|datetime|decimal|difflib|dis|email|enum|errno|fnmatch|fractions|functools|gc|getpass|glob|gzip|hashlib|heapq|hmac|html|http|importlib|inspect|io|ipaddress|itertools|json|keyword|locale|logging|math|mimetypes|multiprocessing|numbers|operator|os|pathlib|pickle|pkgutil|platform|pprint|queue|random|re|secrets|select|shelve|shlex|shutil|signal|socket|socketserver|ssl|stat|statistics|string|struct|subprocess|sys|tarfile|tempfile|textwrap|threading|time|timeit|tkinter|token|tokenize|traceback|types|typing|typing_extensions|unicodedata|unittest|urllib|uuid|venv|warnings|wave|weakref|webbrowser|xml|zipfile|zlib|zoneinfo)(?:\.|$)/

type File = { path: string; facts: Pick<Facts, "settings"> }

export function resolverFor(files: File[]) {
  const paths = new Set(files.map(({ path }) => path))
  /** Every folder there is, with a slash at its end. */
  const folders = new Set<string>()
  /** Paths by the name of their file without its ending, to find one by the end of its path. */
  const byName = new Map<string, string[]>()
  const plain = (path: string) =>
    path.replace(/(?:\/(?:index|__init__|mod))?(?:\.d)?\.[^./]+$/, "")
  for (const path of paths) {
    for (let at = path.indexOf("/"); at >= 0; at = path.indexOf("/", at + 1))
      folders.add(path.slice(0, at + 1))
    const name = plain(path).split("/").at(-1)!
    byName.set(name, [...(byName.get(name) ?? []), path])
  }

  const settings = files.flatMap(({ path, facts }) =>
    facts.settings ? [{ folder: folderOf(path), ...facts.settings }] : []
  )
  const packages = settings.filter(
    (item): item is Settings & { folder: string; name: string } =>
      Boolean(item.name)
  )
  /** The nearest settings come first: a package has its own. */
  const aliases = settings
    .flatMap(({ folder, aliases = [] }) =>
      aliases.map(([start, place]) => ({ folder, start, place }))
    )
    .sort((a, b) => b.folder.length - a.folder.length)

  /** How much of their way two paths have in common. */
  const near = (a: string, b: string) => {
    let count = 0
    const other = b.split("/")
    for (const part of a.split("/")) {
      if (part !== other[count]) break
      count++
    }
    return count
  }

  /** The file whose path ends with `end`, the closest to `from` when there are several. */
  function byEnd(from: string, end: string, endings?: RegExp): string | null {
    const wanted = plain(`${end}.x`)
    const found = (byName.get(wanted.split("/").at(-1)!) ?? [])
      .filter((path) => {
        const own = plain(path)
        return (
          (own === wanted || own.endsWith(`/${wanted}`)) &&
          (!endings || endings.test(path))
        )
      })
      .sort((a, b) => near(b, from) - near(a, from) || a.length - b.length)
    return found[0] ?? null
  }

  function jsFile(base: string | null): string | null {
    if (base === null) return null
    if (paths.has(base)) return base
    const without = base.replace(/\.[cm]?jsx?$/, "")
    for (const start of new Set([base, without]))
      for (const place of [start, `${start}/index`])
        for (const ending of JS_ENDINGS)
          if (paths.has(place + ending)) return place + ending
    return null
  }

  function resolveJs(from: string, spec: string): Target | null {
    const file = (path: string | null): Target | null =>
      path === null ? null : { kind: "file", path }
    const gone = (name: string | null): Target | null =>
      !name || NO_CODE.test(name) || NO_CODE.test(spec)
        ? null
        : { kind: "gone", name }

    // Prisma writes its client into the project, where nobody adds it from.
    if (/generated\/prisma(?:\/client)?$/.test(spec))
      return { kind: "package", name: spec }
    if (/^\.{1,2}(?:\/|$)/.test(spec)) {
      const base = joined(folderOf(from), spec)
      return (
        file(jsFile(base)) ?? gone(base ?? spec.replace(/^(?:\.\.?\/)+/, ""))
      )
    }
    let expected: string | null = null
    for (const { folder, start, place } of aliases) {
      if (!from.startsWith(folder)) continue
      const [before, after] = start.split("*")
      if (
        after === undefined
          ? spec !== start
          : !spec.startsWith(before) || !spec.endsWith(after)
      )
        continue
      const inside = spec.slice(
        before.length,
        spec.length - (after?.length ?? 0)
      )
      const base = joined(folder, place.replace("*", inside))
      const found = jsFile(base)
      if (found) return file(found)
      // "*" alone also stands for every package.
      if (before) expected ??= base
    }
    const own = packages.find(
      ({ name }) => spec === name || spec.startsWith(`${name}/`)
    )
    if (own) {
      const rest = spec.slice(own.name.length + 1)
      for (const place of rest
        ? [rest, `src/${rest}`]
        : ["src/index", "index", "src/main", "lib/index", "src"]) {
        const found = jsFile(joined(own.folder, place))
        if (found) return file(found)
      }
    }
    if (expected) return gone(expected)
    // Without the settings, most projects still mean the same thing by these.
    const guess = /^(?:[@~#]|\$lib|src|app)\/(.+)$/.exec(spec)?.[1]
    if (guess) {
      const found =
        jsFile(spec) ??
        byEnd(from, guess, /\.(?:[cm]?[jt]sx?|vue|svelte|astro|json)$/)
      if (found) return file(found)
      if (/^[@~#$]/.test(spec)) return gone(guess)
    }
    if (NODE.test(spec) || /^(?:https?:|data:|virtual:)/.test(spec)) return null
    return {
      kind: "package",
      name: spec
        .split("/")
        .slice(0, spec.startsWith("@") ? 2 : 1)
        .join("/"),
    }
  }

  function resolvePython(from: string, found: Import): Resolved[] {
    const [, dots, rest] = /^(\.*)(.*)$/.exec(found.from)!
    const inside = rest.replaceAll(".", "/")
    const fileFor = (base: string) =>
      [`${base}.py`, `${base}/__init__.py`, `${base}.pyi`].find((path) =>
        paths.has(path)
      )
    /** Where "app.users" can start: here, or in a folder above. */
    const roots: string[] = []
    if (dots) {
      const root = joined(folderOf(from), "../".repeat(dots.length - 1))
      if (root !== null) roots.push(root)
    } else
      for (
        let folder = folderOf(from);
        ;
        folder = folderOf(folder.slice(0, -1))
      ) {
        roots.push(folder.replace(/\/$/, ""))
        if (!folder) break
      }
    const at = (root: string, path: string) =>
      [root, path].filter(Boolean).join("/")

    for (const root of roots) {
      const base = at(root, inside)
      const file = fileFor(base)
      if (!file && !(base ? folders.has(`${base}/`) : dots)) continue
      // "from app import users" can mean the file "app/users.py", or something in "app/__init__.py".
      const own: Import["names"] = []
      const links: Resolved[] = []
      for (const [here, there] of found.names) {
        const part = there === "*" ? undefined : fileFor(at(base, there))
        if (part)
          links.push({
            target: { kind: "file", path: part },
            names: [[here, "*"]],
          })
        else if (file || there === "*") own.push([here, there])
        else
          links.push({
            target: { kind: "gone", name: at(inside, there) },
            names: [[here, "*"]],
          })
      }
      if (file && (own.length || !links.length))
        links.push({ target: { kind: "file", path: file }, names: own })
      if (links.length) return links
    }
    const last = byEnd(from, inside, /\.pyi?$/)
    if (inside.includes("/") && last)
      return [{ target: { kind: "file", path: last }, names: found.names }]
    if (dots)
      return [
        {
          target: { kind: "gone", name: inside || (found.names[0]?.[1] ?? "") },
          names: found.names,
        },
      ]
    if (PYTHON_ITSELF.test(rest)) return []
    const first = rest.split(".")[0]
    const isOwn = roots.some((root) => folders.has(`${at(root, first)}/`))
    return [
      {
        target: isOwn
          ? { kind: "gone", name: inside }
          : { kind: "package", name: rest },
        names: found.names,
      },
    ]
  }

  function resolveOther(from: string, spec: string): Target | null {
    const file = (path: string | null | undefined): Target | null =>
      path ? { kind: "file", path } : null
    const ending = endingOf(from)
    const beside = (path: string) => {
      const base = joined(folderOf(from), path)
      return base && paths.has(base) ? base : null
    }
    switch (ending) {
      case "java":
      case "kt":
      case "kts":
      case "scala": {
        // "import com.acme.users.*" doesn't say which.
        if (spec.endsWith(".")) return null
        const path = spec.replaceAll(".", "/")
        const endings = /\.(?:java|kts?|scala)$/
        const found =
          byEnd(from, path, endings) ??
          byEnd(from, folderOf(path).slice(0, -1), endings)
        if (found) return file(found)
        const start = `${path.split("/").slice(0, 2).join("/")}/`
        return `/${folderOf(from)}`.includes(`/${start}`)
          ? { kind: "gone", name: path }
          : { kind: "package", name: spec }
      }
      case "rs": {
        const parts = spec.replace(/^(?:crate|self|super)::/, "").split("::")
        const stem = plain(from)
        for (let count = parts.length; count; count--) {
          const path = parts.slice(0, count).join("/")
          const found =
            [
              `${folderOf(from)}${path}.rs`,
              `${folderOf(from)}${path}/mod.rs`,
              `${stem}/${path}.rs`,
            ].find((place) => paths.has(place)) ??
            (/^crate::/.test(spec) ? byEnd(from, path, /\.rs$/) : null)
          if (found) return file(found)
        }
        return /^(?:crate|self|super)|^std\b|^core\b/.test(spec)
          ? null
          : { kind: "package", name: parts[0] }
      }
      case "go":
        // The packages of the codebase itself are found by their folders (link.ts).
        return packages.some(
          ({ name }) => spec === name || spec.startsWith(`${name}/`)
        )
          ? null
          : { kind: "package", name: spec }
      case "cs":
        return { kind: "package", name: spec }
      case "php":
        return spec.includes("\\")
          ? { kind: "package", name: spec }
          : file(beside(spec.replace(/^\//, "")))
      case "dart":
        return file(
          beside(spec) ??
            (spec.startsWith("package:")
              ? byEnd(
                  from,
                  spec
                    .replace(/^package:[^/]+\//, "lib/")
                    .replace(/\.dart$/, ""),
                  /\.dart$/
                )
              : null)
        )
      case "rb":
        return (
          file(beside(`${spec}.rb`) ?? byEnd(from, spec, /\.rb$/)) ?? {
            kind: "package",
            name: spec,
          }
        )
      default:
        return file(
          beside(spec) ??
            beside(spec.replace(/^\//, "")) ??
            byEnd(
              from,
              spec.replace(/\.[^./]+$/, ""),
              new RegExp(`\\.${endingOf(spec) || "\\w+"}$`)
            )
        )
    }
  }

  /**
   * Files that were picked one by one come without their folders, because browsers don't tell them. Between those, a
   * name is enough.
   */
  function loose(from: string, target: Target): Target {
    if (target.kind !== "gone" || from.includes("/")) return target
    const beside = (byName.get(target.name.split("/").at(-1)!) ?? []).filter(
      (path) =>
        !path.includes("/") &&
        path !== from &&
        familyOf(path) === familyOf(from)
    )
    return beside.length === 1 ? { kind: "file", path: beside[0] } : target
  }

  return function resolve(from: string, found: Import): Resolved[] {
    const family = familyOf(from)
    if (family === "python")
      return resolvePython(from, found).map((one) => ({
        ...one,
        target: loose(from, one.target),
      }))
    const target =
      family === "js"
        ? resolveJs(from, found.from)
        : resolveOther(from, found.from)
    return target ? [{ target: loose(from, target), names: found.names }] : []
  }
}
export type Resolve = ReturnType<typeof resolverFor>
