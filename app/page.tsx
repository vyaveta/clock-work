import { redirect } from "next/navigation"
import { homeOf } from "@/features/welcome/lib/focus"
import { focusOf } from "@/features/welcome/server/focus"
import { requireAuth } from "@/lib/auth-utils"

/** Where every sign-in, and the installed app, starts: the page of what someone came for, or the question about it. */
export default async function StartPage() {
  const { user } = await requireAuth()
  const focus = await focusOf(user.id)
  redirect(focus ? homeOf(focus) : "/welcome")
}
