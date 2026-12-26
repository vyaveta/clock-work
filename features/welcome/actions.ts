"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireAuth } from "@/lib/auth-utils"
import { homeOf, readFocus, type Focus } from "./lib/focus"
import { saveFocus } from "./server/focus"

const NOT_SAVED = "That wasn't saved. Please try again."

async function save(value: unknown): Promise<Focus | null> {
  const { user } = await requireAuth()
  const focus = readFocus(value)
  if (!focus) return null
  try {
    await saveFocus(user.id, focus)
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
  const focus = await save(form.get("focus"))
  if (!focus) return NOT_SAVED
  redirect(homeOf(focus))
}

/** Settings: the sidebar changes in place. Returns what to say if that failed. */
export async function changeFocus(focus: Focus) {
  return (await save(focus)) ? null : NOT_SAVED
}
