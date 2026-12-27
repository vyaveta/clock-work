"use client"

import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"
import {
  BookOpenIcon,
  CheckIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
  SparklesIcon,
  TriangleAlertIcon,
  TvMinimalPlayIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useTRPC } from "@/trpc/client"
import type { LearningPlan, Lesson, SearchKind, Topic } from "../types"
import { learningPost } from "./api"
import { InlineText, Markdown } from "./markdown"
import type { Keep } from "./use-plan"

const SEARCH_LABEL: Record<SearchKind, string> = {
  video: "Videos",
  article: "Articles",
  docs: "Docs",
}

/** A search, not a link: an AI makes up addresses. */
const searchUrl = ({ kind, query }: Lesson["searches"][number]) =>
  `https://www.google.com/search?q=${encodeURIComponent(kind === "docs" ? `${query} documentation` : query)}`

const MATERIAL =
  "flex h-full w-full items-start justify-between gap-2 rounded-lg border p-2.5 text-left text-sm transition-colors hover:border-primary/60"

export function LessonTab({
  plan,
  topic,
  lesson,
  loading,
  today,
  keep,
  onFindVideos,
}: {
  plan: LearningPlan
  topic: Topic
  lesson: Lesson | null
  loading: boolean
  today: string
  keep: Keep
  /** Videos are searched for and watched here, on their own tab. */
  onFindVideos: (query: string) => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const contentKey = trpc.learning.content.queryKey({
    planId: plan.id,
    topicId: topic.id,
  })
  // Named, so it still shows as running after switching to another topic and back.
  const mutationKey = ["learning-lesson", plan.id, topic.id]
  const writing = useIsMutating({ mutationKey }) > 0
  const write = useMutation({
    mutationKey,
    mutationFn: (regenerate: boolean) =>
      learningPost<{ plan: LearningPlan; lesson: Lesson }>("topics", {
        action: "lesson",
        planId: plan.id,
        topicId: topic.id,
        today,
        regenerate,
      }),
    onSuccess: ({ plan: next, lesson: written }) => {
      keep(next)
      queryClient.setQueryData(contentKey, (old) => ({
        quiz: old?.quiz ?? null,
        vivas: old?.vivas ?? [],
        lesson: written,
      }))
    },
    onError: (error) => {
      toast.error("Could not write the lesson", { description: error.message })
    },
  })

  if (loading) return <Skeleton className="h-64 w-full" />

  if (!lesson)
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center">
        <BookOpenIcon className="size-6 text-muted-foreground" />
        <p className="max-w-sm text-sm text-muted-foreground">
          No lesson yet. Your AI writes one for this topic, at your level and
          for your goal, with examples and practice.
        </p>
        <Button
          onClick={() => write.mutate(false)}
          disabled={writing || !today}
        >
          {writing ? <Spinner /> : <SparklesIcon />}
          {writing ? "Writing your lesson…" : "Teach me this"}
        </Button>
      </div>
    )

  return (
    <article className="space-y-6">
      <Markdown source={lesson.overview} />

      {lesson.keyPoints.length > 0 && (
        <section className="rounded-xl border bg-primary/5 p-4">
          <h3 className="mb-2 text-sm font-semibold">Key points</h3>
          <ul className="space-y-1.5">
            {lesson.keyPoints.map((point, index) => (
              <li key={index} className="flex gap-2 text-sm">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  <InlineText text={point} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lesson.example && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Worked example</h3>
          <Markdown source={lesson.example} />
        </section>
      )}

      {lesson.practice.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Practice</h3>
          <ul className="space-y-2">
            {lesson.practice.map((task, index) => (
              <li key={index}>
                <label className="flex cursor-pointer gap-2.5 text-sm has-data-checked:text-muted-foreground has-data-checked:line-through">
                  <Checkbox className="mt-0.5" />
                  <span>
                    <InlineText text={task} />
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lesson.pitfalls.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Watch out for</h3>
          <ul className="space-y-1.5">
            {lesson.pitfalls.map((pitfall, index) => (
              <li key={index} className="flex gap-2 text-sm">
                <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-chart-3" />
                <span>
                  <InlineText text={pitfall} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lesson.searches.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Find good material</h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {lesson.searches.map((search, index) => {
              const text = (
                <span>
                  <span className="block text-xs text-muted-foreground">
                    {SEARCH_LABEL[search.kind]}
                  </span>
                  {search.label}
                </span>
              )
              return (
                <li key={index}>
                  {search.kind === "video" ? (
                    <button
                      type="button"
                      onClick={() => onFindVideos(search.query)}
                      className={MATERIAL}
                    >
                      {text}
                      <TvMinimalPlayIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  ) : (
                    <a
                      href={searchUrl(search)}
                      target="_blank"
                      rel="noreferrer"
                      className={MATERIAL}
                    >
                      {text}
                      <ExternalLinkIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <span>
          Written by {lesson.model}. AI can be wrong: check anything important.
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => write.mutate(true)}
          disabled={writing || !today}
        >
          {writing ? <Spinner /> : <RefreshCwIcon />}
          Write it again
        </Button>
      </footer>
    </article>
  )
}
