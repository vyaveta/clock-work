"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { PlayIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Panel } from "@/features/learning/components/figures"
import { addDays } from "@/features/learning/lib/dates"
import { cn } from "@/lib/utils"
import { getStudySet, prepareWords } from "../client/api"
import { dueBy, freshLeft } from "../lib/cards"
import type { Language } from "../lib/catalog"
import type { CourseSummary, StudySet } from "../types"
import { Flashcards } from "./flashcards"

const plural = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? "" : "s"}`

function whatNow(due: number, fresh: number) {
  if (due && fresh)
    return `${plural(due, "word")} to look at again, and ${fresh} new`
  if (due) return `${plural(due, "word")} to look at again`
  if (fresh) return `${plural(fresh, "new word")}`
  return "Done for today"
}

const DAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" })

/** How many words come back on each of the next days. */
function Ahead({ due, today }: { due: Record<string, number>; today: string }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(today, index)
    return { day, count: index ? (due[day] ?? 0) : dueBy(due, today) }
  })
  const most = Math.max(1, ...days.map(({ count }) => count))
  return (
    <Panel title="Coming back" hint="Words to look at again, by day">
      <ol className="grid h-32 grid-cols-7 gap-2">
        {days.map(({ day, count }, index) => (
          <li key={day} className="flex flex-col items-center gap-1">
            <span className="text-xs tabular-nums">{count || ""}</span>
            <span className="flex w-full max-w-8 flex-1 items-end">
              <span
                className={cn(
                  "w-full rounded-t-sm",
                  count ? "bg-primary" : "bg-muted"
                )}
                style={{ height: count ? `${(count / most) * 100}%` : 2 }}
              />
            </span>
            <span className="text-xs text-muted-foreground">
              {index ? DAY.format(new Date(`${day}T00:00:00Z`)) : "Today"}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  )
}

const HOW: [string, string][] = [
  [
    "See it and hear it",
    "Each new word comes with its meaning, its sound and an example.",
  ],
  [
    "Say it before you look",
    "It is asked both ways a little later, with other words in between.",
  ],
  [
    "Meet it again",
    "It comes back after 1, 3, 7, 16, 35 and 90 days. If you forget it, sooner.",
  ],
]

/** Today's words: what is waiting, the cards themselves, and how it went. */
export function StudyTab({
  course,
  language,
  today,
  active,
  onPractise,
  onChanged,
}: {
  course: CourseSummary
  language: Language
  today: string
  active: boolean
  onPractise: () => void
  /** Words were learned, so the numbers on the page are old. */
  onChanged: () => void
}) {
  const [round, setRound] = useState<{ set: StudySet; key: number } | null>(
    null
  )
  const start = useMutation({
    mutationFn: (more: number) =>
      getStudySet({ language: language.id, today, more }),
    onSuccess: (set) => {
      if (set.trouble) toast.info(set.trouble)
      if (set.due.length + set.fresh.length) {
        setRound({ set, key: Date.now() })
        // So that tomorrow's words are there at once.
        void prepareWords(language.id)
      } else setRound(null)
      onChanged()
    },
    onError: (error) =>
      toast.error("Could not get your words", { description: error.message }),
  })

  if (round)
    return (
      <Flashcards
        key={round.key}
        set={round.set}
        course={course}
        language={language}
        today={today}
        active={active}
        busy={start.isPending}
        onDone={onChanged}
        onClose={() => {
          setRound(null)
          onChanged()
        }}
        onMore={(count) => start.mutate(count)}
        onPractise={() => {
          setRound(null)
          onChanged()
          onPractise()
        }}
      />
    )

  const due = today ? dueBy(course.due, today) : 0
  const fresh = today ? freshLeft(course, today) : 0
  const first = course.learned === 0
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
      <section className="flex flex-col items-start gap-4 rounded-xl border bg-card p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold">
            {today ? whatNow(due, fresh) : "Your words"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {first
              ? `Your first ${language.name} words. It takes about ${Math.max(3, Math.round(fresh * 0.7))} minutes.`
              : due + fresh
                ? "A few minutes a day beats an hour a week."
                : "Come back tomorrow, or learn a few more now."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {due + fresh > 0 && (
            <Button
              size="lg"
              onClick={() => start.mutate(0)}
              disabled={!today || start.isPending}
            >
              {start.isPending ? <Spinner /> : <PlayIcon />}
              {start.isPending ? "Getting your words…" : "Start"}
            </Button>
          )}
          {due + fresh === 0 && today && (
            <>
              <Button size="lg" onClick={onPractise}>
                Practise
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => start.mutate(5)}
                disabled={start.isPending}
              >
                {start.isPending && <Spinner />}
                Learn 5 more words
              </Button>
            </>
          )}
        </div>
        {first && (
          <ol className="grid gap-4 border-t pt-4 sm:grid-cols-3">
            {HOW.map(([title, about], index) => (
              <li key={title} className="text-sm">
                <p className="font-medium">
                  {index + 1}. {title}
                </p>
                <p className="mt-0.5 text-muted-foreground">{about}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
      {today && <Ahead due={course.due} today={today} />}
    </div>
  )
}
