"use client"

import { useState } from "react"
import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"
import {
  CheckIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { PASS_SCORE } from "../lib/schedule"
import type { LearningPlan, Quiz, Topic } from "../types"
import { learningPost } from "./api"
import { InlineText } from "./markdown"
import { saving, type Keep } from "./use-plan"

export function QuizTab({
  plan,
  topic,
  quiz,
  loading,
  today,
  keep,
}: {
  plan: LearningPlan
  topic: Topic
  quiz: Quiz | null
  loading: boolean
  today: string
  keep: Keep
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const contentKey = trpc.learning.content.queryKey({
    planId: plan.id,
    topicId: topic.id,
  })
  const mutationKey = ["learning-quiz", plan.id, topic.id]
  const writing = useIsMutating({ mutationKey }) > 0
  const make = useMutation({
    mutationKey,
    mutationFn: (fresh: boolean) =>
      learningPost<{ quiz: Quiz }>("topics", {
        action: "quiz",
        planId: plan.id,
        topicId: topic.id,
        fresh,
      }),
    onSuccess: ({ quiz: written }) => {
      queryClient.setQueryData(contentKey, (old) => ({
        lesson: old?.lesson ?? null,
        vivas: old?.vivas ?? [],
        quiz: written,
      }))
    },
    onError: (error) => {
      toast.error("Could not write the quiz", { description: error.message })
    },
  })

  if (loading) return <Skeleton className="h-64 w-full" />

  if (!quiz)
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center">
        <p className="max-w-sm text-sm text-muted-foreground">
          Five questions on this topic. Score {PASS_SCORE}% or more to show you
          know it; a quiz on a topic that is due counts as its review.
        </p>
        <Button onClick={() => make.mutate(false)} disabled={writing}>
          {writing ? <Spinner /> : <SparklesIcon />}
          {writing ? "Writing your quiz…" : "Quiz me"}
        </Button>
      </div>
    )

  return (
    <Questions
      // A new quiz starts unanswered.
      key={quiz.createdAt}
      plan={plan}
      topic={topic}
      quiz={quiz}
      today={today}
      keep={keep}
      writing={writing}
      onNew={() => make.mutate(true)}
    />
  )
}

function Questions({
  plan,
  topic,
  quiz,
  today,
  keep,
  writing,
  onNew,
}: {
  plan: LearningPlan
  topic: Topic
  quiz: Quiz
  today: string
  keep: Keep
  writing: boolean
  onNew: () => void
}) {
  const trpc = useTRPC()
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [checked, setChecked] = useState(false)
  const record = useMutation(
    trpc.learning.recordQuiz.mutationOptions(
      saving(keep, "Could not save your score")
    )
  )
  const setStatus = useMutation(
    trpc.learning.setStatus.mutationOptions(saving(keep, "Could not save that"))
  )

  const correct = quiz.questions.filter(
    (question, index) => answers[index] === String(question.answer)
  ).length
  const score = Math.round((correct / quiz.questions.length) * 100)
  const answered = quiz.questions.every(
    (_, index) => answers[index] !== undefined
  )

  const check = () => {
    setChecked(true)
    record.mutate({ planId: plan.id, topicId: topic.id, score, today })
  }

  return (
    <div className="space-y-4">
      {topic.quiz && (
        <p className="text-xs text-muted-foreground">
          Best so far: {topic.quiz.best}% in {topic.quiz.attempts}{" "}
          {topic.quiz.attempts === 1 ? "try" : "tries"}
        </p>
      )}
      {quiz.questions.map((question, index) => (
        <fieldset key={index} className="rounded-xl border p-3">
          <legend className="px-1 text-xs text-muted-foreground">
            Question {index + 1}
          </legend>
          <p className="mb-2 text-sm font-medium">
            <InlineText text={question.question} />
          </p>
          <RadioGroup
            value={answers[index] ?? ""}
            onValueChange={(value) =>
              setAnswers((current) => ({ ...current, [index]: value }))
            }
            disabled={checked}
            aria-label={`Answers to question ${index + 1}`}
            className="gap-1"
          >
            {question.options.map((option, position) => {
              const right = checked && position === question.answer
              const wrong =
                checked && !right && answers[index] === String(position)
              return (
                <label
                  key={position}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-lg border border-transparent px-2 py-1.5 text-sm hover:bg-muted/60",
                    right && "border-primary/50 bg-primary/10",
                    wrong && "border-destructive/50 bg-destructive/10"
                  )}
                >
                  <RadioGroupItem value={String(position)} className="mt-0.5" />
                  <span className="flex-1">
                    <InlineText text={option} />
                  </span>
                  {right && (
                    <CheckIcon
                      aria-label="Correct answer"
                      className="size-4 text-primary"
                    />
                  )}
                  {wrong && (
                    <XIcon
                      aria-label="Your answer, not correct"
                      className="size-4 text-destructive"
                    />
                  )}
                </label>
              )
            })}
          </RadioGroup>
          {checked && question.explanation && (
            <p className="mt-2 text-xs text-muted-foreground">
              <InlineText text={question.explanation} />
            </p>
          )}
        </fieldset>
      ))}

      {checked ? (
        <div
          className="space-y-2 rounded-xl border bg-muted/30 p-4"
          role="status"
        >
          <p className="text-sm font-medium">
            You got {correct} of {quiz.questions.length} ({score}%).{" "}
            {score >= PASS_SCORE
              ? "You know this."
              : "Look at the lesson again, then retry."}
          </p>
          <div className="flex flex-wrap gap-2">
            {score >= PASS_SCORE && topic.status !== "done" && (
              <Button
                size="sm"
                disabled={setStatus.isPending || !today}
                onClick={() =>
                  setStatus.mutate({
                    planId: plan.id,
                    topicId: topic.id,
                    status: "done",
                    today,
                  })
                }
              >
                <CheckIcon />
                Mark as done
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setAnswers({})
                setChecked(false)
              }}
            >
              <RotateCcwIcon />
              Try again
            </Button>
            <Button
              size="sm"
              variant="ghost"
              data-pika="ask"
              onClick={onNew}
              disabled={writing}
            >
              {writing ? <Spinner /> : <RefreshCwIcon />}
              New questions
            </Button>
          </div>
        </div>
      ) : (
        <Button data-pika="ask" onClick={check} disabled={!answered || !today}>
          Check my answers
        </Button>
      )}
    </div>
  )
}
