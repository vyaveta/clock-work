/** What an explanation can be about, how it is called in the database, and what it was made from. Pure. */
import { hashOf } from "./clean"
import type { Graph } from "./graph"
import { filesIn, partsOf } from "./parts"

export type Target =
  | { kind: "overview" }
  /** A box of the map: a folder, a file, or the rest of a folder. */
  | { kind: "part"; id: string }
  /** Something in a file. */
  | { kind: "item"; path: string; name: string }
  /** What happens when a request comes in. */
  | { kind: "request"; name: string }
  | { kind: "table"; name: string }
  /** A box that was drawn from a readme. */
  | { kind: "box"; name: string }

export const keyOf = (target: Target): string => {
  switch (target.kind) {
    case "overview":
      return "overview"
    case "part":
      return `part:${target.id}`
    case "item":
      return `item:${target.path}#${target.name}`
    default:
      return `${target.kind}:${target.name}`
  }
}

export function targetOf(key: string): Target | null {
  if (key === "overview") return { kind: "overview" }
  const colon = key.indexOf(":")
  const [kind, rest] = [key.slice(0, colon), key.slice(colon + 1)]
  if (colon < 0 || !rest) return null
  if (kind === "part") return { kind, id: rest }
  if (kind === "request" || kind === "table" || kind === "box")
    return { kind, name: rest }
  if (kind !== "item") return null
  // A path can have a "#" in it. The name of a function can't.
  const hash = rest.lastIndexOf("#")
  return hash > 0 && hash < rest.length - 1
    ? { kind, path: rest.slice(0, hash), name: rest.slice(hash + 1) }
    : null
}

export const requestName = ({
  method,
  path,
}: {
  method: string
  path: string
}) => `${method} ${path}`

/**
 * What an explanation is made from, as a short text. When it is another one later, the code has changed since. Null:
 * there is no such thing any more.
 */
export function madeOf(graph: Graph, target: Target): string | null {
  const hashes = (files: number[]) =>
    hashOf(
      files
        .map((file) => `${graph.files[file].path} ${graph.files[file].hash}`)
        .join("\n")
    )
  switch (target.kind) {
    // Not every small change makes an overview wrong: only one that changes the picture.
    case "overview":
      return hashOf(
        JSON.stringify([
          partsOf(graph).map(({ id, files }) => [
            id,
            Math.round(Math.log2(files.length + 1) * 2),
          ]),
          graph.services.map(({ name }) => name).sort(),
          graph.tables.map(({ name }) => name).sort(),
          // Without code, the text is all there is.
          graph.files.some(({ kind }) => kind === "code")
            ? 0
            : graph.files.map(({ hash }) => hash),
        ])
      )
    case "part": {
      const files = filesIn(graph, target.id)
      return files.length ? hashes(files) : null
    }
    case "item": {
      const file = graph.files.findIndex(({ path }) => path === target.path)
      return file < 0 ? null : hashes([file])
    }
    case "request": {
      const request = graph.requests.find(
        (one) => requestName(one) === target.name
      )
      return request
        ? hashes([
            ...new Set([
              request.file,
              ...request.steps.flatMap(({ file }) => file ?? []),
            ]),
          ])
        : null
    }
    case "table": {
      const table = graph.tables.findIndex(({ name }) => name === target.name)
      return table < 0
        ? null
        : hashOf(
            JSON.stringify([
              graph.tables[table].fields,
              graph.tableLinks.filter(
                ({ from, to }) => from === table || to === table
              ).length,
            ])
          )
    }
    case "box":
      return hashOf(graph.files.map(({ hash }) => hash).join())
  }
}

/** What can be picked on the page: everything that can be explained, and what is only used by the code. */
export type Picked =
  | Target
  | { kind: "service"; name: string }
  | { kind: "missing"; name: string }

export const pickedKey = (picked: Picked) =>
  picked.kind === "service" || picked.kind === "missing"
    ? `${picked.kind}:${picked.name}`
    : keyOf(picked)

export function pickedOf(key: string): Picked | null {
  const [, kind, name] = /^(service|missing):(.+)$/.exec(key) ?? []
  return kind === "service" || kind === "missing"
    ? { kind, name }
    : targetOf(key)
}

/** Whether it is still there: a link can be older than the code. */
export function isThere(graph: Graph, picked: Picked): boolean {
  switch (picked.kind) {
    case "service":
      return graph.services.some(({ name }) => name === picked.name)
    case "missing":
      return graph.missing.some(({ name }) => name === picked.name)
    default:
      return madeOf(graph, picked) !== null
  }
}
