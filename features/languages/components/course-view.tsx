"use client"

import { parseAsStringLiteral, useQueryState } from "nuqs"
import { useQuery } from "@tanstack/react-query"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Stat } from "@/features/learning/components/figures"
import { useToday } from "@/features/learning/components/use-today"
import { streakOf } from "@/features/learning/lib/schedule"
import type { ActivityDay } from "@/features/learning/types"
import { useTRPC } from "@/trpc/client"
import { useCourses } from "../hooks/use-courses"
import { VoiceProvider } from "../hooks/use-voice"
import { dueBy, freshLeft } from "../lib/cards"
import { languageOf, levelOf } from "../lib/catalog"
import type { CourseSummary } from "../types"
import { Credits } from "./credits"
import { PracticeTab } from "./practice-tab"
import { SettingsTab } from "./settings-tab"
import { StudyTab } from "./study-tab"
import { TalkTab } from "./talk-tab"
import { WordsTab } from "./words-tab"

const TABS = ["study", "practice", "talk", "words", "settings"] as const
type Tab = (typeof TABS)[number]

const TAB_LABEL: Record<Tab, string> = {
  study: "Study",
  practice: "Practice",
  talk: "Talk",
  words: "Words",
  settings: "Settings",
}

/** One language: today's words, practice, conversations, every word so far, and how it is learned. */
export function CourseView({
  id,
  initial,
  initialActivity,
}: {
  id: string
  initial: CourseSummary[]
  initialActivity: ActivityDay[]
}) {
  const language = languageOf(id)!
  const trpc = useTRPC()
  const today = useToday()
  const { courses, refresh, change } = useCourses(initial)
  const { data: activity } = useQuery(
    trpc.learning.activity.queryOptions(undefined, {
      initialData: initialActivity,
    })
  )
  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(TABS).withDefault("study")
  )
  const course = courses.find((one) => one.language === id)
  // It was just removed, and the page is about to change.
  if (!course) return null

  const due = today ? dueBy(course.due, today) : 0
  const fresh = today ? freshLeft(course, today) : 0
  const streak = today ? streakOf(activity, today) : null
  const show = (next: Tab) => void setTab(next)

  return (
    <VoiceProvider language={language} slow={course.slow}>
      <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <header>
          <h1 className="flex flex-wrap items-baseline gap-x-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            {language.name}
            <span
              lang={language.speech}
              className="text-xl font-normal text-muted-foreground"
            >
              {language.own}
            </span>
          </h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant="outline">
              {levelOf(language, course.level).name}
            </Badge>
            <Badge variant="outline">{course.perDay} new words a day</Badge>
          </div>
        </header>

        <section className="grid grid-cols-2 rounded-xl border bg-card lg:grid-cols-4 lg:divide-x">
          <Stat
            label="Words learned"
            value={course.learned}
            hint={
              course.learned ? "And coming back in time" : "Your first are next"
            }
          />
          <Stat
            label="To review"
            value={due}
            hint={due ? "Due today" : "All caught up"}
          />
          <Stat
            label="New today"
            value={today ? course.perDay - fresh : 0}
            hint={`of ${course.perDay}`}
          />
          <Stat
            label="Streak"
            value={`${streak?.current ?? 0} day${streak?.current === 1 ? "" : "s"}`}
            hint={
              streak && !streak.today && streak.current > 0
                ? "Study today to keep it"
                : `Best: ${streak?.longest ?? 0}`
            }
          />
        </section>

        <Tabs
          value={tab}
          onValueChange={(value) => show(value as Tab)}
          className="gap-4"
        >
          {/* The padding holds the tabs' underline, which would else make this scroll up and down. */}
          <div className="no-scrollbar overflow-x-auto pb-0.5">
            <TabsList>
              {TABS.map((item) => (
                <TabsTrigger key={item} value={item} className="px-3">
                  {TAB_LABEL[item]}
                  {item === "study" && due + fresh > 0 && (
                    <Badge variant="secondary">{due + fresh}</Badge>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {/* These stay when another tab is opened, so they can be gone back to. */}
          <TabsContent
            value="study"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <StudyTab
              course={course}
              language={language}
              today={today}
              active={tab === "study"}
              onPractise={() => show("practice")}
              onChanged={refresh}
            />
          </TabsContent>
          <TabsContent
            value="practice"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <PracticeTab
              course={course}
              language={language}
              today={today}
              active={tab === "practice"}
              onStudy={() => show("study")}
              onChanged={refresh}
            />
          </TabsContent>
          <TabsContent
            value="talk"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <TalkTab
              course={course}
              language={language}
              today={today}
              active={tab === "talk"}
              onChanged={refresh}
            />
          </TabsContent>
          <TabsContent value="words">
            <WordsTab language={language} today={today} onChanged={refresh} />
          </TabsContent>
          <TabsContent value="settings">
            <SettingsTab
              course={course}
              language={language}
              onChange={(settings) => void change(id, settings)}
              onRemoved={refresh}
            />
          </TabsContent>
        </Tabs>

        <Credits language={language} />
      </div>
    </VoiceProvider>
  )
}
