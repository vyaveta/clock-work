/**
 * Someone's own sidebar: their favourites, and which page is where. It starts as the template they picked on the
 * welcome page (components/layout/sidebar-lists.ts). Every function here gives back a new layout and changes nothing.
 * Documented in documentation/WELCOME_AND_SIDEBAR.md.
 */
import z from "zod"
import {
  ADMIN_ONLY,
  FOOT_PAGES,
  OTHERS,
  type NavItem,
} from "@/components/layout/nav-items"
import {
  isFolder,
  LEAD_LOOKS,
  sidebarFor,
  type NavFolder,
  type NavGroup,
} from "@/components/layout/sidebar-lists"
import {
  FOCUSES,
  homeOf,
  NO_FOCUS,
  type Focus,
} from "@/features/welcome/lib/focus"
import { FolderIcon } from "lucide-react"
import { isHidden } from "./hidden"
import { pageAt, pagesOf } from "./pages"

export const MAX_SECTIONS = 20
export const MAX_NAME = 40

const page = z.string().min(1).max(100)
const placed = z.object({
  page,
  /** What they call it, when that isn't its own name. */
  name: z.string().trim().min(1).max(MAX_NAME).optional(),
})
const section = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  /** Empty: its pages have no heading over them. */
  title: z.string().trim().max(MAX_NAME),
  /** A folder, and whether it starts open. Without it the pages are always in sight. */
  fold: z.enum(["open", "closed"]).optional(),
  pages: z.array(placed).max(100),
})
const arrangement = {
  sections: z.array(section).max(MAX_SECTIONS),
  /** Pages that aren't in the sidebar. They are kept here, so that a new page can be told from one put away. */
  away: z.array(placed).max(100),
}
const favourites = z.array(page).max(100)

export const layoutShape = z.object({ favourites, ...arrangement })
export type Layout = z.infer<typeof layoutShape>
export type Section = Layout["sections"][number]
export type Placed = Section["pages"][number]

/** What is kept in the database. `arranged` is null while they use the template as it is. */
export const savedShape = z.object({
  favourites,
  arranged: z.object(arrangement).nullable(),
})
export type Saved = z.infer<typeof savedShape>

export const NOTHING_SAVED: Saved = { favourites: [], arranged: null }
/** What can't be read counts as nothing saved: a sidebar always shows. */
export const readSaved = (value: unknown): Saved =>
  savedShape.safeParse(value).data ?? NOTHING_SAVED

/** The section at the bottom of the sidebar, under everything else, as long as it is the last one. */
export const FOOT = "app"

/** The template as a layout. Pages it has no place for, such as the parts of a campaign, start out put away. */
export function templateFor(focus: Focus | null, isAdmin: boolean): Layout {
  const place = (item: { url: string; title: string }): Placed =>
    item.title === pageAt(item.url)?.title
      ? { page: item.url }
      : { page: item.url, name: item.title }
  const sections: Section[] = []
  for (const { id, label, entries } of sidebarFor(focus ?? NO_FOCUS).groups) {
    const plain = entries.filter((entry): entry is NavItem => !isFolder(entry))
    if (plain.length)
      sections.push({ id, title: label ?? "", pages: plain.map(place) })
    for (const folder of entries.filter(isFolder))
      sections.push({
        id: folder.id,
        title: folder.title,
        fold: folder.isOpen ? "open" : "closed",
        pages: folder.items.map(place),
      })
  }
  if (isAdmin)
    sections.push({
      id: "admin",
      title: "Admin",
      pages: ADMIN_ONLY.map(place),
    })
  sections.push({ id: FOOT, title: "", pages: FOOT_PAGES.map(place) })
  const used = new Set(
    sections.flatMap(({ pages }) => pages.map(({ page }) => page))
  )
  return {
    favourites: [],
    sections,
    away: pagesOf(isAdmin)
      .filter(({ url }) => !used.has(url))
      .map(({ url }) => ({ page: url })),
  }
}

/** Puts something back among its neighbours: after the closest one that used to be before it. */
function putBack<T>(
  list: readonly T[],
  item: T,
  order: readonly string[],
  idOf: (one: T) => string
): T[] {
  const before = order.slice(0, order.indexOf(idOf(item)))
  const at = list.findLastIndex((one) => before.includes(idOf(one)))
  return [...list.slice(0, at + 1), item, ...list.slice(at + 1)]
}
const idOfPlaced = ({ page }: Placed) => page

/** A section goes above the foot of the sidebar, if that is still last. */
const addSectionTo = (sections: Section[], added: Section): Section[] =>
  sections.at(-1)?.id === FOOT
    ? [...sections.slice(0, -1), added, sections.at(-1)!]
    : [...sections, added]

/**
 * What was saved, made to fit the pages there are now. Pages that are gone are left out. A page that is new since then
 * goes where their template has it, and where it is put away there, it is here too.
 */
export function arrange(
  { favourites, arranged }: Saved,
  focus: Focus | null,
  isAdmin: boolean
): Layout {
  const template = templateFor(focus, isAdmin)
  const known = new Set(pagesOf(isAdmin).map(({ url }) => url))
  const stars = [...new Set(favourites)].filter((page) => known.has(page))
  if (!arranged) return { ...template, favourites: stars }

  const seen = new Set<string>()
  const keep = (pages: Placed[]) =>
    pages.filter(({ page }) => {
      if (!known.has(page) || seen.has(page)) return false
      seen.add(page)
      return true
    })
  const ids = new Set<string>()
  let sections = arranged.sections
    .filter(({ id }) => !ids.has(id) && ids.add(id))
    .map((one) => ({ ...one, pages: keep(one.pages) }))
  let away = keep(arranged.away)

  for (const home of template.sections) {
    const order = home.pages.map(idOfPlaced)
    for (const item of home.pages) {
      if (seen.has(item.page)) continue
      if (!sections.some(({ id }) => id === home.id))
        sections = addSectionTo(sections, { ...home, pages: [] })
      sections = sections.map((one) =>
        one.id === home.id
          ? { ...one, pages: putBack(one.pages, item, order, idOfPlaced) }
          : one
      )
    }
  }
  away = [...away, ...template.away.filter(({ page }) => !seen.has(page))]
  return { favourites: stars, sections, away }
}

/** Without the pages this person can't open, which they aren't shown anywhere. */
export function without(layout: Layout, hidden: readonly string[]): Layout {
  if (!hidden.length) return layout
  const open = ({ page }: Placed) => !isHidden(page, hidden)
  return {
    favourites: layout.favourites.filter((page) => !isHidden(page, hidden)),
    sections: layout.sections.map((one) => ({
      ...one,
      pages: one.pages.filter(open),
    })),
    away: layout.away.filter(open),
  }
}

/**
 * What someone made of a sidebar they saw without its hidden pages, with those back where they were in `before`. So a
 * page that an admin shows again is where each person had it, also if they moved things around in between. When its
 * section is gone it is left out here, and `arrange` finds it a place.
 */
export function withHidden(
  next: Layout,
  before: Layout,
  hidden: readonly string[]
): Layout {
  if (!hidden.length) return next
  const isShut = ({ page }: Placed) => isHidden(page, hidden)
  const back = (list: Placed[], was: Placed[]) =>
    was
      .filter(isShut)
      .reduce(
        (all, item) => putBack(all, item, was.map(idOfPlaced), idOfPlaced),
        list
      )
  const seen = without(next, hidden)
  return {
    favourites: before.favourites
      .filter((page) => isHidden(page, hidden))
      .reduce(
        (all, page) => putBack(all, page, before.favourites, (one) => one),
        seen.favourites
      ),
    sections: seen.sections.map((one) => ({
      ...one,
      pages: back(
        one.pages,
        before.sections.find(({ id }) => id === one.id)?.pages ?? []
      ),
    })),
    away: back(seen.away, before.away),
  }
}

/** The page's name, picture and address. A campaign called by the name of its own first part looks like that part. */
export function itemFor({ page, name }: Placed) {
  const item = pageAt(page)!
  const look = LEAD_LOOKS.get(page)
  if (name && look?.title === name) return look
  return name ? { ...item, title: name } : item
}

/** The layout as the sidebar draws it. A folder goes under whatever is above it, and an empty section isn't there. */
export function groupsOf({ sections }: Pick<Layout, "sections">): NavGroup[] {
  const groups: NavGroup[] = []
  for (const { id, title, fold, pages } of sections) {
    if (!pages.length) continue
    const items = pages.map(itemFor)
    if (!fold) {
      groups.push({ id, label: title || undefined, entries: items })
      continue
    }
    const folder: NavFolder = {
      id,
      title: title || "More",
      icon: folderIcon(id),
      items,
      isOpen: fold === "open",
    }
    const last = groups.at(-1)
    if (last) last.entries = [...last.entries, folder]
    else groups.push({ id, entries: [folder] })
  }
  return groups
}

const FOLDER_ICONS = new Map(
  FOCUSES.flatMap(({ id }) => sidebarFor(id).groups)
    .flatMap(({ entries }) => entries.filter(isFolder))
    .map(({ id, icon }) => [id, icon])
)
const folderIcon = (id: string) => FOLDER_ICONS.get(id) ?? FolderIcon

/** The page that opens first: the one for what they came for, or else the first in their sidebar that they can open. */
export function homeIn(
  focus: Focus | null,
  layout: Layout,
  hidden: readonly string[]
): string {
  const home = homeOf(focus)
  if (!isHidden(home, hidden)) return home
  // Nobody comes for their bills or their settings, wherever they keep them.
  const aside = [...OTHERS, ...FOOT_PAGES].map(({ url }) => url)
  const own = layout.sections
    .flatMap(({ pages }) => pages.map(({ page }) => page))
    .filter((page) => !aside.includes(page))
  return (
    [...layout.favourites, ...own].find((page) => !isHidden(page, hidden)) ??
    "/settings"
  )
}

/* ---------- Changing it ---------- */

/** Where a page can be: the id of a section, or this. */
export const AWAY = "away"

export function placeOf(layout: Layout, page: string) {
  const lists = [
    ...layout.sections.map(({ id, pages }) => ({ id, pages })),
    { id: AWAY, pages: layout.away },
  ]
  for (const { id, pages } of lists) {
    const index = pages.findIndex((one) => one.page === page)
    if (index >= 0) return { id, index, of: pages.length, item: pages[index] }
  }
  return null
}

/** Moves a page to a section, or puts it away. `before`: the page it goes in front of; without it, it goes last. */
export function movePage(
  layout: Layout,
  page: string,
  to: string,
  before?: string
): Layout {
  const from = placeOf(layout, page)
  const exists = to === AWAY || layout.sections.some(({ id }) => id === to)
  if (!from || !exists || before === page) return layout
  const change = (id: string, pages: Placed[]) => {
    const rest = pages.filter((one) => one.page !== page)
    if (id !== to) return rest
    const at = rest.findIndex((one) => one.page === before)
    return at < 0
      ? [...rest, from.item]
      : [...rest.slice(0, at), from.item, ...rest.slice(at)]
  }
  return {
    ...layout,
    sections: layout.sections.map((one) => ({
      ...one,
      pages: change(one.id, one.pages),
    })),
    away: change(AWAY, layout.away),
  }
}

/** One place up or down. Past the end of its section it goes into the next one. */
export function stepPage(layout: Layout, page: string, by: -1 | 1): Layout {
  const from = placeOf(layout, page)
  if (!from || from.id === AWAY) return layout
  const at = layout.sections.findIndex(({ id }) => id === from.id)
  const { pages } = layout.sections[at]
  const next = from.index + by
  if (next >= 0 && next < pages.length)
    return movePage(
      layout,
      page,
      from.id,
      by < 0 ? pages[next].page : pages[next + 1]?.page
    )
  const beside = layout.sections[at + by]
  return beside
    ? movePage(
        layout,
        page,
        beside.id,
        by > 0 ? beside.pages[0]?.page : undefined
      )
    : layout
}

const swap = <T>(list: readonly T[], at: number, by: -1 | 1): T[] => {
  const next = [...list]
  if (at < 0 || !(at + by in next)) return next
  ;[next[at], next[at + by]] = [next[at + by], next[at]]
  return next
}

export const stepSection = (
  layout: Layout,
  id: string,
  by: -1 | 1
): Layout => ({
  ...layout,
  sections: swap(
    layout.sections,
    layout.sections.findIndex((one) => one.id === id),
    by
  ),
})

export const stepFavourite = (
  layout: Layout,
  page: string,
  by: -1 | 1
): Layout => ({
  ...layout,
  favourites: swap(layout.favourites, layout.favourites.indexOf(page), by),
})

export const setFavourite = (
  layout: Layout,
  page: string,
  on: boolean
): Layout => ({
  ...layout,
  favourites: on
    ? [...new Set([...layout.favourites, page])]
    : layout.favourites.filter((one) => one !== page),
})

const added = (layout: Layout, section: Section): Layout =>
  layout.sections.length >= MAX_SECTIONS
    ? layout
    : { ...layout, sections: addSectionTo(layout.sections, section) }

export const addSection = (layout: Layout, id: string, title: string) =>
  added(layout, { id, title, pages: [] })

/** A folder, open at first, with these pages in it, wherever they were. */
export const addFolder = (
  layout: Layout,
  id: string,
  title: string,
  pages: readonly string[]
): Layout =>
  pages.reduce(
    (made, page) => movePage(made, page, id),
    added(layout, { id, title, fold: "open", pages: [] })
  )

/** For a section or folder that someone adds. */
export const newId = () => `own-${Math.random().toString(36).slice(2, 10)}`

export const changeSection = (
  layout: Layout,
  id: string,
  change: Partial<Pick<Section, "title" | "fold">>
): Layout => ({
  ...layout,
  sections: layout.sections.map((one) =>
    one.id === id ? { ...one, ...change } : one
  ),
})

/** Its pages are put away, not lost. */
export const removeSection = (layout: Layout, id: string): Layout => ({
  ...layout,
  sections: layout.sections.filter((one) => one.id !== id),
  away: [
    ...layout.away,
    ...(layout.sections.find((one) => one.id === id)?.pages ?? []),
  ],
})

/** An empty name, or its own, gives the page its own name back. */
export function renamePage(layout: Layout, page: string, name: string): Layout {
  const wanted = name.trim().slice(0, MAX_NAME)
  const change = (one: Placed): Placed =>
    one.page !== page
      ? one
      : !wanted || wanted === pageAt(page)?.title
        ? { page }
        : { page, name: wanted }
  return {
    ...layout,
    sections: layout.sections.map((one) => ({
      ...one,
      pages: one.pages.map(change),
    })),
    away: layout.away.map(change),
  }
}
