import { redirect } from "next/navigation"
import { sidebarOf } from "@/features/sidebar/server/sidebar"
import { requireAuth } from "@/lib/auth-utils"

/** Where every sign-in, and the installed app, starts: the page of what someone came for, or the question about it. */
export default async function StartPage() {
  const { user } = await requireAuth()
  const { focus, home } = await sidebarOf(user.id)
  redirect(focus ? home : "/welcome")
}
