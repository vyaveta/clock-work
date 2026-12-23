"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { CheckIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { PLAN_LIMITS } from "../options"
import type { ExplainReview, LearningPlan, Topic } from "../types"
import { learningPost } from "./api"
import { Meter } from "./figures"
import { InlineText } from "./markdown"
import type { Keep } from "./use-plan"

/** Explaining a topic in one's own words shows what is missing; the AI marks it. */
export function ExplainTab({
  plan,
  topic,
  today,
  keep,
}: {
  plan: LearningPlan
  topic: Topic
  today: string
  keep: Keep
}) {
  const [text, setText] = useState("")
  const check = useMutation({
    mutationFn: () =>
      learningPost<{ plan: LearningPlan; review: ExplainReview }>("topics", {
        action: "explain",
        planId: plan.id,
        topicId: topic.id,
        explanation: text.trim(),
        today,
      }),
    onSuccess: ({ plan: next }) => keep(next),
    onError: (error) => {
      toast.error("Could not check it", { description: error.message })
    },
  })
  const review = check.data?.review

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Explain{" "}
        <span className="font-medium text-foreground">{topic.title}</span> as if
        to a friend who is new to it, without looking at the lesson. The gaps
        you find this way are what to study next.
      </p>
      <Textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={PLAN_LIMITS.explanation}
        rows={7}
        aria-label="Your explanation"
        placeholder="In my own words…"
      />
      <Button
        data-pika="ask"
        onClick={() => check.mutate()}
        disabled={text.trim().length < 20 || check.isPending || !today}
      >
        {check.isPending ? <Spinner /> : <SparklesIcon />}
        {check.isPending ? "Reading it…" : "Check my explanation"}
      </Button>

      {review && (
        <div className="space-y-4 rounded-xl border p-4" role="status">
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{review.score}% there</p>
            <Meter
              value={review.score}
              label="How complete your explanation is"
            />
          </div>
          {review.strengths.length > 0 && (
            <ul className="space-y-1.5">
              {review.strengths.map((item, index) => (
                <li key={index} className="flex gap-2 text-sm">
                  <CheckIcon
                    aria-label="Right"
                    className="mt-0.5 size-4 shrink-0 text-primary"
                  />
                  <span>
                    <InlineText text={item} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          {review.gaps.length > 0 && (
            <ul className="space-y-1.5">
              {review.gaps.map((item, index) => (
                <li key={index} className="flex gap-2 text-sm">
                  <TriangleAlertIcon
                    aria-label="To fix"
                    className="mt-0.5 size-4 shrink-0 text-chart-3"
                  />
                  <span>
                    <InlineText text={item} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          {review.followUp && (
            <p className="text-sm">
              <span className="font-medium">Now try:</span>{" "}
              <InlineText text={review.followUp} />
            </p>
          )}
        </div>
      )}
    </div>
  )
}
