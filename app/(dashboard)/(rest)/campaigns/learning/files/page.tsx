import type { Metadata } from "next"
import { FilesHome } from "@/features/documents/components/files-home"
import { filesOverview } from "@/features/documents/server/service"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Files" }

export default async function FilesPage() {
  const session = await requireAuth()
  return <FilesHome initial={await filesOverview(session.user.id)} />
}
