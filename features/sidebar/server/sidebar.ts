import "server-only"
import { cache } from "react"
import { NO_FOCUS, readFocus, type Focus } from "@/features/welcome/lib/focus"
import { focusOf } from "@/features/welcome/server/focus"
import { isAdmin as hasAdminRole } from "@/lib/account-policy"
import prisma from "@/lib/db"
import { Prisma } from "@/lib/generated/prisma/client"
import { hiddenPages } from "@/lib/page-access"
import {
  arrange,
  homeIn,
  NOTHING_SAVED,
  readSaved,
  setFavourite,
  templateFor,
  withHidden,
  without,
  type Layout,
  type Saved,
} from "../lib/layout"

/** What the sidebar, and the page for arranging it, need to know about someone. */
export type SidebarView = {
  focus: Focus | null
  /** Only what this person can open. */
  layout: Layout
  /** They moved something, so it is no longer the template as it is. */
  isOwn: boolean
  isAdmin: boolean
  /** The pages that are hidden from everyone but admins. */
  hidden: string[]
  /** The page that opens first. */
  home: string
}

const isMissingColumn = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2022"

let hasTold = false

/** Where it can't be read, such as before the migration has run, people get the template: a sidebar always shows. */
const savedOf = cache(async (userId: string): Promise<Saved> => {
  try {
    const row = await prisma.userFocus.findUnique({
      where: { userId },
      select: { sidebar: true },
    })
    return readSaved(row?.sidebar)
  } catch (error) {
    if (!hasTold) console.error("Could not read someone's sidebar", error)
    hasTold = true
    return NOTHING_SAVED
  }
})

/** Drawn for a moment around a page that sends them to sign in. */
export const SIGNED_OUT: SidebarView = {
  focus: null,
  layout: templateFor(null, false),
  isOwn: false,
  isAdmin: false,
  hidden: [],
  home: "/",
}

export const sidebarOf = cache(async (userId: string): Promise<SidebarView> => {
  const [isAdmin, focus, saved, hidden] = await Promise.all([
    hasAdminRole(userId),
    focusOf(userId),
    savedOf(userId),
    hiddenPages(),
  ])
  const closed = isAdmin ? [] : hidden
  const layout = without(arrange(saved, focus, isAdmin), closed)
  return {
    focus,
    layout,
    isOwn: saved.arranged !== null,
    isAdmin,
    hidden,
    home: homeIn(focus, layout, closed),
  }
})

/** Saving never goes by a copy that was read earlier in the same request, and says so when it can't be read. */
async function change(
  userId: string,
  make: (now: {
    saved: Saved
    focus: Focus | null
    isAdmin: boolean
    closed: string[]
  }) => Saved,
  focus?: Focus
) {
  const [isAdmin, row, hidden] = await Promise.all([
    hasAdminRole(userId),
    prisma.userFocus.findUnique({
      where: { userId },
      select: { focus: true, sidebar: true },
    }),
    hiddenPages(),
  ])
  const sidebar = make({
    saved: readSaved(row?.sidebar),
    focus: row && (readFocus(row.focus) ?? NO_FOCUS),
    isAdmin,
    closed: isAdmin ? [] : hidden,
  }) as Prisma.InputJsonObject
  await prisma.userFocus.upsert({
    where: { userId },
    create: { userId, focus: focus ?? NO_FOCUS, sidebar },
    update: { ...(focus && { focus }), sidebar },
    select: { userId: true },
  })
}

/** Keeps how someone arranged it. They didn't see the pages that are hidden from them, so those stay where they were. */
export const saveLayout = (userId: string, layout: Layout) =>
  change(userId, ({ saved, focus, isAdmin, closed }) => {
    const next = arrange(
      {
        favourites: layout.favourites,
        arranged: { sections: layout.sections, away: layout.away },
      },
      focus,
      isAdmin
    )
    const { favourites, sections, away } = withHidden(
      next,
      arrange(saved, focus, isAdmin),
      closed
    )
    return { favourites, arranged: { sections, away } }
  })

/** One page in or out of the favourites, from the page itself. The rest of the sidebar stays with its template. */
export const saveFavourite = (userId: string, page: string, on: boolean) =>
  change(userId, ({ saved, focus, isAdmin, closed }) => {
    const before = arrange(saved, focus, isAdmin)
    const seen = without(before, closed)
    // Nobody marks a page that they can't open.
    const known = [...seen.sections.flatMap(({ pages }) => pages), ...seen.away]
    if (on && !known.some((one) => one.page === page)) return saved
    const { favourites } = withHidden(
      setFavourite(seen, page, on),
      before,
      closed
    )
    return { ...saved, favourites }
  })

/** Starts again from a template. Favourites are theirs, so they stay. */
export async function startFrom(userId: string, focus: Focus) {
  try {
    await change(userId, ({ saved }) => ({ ...saved, arranged: null }), focus)
  } catch (error) {
    // The app was updated and the migration hasn't run. The welcome question must still take an answer.
    if (!isMissingColumn(error)) throw error
    await prisma.userFocus.upsert({
      where: { userId },
      create: { userId, focus },
      update: { focus },
      select: { userId: true },
    })
  }
}
