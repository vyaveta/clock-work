import type { Metadata } from "next"
import { Shortcuts } from "@/features/settings/components/shortcuts"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Keyboard shortcuts" }

export default async function ShortcutsPage() {
  await requireAuth()
  return <Shortcuts />
}
