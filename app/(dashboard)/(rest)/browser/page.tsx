import type { Metadata } from "next"
import { BrowserView } from "@/features/live-browser/components/browser-view"
import { notFound } from "next/navigation"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Browser" }

export default async function BrowserPage() {
  const session = await requireAuth()
  // Not finished, so for anyone else the page doesn't exist.
  if (!(await isAdmin(session.user.id))) notFound()
  return <BrowserView />
}
