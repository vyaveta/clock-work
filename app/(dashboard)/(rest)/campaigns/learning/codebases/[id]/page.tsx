import type { Metadata } from "next"
import { CodebasePage } from "@/features/codebases/components/codebase-page"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Codebase" }

export default async function OneCodebasePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requirePage("/campaigns/learning/codebases")
  const { id } = await params
  // It is in the person's own database, which can take a moment, so the page asks for it by itself.
  return <CodebasePage key={id} id={id} />
}
