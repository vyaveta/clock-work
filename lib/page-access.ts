import "server-only"
import { cache } from "react"
import { notFound } from "next/navigation"
import { isHidden } from "@/features/sidebar/lib/hidden"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import prisma from "@/lib/db"
import { Prisma } from "@/lib/generated/prisma/client"

/**
 * Pages an admin hid from everyone else. Every page, tRPC procedure and API route that belongs to one asks here, on
 * every request, so hiding a page counts at once. Documented in documentation/HIDDEN_PAGES.md.
 */

/** The table isn't there: the app was updated and the migration hasn't run. Then nothing was ever hidden. */
const isMissing = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2021"

/** Read once while a page is put together. Any other failure is thrown: a page is never opened because of one. */
export const hiddenPages = cache(async (): Promise<string[]> => {
  try {
    const rows = await prisma.hiddenPage.findMany({
      select: { page: true },
      orderBy: { page: "asc" },
    })
    return rows.map(({ page }) => page)
  } catch (error) {
    if (isMissing(error)) return []
    throw error
  }
})

/** Whether someone can't have any of these pages. A thing that several pages use is there while one of them is. */
export async function isClosedTo(userId: string, ...pages: string[]) {
  const hidden = await hiddenPages()
  return (
    hidden.length > 0 &&
    pages.every((page) => isHidden(page, hidden)) &&
    !(await isAdmin(userId))
  )
}

/** For a page: signed in, and allowed to open it. For anyone else a hidden page doesn't exist. */
export async function requirePage(page: string) {
  const session = await requireAuth()
  if (await isClosedTo(session.user.id, page)) notFound()
  return session
}

export const PAGE_CLOSED = "This page isn't available."

/** For an API route: what to answer when its pages are hidden, or null to go on. */
export async function refuseHidden(userId: string, ...pages: string[]) {
  return (await isClosedTo(userId, ...pages))
    ? Response.json({ error: PAGE_CLOSED }, { status: 403 })
    : null
}
