import "server-only"
import { cache } from "react"
import prisma from "@/lib/db"
import { NO_FOCUS, readFocus, type Focus } from "../lib/focus"

let hasTold = false

/**
 * What someone uses Clock Work for. Null: they haven't been asked yet. Where it can't be read, such as before the
 * migration has run, they get the usual pages and no question: this never stands between them and the app.
 */
export const focusOf = cache(async (userId: string): Promise<Focus | null> => {
  try {
    const row = await prisma.userFocus.findUnique({
      where: { userId },
      select: { focus: true },
    })
    return row && (readFocus(row.focus) ?? NO_FOCUS)
  } catch (error) {
    // Every page asks for it, and saying it once is enough.
    if (!hasTold)
      console.error("Could not read what people use the app for", error)
    hasTold = true
    return NO_FOCUS
  }
})

export async function saveFocus(userId: string, focus: Focus) {
  await prisma.userFocus.upsert({
    where: { userId },
    create: { userId, focus },
    update: { focus },
  })
}
