/**
 * Which addresses a hidden page takes away. On its own, as every request asks this and needs nothing else about the
 * pages. Documented in documentation/HIDDEN_PAGES.md.
 */

/** Addresses that belong to a page without being under it: people's profiles are opened from Explore. */
const BELONGS_TO: Record<string, string> = { "/people": "/explore" }

/** Where people talk with Pika's voices and AI. Those are there while one of these pages is. */
export const VOICE_PAGES = [
  "/pika",
  "/campaigns/learning",
  "/campaigns/quests",
  "/campaigns/money",
]

const isUnder = (path: string, page: string) =>
  path === page || path.startsWith(`${page}/`)

/** The page that takes `path` away with it: itself, or the campaign it is a part of. */
export function hiddenBy(path: string, hidden: readonly string[]) {
  if (!hidden.length) return undefined
  const plain = path.split(/[?#]/)[0]
  const [, home = plain] =
    Object.entries(BELONGS_TO).find(([one]) => isUnder(plain, one)) ?? []
  return hidden.find((page) => isUnder(home, page))
}
export const isHidden = (path: string, hidden: readonly string[]) =>
  hiddenBy(path, hidden) !== undefined
