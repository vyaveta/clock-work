"use client"

import { useState, type FormEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { SendIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { PLAN_LIMITS } from "../options"
import type { ChatTurn, LearningPlan, Topic } from "../types"
import { learningPost } from "./api"
import { Markdown } from "./markdown"

const STARTERS = [
  "Explain it more simply",
  "Give me another example",
  "Where is this used in real life?",
  "What do people usually get wrong?",
]

/** A short conversation with a tutor about the topic. It is kept only while the topic is open. */
export function AskTab({ plan, topic }: { plan: LearningPlan; topic: Topic }) {
  const [history, setHistory] = useState<ChatTurn[]>([])
  const [question, setQuestion] = useState("")
  const ask = useMutation({
    mutationFn: (text: string) =>
      learningPost<{ answer: string }>("topics", {
        action: "ask",
        planId: plan.id,
        topicId: topic.id,
        question: text,
        history: history.slice(-6),
      }),
    onSuccess: ({ answer }, text) => {
      setHistory((turns) => [
        ...turns,
        { role: "you", text },
        { role: "tutor", text: answer },
      ])
    },
    onError: (error, text) => {
      setQuestion(text)
      toast.error("No answer", { description: error.message })
    },
  })

  const send = (text: string) => {
    if (!text.trim() || ask.isPending) return
    setQuestion("")
    ask.mutate(text.trim())
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    send(question)
  }

  return (
    <div className="space-y-4">
      {!history.length && !ask.isPending && (
        <div className="flex flex-wrap gap-1.5">
          {STARTERS.map((starter) => (
            <Button
              key={starter}
              variant="outline"
              size="sm"
              onClick={() => send(starter)}
            >
              {starter}
            </Button>
          ))}
        </div>
      )}
      <div className="space-y-3" aria-live="polite">
        {history.map((turn, index) =>
          turn.role === "you" ? (
            <p
              key={index}
              className="ml-auto w-fit max-w-[85%] rounded-xl bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground"
            >
              {turn.text}
            </p>
          ) : (
            <Markdown
              key={index}
              source={turn.text}
              className="rounded-xl border p-3"
            />
          )
        )}
        {ask.isPending && (
          <>
            <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
              {ask.variables}
            </p>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Thinking…
            </p>
          </>
        )}
      </div>
      <form onSubmit={submit} className="flex items-end gap-2">
        <Textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              send(question)
            }
          }}
          maxLength={PLAN_LIMITS.question}
          rows={2}
          aria-label="Your question"
          placeholder="Ask about this topic"
        />
        <Button
          type="submit"
          size="icon"
          disabled={!question.trim() || ask.isPending}
          aria-label="Send"
        >
          <SendIcon />
        </Button>
      </form>
    </div>
  )
}
