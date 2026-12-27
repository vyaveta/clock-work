import type { Metadata } from "next"
import { CodebasesHome } from "@/features/codebases/components/codebases-home"
import { placeOf } from "@/features/codebases/server/home"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Codebases" }

export default async function CodebasesPage() {
  const session = await requirePage("/campaigns/learning/codebases")
  return <CodebasesHome initial={await placeOf(session.user.id)} />
}
