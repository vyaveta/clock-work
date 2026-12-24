"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { PlusIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { LearningNav } from "@/features/learning/components/learning-nav"
import { useToday } from "@/features/learning/components/use-today"
import { useCourses } from "../hooks/use-courses"
import { dueBy, freshLeft } from "../lib/cards"
import { languageOf, levelOf } from "../lib/catalog"
import { LANGUAGES_PAGE, languagePage } from "../lib/pages"
import type { CourseSummary } from "../types"
import { AddLanguage } from "./add-language"

function CourseCard({
  course,
  today,
}: {
  course: CourseSummary
  today: string
}) {
  const language = languageOf(course.language)!
  const due = today ? dueBy(course.due, today) : 0
  const fresh = today ? freshLeft(course, today) : 0
  return (
    <Link
      href={languagePage(course.language)}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors outline-none hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-medium">{language.name}</h2>
          <p lang={language.speech} className="text-sm text-muted-foreground">
            {language.own}
          </p>
        </div>
        <Badge variant="outline">{levelOf(language, course.level).name}</Badge>
      </div>
      <p className="text-sm">
        {course.learned
          ? `${course.learned} word${course.learned === 1 ? "" : "s"} learned`
          : "Ready for your first words"}
      </p>
      <div className="mt-auto flex min-h-6 flex-wrap gap-1.5">
        {due > 0 && <Badge variant="secondary">{due} to review</Badge>}
        {fresh > 0 && <Badge variant="outline">{fresh} new today</Badge>}
        {today && due + fresh === 0 && (
          <Badge variant="outline">Done for today</Badge>
        )}
      </div>
    </Link>
  )
}

/** The languages someone learns, and adding another. */
export function LanguagesHome({ initial }: { initial: CourseSummary[] }) {
  const today = useToday()
  const { courses, refresh } = useCourses(initial)
  const router = useRouter()
  const params = useSearchParams()
  // A link can ask for a language: ?add=zh, or ?add for the list.
  const wanted = params.get("add")
  const [pressed, setPressed] = useState(false)
  const adding = pressed || wanted !== null || courses.length === 0

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <LearningNav current="languages" />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Languages
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Learn the most useful words first, hear them, practise them, and
            talk with Pika in the language you learn.
          </p>
        </div>
        {!adding && (
          <Button onClick={() => setPressed(true)}>
            <PlusIcon />
            Add a language
          </Button>
        )}
      </header>

      {adding && (
        <AddLanguage
          // Another link asks for another language.
          key={wanted ?? ""}
          learning={courses.map(({ language }) => language)}
          start={wanted ?? undefined}
          today={today}
          onAdded={refresh}
          onCancel={
            courses.length
              ? () => {
                  setPressed(false)
                  if (wanted !== null) router.replace(LANGUAGES_PAGE)
                }
              : undefined
          }
        />
      )}

      {courses.length > 0 && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <CourseCard key={course.language} course={course} today={today} />
          ))}
        </section>
      )}
    </div>
  )
}
