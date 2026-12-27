import type { Metadata } from "next"
import { FilesHome } from "@/features/documents/components/files-home"
import { filesOverview } from "@/features/documents/server/service"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Files" }

export default async function FilesPage() {
  const session = await requirePage("/campaigns/learning/files")
  return <FilesHome initial={await filesOverview(session.user.id)} />
}
