"use server"

import { revalidatePath } from "next/cache"
import z from "zod"
import { requireAuth } from "@/lib/auth-utils"
import { layoutShape, type Layout } from "./lib/layout"
import { saveFavourite, saveLayout } from "./server/sidebar"

const NOT_SAVED = "Please try again in a moment."

/** Runs a change for whoever is signed in. Returns what to say if it wasn't saved. */
async function save(change: (userId: string) => Promise<unknown>) {
  const { user } = await requireAuth()
  try {
    await change(user.id)
  } catch (error) {
    console.error("Could not save someone's sidebar", error)
    return NOT_SAVED
  }
  // The sidebar is in the layout, which browsers keep while the pages inside it change.
  revalidatePath("/", "layout")
  return null
}

export async function changeSidebar(layout: Layout) {
  const parsed = layoutShape.safeParse(layout)
  if (!parsed.success) return "Something in it can't be saved."
  return save((userId) => saveLayout(userId, parsed.data))
}

const favourite = z.object({ page: z.string().max(100), on: z.boolean() })

export async function markFavourite(page: string, on: boolean) {
  const parsed = favourite.safeParse({ page, on })
  if (!parsed.success) return NOT_SAVED
  return save((userId) =>
    saveFavourite(userId, parsed.data.page, parsed.data.on)
  )
}
