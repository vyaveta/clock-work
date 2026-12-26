/** The way into a box of the map, from the whole codebase down. Pure. */
import { folderIn, isRest } from "./parts"

/** `id`: the box of that step. "" is the whole codebase. */
export type Crumb = { id: string; name: string }

export function trailOf(within: string): Crumb[] {
  const folder = folderIn(within)
  const names = folder.split("/").filter(Boolean)
  const isFile = folder !== "" && !folder.endsWith("/")
  const trail = names.map(
    (name, index): Crumb => ({
      id:
        names.slice(0, index + 1).join("/") +
        (isFile && index === names.length - 1 ? "" : "/"),
      name,
    })
  )
  return [
    { id: "", name: "Everything" },
    ...trail,
    ...(isRest(within) ? [{ id: within, name: "the rest" }] : []),
  ]
}
