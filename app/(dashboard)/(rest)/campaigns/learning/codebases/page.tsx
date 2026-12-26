import type { Metadata } from "next"
import { CodebasesHome } from "@/features/codebases/components/codebases-home"
import { placeOf } from "@/features/codebases/server/home"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Codebases" }

export default async function CodebasesPage() {
  const session = await requireAuth()
  return <CodebasesHome initial={await placeOf(session.user.id)} />
}
