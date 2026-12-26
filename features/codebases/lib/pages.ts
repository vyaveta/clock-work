/** Frameworks where the address of a page or a route is the place of its file. Pure. */
import { nameOf } from "./language"

export type PageRoute = {
  path: string
  /** What the file has to be called inside for each kind of request. Without it, the whole file answers. */
  methods?: string[]
  method: string
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]

/** "users/[id]/(tabs)/index" as an address: "/users/:id". */
function addressOf(place: string) {
  const parts = place.split("/").flatMap((part) => {
    // Groups and slots are only there for the people who write it.
    if (!part || /^\(.*\)$/.test(part) || part.startsWith("@")) return []
    const [, rest, name] = /^\[{1,2}(\.\.\.)?([^\]]+)\]{1,2}$/.exec(part) ?? []
    return [name ? `:${name}${rest ? "*" : ""}` : part]
  })
  return `/${parts.join("/")}`
}

export function pageRoute(path: string): PageRoute | null {
  const name = nameOf(path)
  const at = (pattern: RegExp) => pattern.exec(path)?.[1]

  // Next.js, with an "app" folder.
  let place = at(/(?:^|\/)app\/((?:.*\/)?)route\.[cm]?[jt]sx?$/)
  if (place !== undefined)
    return { path: addressOf(place), methods: METHODS, method: "ANY" }
  place = at(/(?:^|\/)app\/((?:.*\/)?)page\.[cm]?[jt]sx?$/)
  if (place !== undefined) return { path: addressOf(place), method: "PAGE" }

  // Next.js, with a "pages" folder.
  place = at(/(?:^|\/)pages\/(api\/.+)\.[cm]?[jt]sx?$/)
  if (place !== undefined)
    return { path: addressOf(place.replace(/\/?index$/, "")), method: "ANY" }
  place = at(/^(?:src\/)?pages\/(.+)\.(?:[jt]sx|astro|vue)$/)
  if (place !== undefined && !/^(?:_|[45]\d\d$)/.test(name))
    return {
      path: addressOf(place.replace(/(?:^|\/)index$/, "")),
      method: "PAGE",
    }

  // SvelteKit.
  place = at(/(?:^|\/)routes\/((?:.*\/)?)\+server\.[jt]s$/)
  if (place !== undefined)
    return { path: addressOf(place), methods: METHODS, method: "ANY" }
  place = at(/(?:^|\/)routes\/((?:.*\/)?)\+page\.svelte$/)
  if (place !== undefined) return { path: addressOf(place), method: "PAGE" }

  // Nuxt: "server/api/users.get.ts".
  const [, api, method] =
    /(?:^|\/)server\/(api\/.+?)(?:\.(get|post|put|patch|delete))?\.[jt]s$/.exec(
      path
    ) ?? []
  return api && !/(?:^|\/)app\//.test(path)
    ? {
        path: addressOf(api.replace(/\/?index$/, "")),
        method: method?.toUpperCase() ?? "ANY",
      }
    : null
}
