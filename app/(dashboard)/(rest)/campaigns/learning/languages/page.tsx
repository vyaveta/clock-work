import type { Metadata } from "next"
import { LanguagesHome } from "@/features/languages/components/languages-home"
import { coursesOf } from "@/features/languages/server/service"
import { localDay } from "@/features/learning/lib/dates"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Languages" }

export default async function LanguagesPage() {
  const session = await requirePage("/campaigns/learning/languages")
  return (
    <LanguagesHome initial={await coursesOf(session.user.id, localDay())} />
  )
}
