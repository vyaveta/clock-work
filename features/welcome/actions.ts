"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireAuth } from "@/lib/auth-utils"
import { sidebarOf, startFrom } from "@/features/sidebar/server/sidebar"
import { readFocus, type Focus } from "./lib/focus"

const NOT_SAVED = "That wasn't saved. Please try again."

async function save(userId: string, value: unknown): Promise<Focus | null> {
  const focus = readFocus(value)
  if (!focus) return null
  try {
    await startFrom(userId, focus)
  } catch (error) {
    console.error("Could not save what someone uses the app for", error)
    return null
  }
  // The sidebar is in the layout, which browsers keep while the pages inside it change.
  revalidatePath("/", "layout")
  return focus
}

/** The welcome page: saves the answer and opens the page that goes with it. Returns what to say if that failed. */
export async function answerWelcome(_: string | null, form: FormData) {
  const { user } = await requireAuth()
  const focus = await save(user.id, form.get("focus"))
  if (!focus) return NOT_SAVED
  // Not always the page of the answer: an admin can have hidden that one.
  redirect((await sidebarOf(user.id)).home)
}

/** Settings: starts the sidebar again from a template, in place. Returns what to say if that failed. */
export async function changeFocus(focus: Focus) {
  const { user } = await requireAuth()
  return (await save(user.id, focus)) ? null : NOT_SAVED
}
