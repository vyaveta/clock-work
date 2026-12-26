/** What changes when code is added to a codebase that is there already. Pure. */
import { folderOf, nameOf } from "./language"

export type Known = { path: string; hash: string }

export type Changes = {
  added: string[]
  changed: string[]
  same: string[]
  /** In the codebase, but not in the folder any more. */
  gone: string[]
}

/** The name of a file without its ending: how other files ask for it. */
const plainName = (path: string) => nameOf(path).replace(/(?:\.d)?\.[^.]+$/, "")

/**
 * Where a file goes that was picked on its own, as browsers don't tell its folder: in the place of the one with the
 * same name, or where the code looks for it. `missing`: what the code asks for that isn't there, like "src/lib/db".
 */
export function placeFor(
  name: string,
  known: Known[],
  missing: string[]
): string {
  const only = (found: string[]) => (found.length === 1 ? found[0] : null)
  const same = known.filter(({ path }) => nameOf(path) === name)
  if (same.length) return only(same.map(({ path }) => path)) ?? name
  const wanted = only(
    missing.filter((path) =>
      [name, plainName(name)].includes(path.split("/").at(-1)!)
    )
  )
  return wanted === null ? name : folderOf(wanted) + name
}

/**
 * Someone updates a project, but chooses only its "src" folder: its files go where that folder is in the codebase, and
 * the rest of the project stays. Gives the start of their paths there.
 */
export function startFor(
  folder: string,
  paths: string[],
  known: Known[]
): string {
  const all = known.map(({ path }) => path)
  const has = new Set(all)
  const count = (start: string) =>
    paths.reduce((sum, path) => sum + Number(has.has(start + path)), 0)
  let best = { start: "", count: count("") }
  const starts = new Set(
    all.flatMap((path) => {
      const found: string[] = []
      for (
        let at = `/${path}`.indexOf(`/${folder}/`);
        folder && at >= 0;
        at = `/${path}`.indexOf(`/${folder}/`, at + 1)
      )
        found.push(path.slice(0, at + folder.length + 1))
      return found
    })
  )
  for (const start of starts) {
    const found = count(start)
    if (found > best.count) best = { start, count: found }
  }
  return best.start
}

/** The folders a person can leave out as a whole: those right under where all the files are. "" stands for the files beside them. */
export function foldersOf(
  files: { path: string }[]
): { folder: string; count: number }[] {
  const [first, ...others] = files.map(({ path }) => folderOf(path))
  let base = first ?? ""
  for (const folder of others)
    while (!folder.startsWith(base)) base = folderOf(base.slice(0, -1))
  const counts = new Map<string, number>()
  for (const { path } of files) {
    const slash = path.indexOf("/", base.length)
    const folder = slash < 0 ? "" : path.slice(0, slash + 1)
    counts.set(folder, (counts.get(folder) ?? 0) + 1)
  }
  return [...counts]
    .map(([folder, count]) => ({ folder, count }))
    .sort((a, b) => b.count - a.count || (a.folder < b.folder ? -1 : 1))
}

/** Which of these folders a file is in. */
export const folderFor = (path: string, folders: { folder: string }[]) =>
  folders.find(({ folder }) => folder && path.startsWith(folder))?.folder ?? ""

/** `whole`: the folders that were given with all there is in them. "" is everything. */
export function changesOf(
  files: Known[],
  known: Known[],
  whole: string[]
): Changes {
  const before = new Map(known.map(({ path, hash }) => [path, hash]))
  const now = new Set(files.map(({ path }) => path))
  const by = (test: (file: Known) => boolean) =>
    files.filter(test).map(({ path }) => path)
  return {
    added: by(({ path }) => !before.has(path)),
    changed: by(
      ({ path, hash }) => before.has(path) && before.get(path) !== hash
    ),
    same: by(({ path, hash }) => before.get(path) === hash),
    gone: known.flatMap(({ path }) =>
      !now.has(path) && whole.some((folder) => path.startsWith(folder))
        ? [path]
        : []
    ),
  }
}
