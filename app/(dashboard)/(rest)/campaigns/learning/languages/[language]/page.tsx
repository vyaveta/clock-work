import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { CourseView } from "@/features/languages/components/course-view"
import { languageOf } from "@/features/languages/lib/catalog"
import { LANGUAGES_PAGE } from "@/features/languages/lib/pages"
import { coursesOf } from "@/features/languages/server/service"
import { addDays, localDay } from "@/features/learning/lib/dates"
import { listActivity } from "@/features/learning/server/store"
import { requirePage } from "@/lib/page-access"

type Props = { params: Promise<{ language: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: languageOf((await params).language)?.name ?? "Languages" }
}

export default async function LanguagePage({ params }: Props) {
  const session = await requirePage("/campaigns/learning/languages")
  const { language } = await params
  if (!languageOf(language)) notFound()
  const today = localDay()
  const [courses, activity] = await Promise.all([
    coursesOf(session.user.id, today),
    listActivity(session.user.id, addDays(today, -400)),
  ])
  // They came by a link, and have yet to add it.
  if (!courses.some((course) => course.language === language))
    redirect(`${LANGUAGES_PAGE}?add=${language}`)
  return (
    <CourseView
      key={language}
      id={language}
      initial={courses}
      initialActivity={activity}
    />
  )
}
