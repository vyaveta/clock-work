import type { Metadata } from "next"
import { CodebasePage } from "@/features/codebases/components/codebase-page"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Codebase" }

export default async function OneCodebasePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAuth()
  const { id } = await params
  // It is in the person's own database, which can take a moment, so the page asks for it by itself.
  return <CodebasePage key={id} id={id} />
}
