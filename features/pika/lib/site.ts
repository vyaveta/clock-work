/** What is known about a website in the live browser without looking at it again: its name, its products, its prices. */
import type { SiteLook } from "@/features/live-browser/protocol"
import type { Control, Screen } from "./screen"
import { readWords } from "./text"

/** With what the live browser calls it. */
export type SiteThing = Control & { ref: string }
export type SiteScreen = Omit<Screen, "controls"> & {
  controls: SiteThing[]
  site: string
}

/** "nike.com" for "https://www.nike.com/in/shirts". */
export function hostOf(address: string) {
  try {
    return new URL(address).host.replace(/^www\./, "")
  } catch {
    return ""
  }
}

/** What the live browser saw, as Pika reads every page. */
export const toScreen = ({ url, title, controls }: SiteLook): SiteScreen => ({
  title: title || hostOf(url),
  site: hostOf(url),
  over: null,
  problems: [],
  controls,
})

/** "₹4,999.00" and "1.299,00 €" as a number. Null: there is none in it. */
export function amountOf(price: string | undefined): number | null {
  const digits = /\d[\d.,]*/.exec(price ?? "")?.[0].replace(/[.,]+$/, "")
  if (!digits) return null
  // One or two digits at the end are cents. All other dots and commas only make it easier to read.
  const [, whole, cents = ""] = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(digits)!
  return Number(`${whole.replace(/[.,]/g, "")}.${cents || 0}`)
}

/** What a shop has on this page, in its order: what costs something, and leads to a page of its own. */
export const productsOf = <C extends Control>(controls: C[]) =>
  controls.filter(({ goes, price, nav, off }) => goes && price && !nav && !off)

/** What shows the search field, on the many sites that hide it until it is wanted. */
export const searchOpener = <C extends Control>(controls: C[]) =>
  controls.find(
    ({ kind, name, off }) =>
      /^(button|link)$/.test(kind) &&
      !off &&
      /^(open |show |toggle )?search\b/i.test(name)
  )

/** Where the whole web is searched. DuckDuckGo turns automated browsers away less often than the others. */
export const ENGINES = {
  google: { name: "Google", search: "https://www.google.com/search?q=" },
  bing: { name: "Bing", search: "https://www.bing.com/search?q=" },
  duckduckgo: { name: "DuckDuckGo", search: "https://duckduckgo.com/?q=" },
} as const

/** What people and AIs call the browser's own field, which isn't on the website. */
export const isAddressBar = (field: string) =>
  /^(the |browser'?s? )*(url|address|web address|location)( ?(bar|box|field|search ?(bar|box)?))?$/i.test(
    field.trim()
  )

/** The part of an address that says whose it is: "decathlon" in "www.decathlon.co.in". */
const ownName = (host: string) =>
  host
    .split(".")
    .filter((part) => part.length > 3)
    .sort((a, b) => b.length - a.length)[0] ?? host

const squashed = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")

/**
 * Whether the person named this site themselves. Anything after its name can carry something along to it, so an
 * address like that has to be what they said.
 */
export function saidSite(address: string, said: string) {
  if (squashed(said).includes(squashed(address))) return true
  const full = /^https?:/i.test(address) ? address : `https://${address}`
  let url: URL
  try {
    url = new URL(full)
  } catch {
    return false
  }
  const plain = url.pathname === "/" && !url.search && !url.hash
  return plain && squashed(said).includes(squashed(ownName(url.host)))
}

/** Whether all of a text is in what the person said. An AI could have the rest of it from anywhere. */
export function saidText(text: string, said: string) {
  const known = new Set(readWords(said).map((word) => word.text))
  return readWords(text).every((word) => known.has(word.text))
}
