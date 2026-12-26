"use client"

import { useEffect, useRef, useState, type RefObject } from "react"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import type { Line, Talk } from "@/features/documents/client/talk"
import { AskBox } from "@/features/documents/components/ask-box"
import { ConnectAi } from "@/features/documents/components/get-ready"
import {
  AnswerBar,
  AskedLine,
  NoteLine,
} from "@/features/documents/components/thread"
import { useTalkWith } from "@/features/documents/hooks/use-talk"
import { usableLinks } from "@/features/pika/hooks/use-pika-setup"
import { cn } from "@/lib/utils"
import { askCode } from "../client/api"
import { codebaseOptions } from "../client/queries"
import { messagesOf, talkFrom } from "../client/said"
import { useCodebase } from "../hooks/use-codebase"
import { ROOM, tokensOf } from "../lib/digest"
import { withoutRefs } from "../lib/refs"
import { tokensText } from "../lib/say"
import { pickedKey, type Picked } from "../lib/targets"
import { QUESTION, type Level, type TalkMessage } from "../types"
import { CodeText } from "./code-text"
import { NEW_AI } from "./get-ready"
import { titleOf } from "./panel"

/** Questions to begin with: about all of it, and about what is picked. */
const STARTERS: Record<Level, { all: string[]; one: string[] }> = {
  beginner: {
    all: [
      "What does this project do?",
      "Where should I start reading?",
      "How do I run it?",
    ],
    one: ["What is this for?", "Explain this step by step"],
  },
  developer: {
    all: [
      "How is the code organised?",
      "Where is the data saved?",
      "What would be hard to change?",
    ],
    one: ["What could go wrong here?", "What breaks if I change this?"],
  },
  interview: {
    all: [
      "How would I explain this project in an interview?",
      "Which decisions were made here, and why?",
      "What would an interviewer ask about it?",
    ],
    one: [
      "What would an interviewer ask about this?",
      "What could be done better here?",
    ],
  },
}

/** What was found for a question when no AI could put it into words: places in the code. */
function Places({ text, why }: { text: string; why: "none" | "resting" }) {
  const { ai } = useCodebase()
  return (
    <div className="space-y-3 text-sm">
      <p>
        {text
          ? "I can't put it in my own words right now. These places fit your question best:"
          : "I need an AI for that. Without one I can only look for the words in your question."}
      </p>
      {text && <CodeText source={text} />}
      {(ai.kind === "none" || ai.kind === "unused") && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3">
          <p className="min-w-0 flex-1 basis-48 text-muted-foreground">
            With an AI I answer in my own words. Gemini and Groq have a free
            tier.
          </p>
          <ConnectAi ai={ai} variant="outline" href={NEW_AI} />
        </div>
      )}
      {why === "resting" && ai.kind === "resting" && (
        <p className="text-muted-foreground">
          The AI I use has run out for now.{" "}
          <Link
            href="/pika"
            className="font-medium text-primary hover:underline"
          >
            See when it is back, or add another
          </Link>
        </p>
      )}
    </div>
  )
}

function ThreadLine({
  line,
  isReading,
  canRead,
  talk,
}: {
  line: Line
  isReading: boolean
  canRead: boolean
  talk: Talk
}) {
  const { find } = useCodebase()
  const { id, who, text, by, writing, note, found } = line
  if (note) return <NoteLine text={text} />
  if (who === "you") return <AskedLine text={text} />
  if (found && !writing) return <Places text={text} why={found} />
  if (!text)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {by ? "Thinking…" : "Looking through the code…"}
      </p>
    )
  return (
    <div className="space-y-2">
      <span className="sr-only">Pika: </span>
      <CodeText source={text} />
      {!writing && (
        <AnswerBar
          text={withoutRefs(text, find)}
          about={by ?? ""}
          reading={isReading}
          onRead={canRead ? () => void talk.readAloud(id) : null}
        />
      )}
    </div>
  )
}

/**
 * Asking about the code. It stays there while something else is shown, so that an answer goes on. `askerRef`: how the rest
 * of the page asks something.
 */
export function AskTab({
  isOpen,
  subject,
  kept,
  askerRef,
}: {
  isOpen: boolean
  /** What "this" means. Null: nothing in particular. */
  subject: Picked | null
  /** What was said before. */
  kept: TalkMessage[]
  askerRef: RefObject<{
    ask: (question: string) => void
    clear: () => void
  } | null>
}) {
  const { id, level, find, nameOf, speaker, ai } = useCodebase()
  const client = useQueryClient()
  const about = subject && pickedKey(subject)
  const { talk, state, setup } = useTalkWith({
    ask: ({ question, aloud }, signal) =>
      askCode({ id, question, level, about, aloud }, signal),
    plain: (text) => withoutRefs(text, find),
  })
  const { lines } = state
  useEffect(() => {
    askerRef.current = {
      ask: (question) => void talk.ask(question),
      clear: talk.clear,
    }
  }, [askerRef, talk])

  // Only once: what is said from then on is on the screen already.
  const [before] = useState(kept)
  useEffect(() => talk.load(messagesOf(before)), [talk, before])
  useEffect(
    () => () => {
      const said = talkFrom(talk.state().lines)
      if (said)
        client.setQueryData(
          codebaseOptions(id).queryKey,
          (codebase) => codebase && { ...codebase, talk: said }
        )
    },
    [talk, client, id]
  )

  /* The question that was just asked goes to the top, so the answer is read from its beginning while it grows. */
  const lastAsked = lines.findLastIndex(({ who }) => who === "you")
  const asked = lines[lastAsked]?.id
  const isFresh = asked !== undefined && asked < 0
  const latest = useRef<HTMLDivElement>(null)
  const seen = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!isOpen || asked === undefined || asked === seen.current) return
    seen.current = asked
    latest.current?.scrollIntoView({
      block: "start",
      behavior: asked < 0 ? "smooth" : "instant",
    })
  }, [asked, isOpen])

  const canRead = usableLinks(setup, "speak").length > 0
  const draw = (some: Line[]) =>
    some.map((line) => (
      <ThreadLine
        key={line.id}
        line={line}
        isReading={state.reading === line.id}
        canRead={canRead}
        talk={talk}
      />
    ))
  const split = Math.max(lastAsked, 0)
  const isOne = subject !== null && subject.kind !== "overview"
  return (
    <div
      hidden={!isOpen}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) talk.stop()
      }}
      className={cn("min-h-0 flex-1 flex-col", isOpen && "flex")}
    >
      <div
        role="log"
        aria-label="Questions about the code"
        className="flex min-h-0 flex-1 flex-col gap-5 p-4 lg:overflow-y-auto"
      >
        {!lines.length && (
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              {ai.kind === "none" || ai.kind === "unused"
                ? "Ask me something, and I show you where in the code it is. To answer in my own words, I need an AI."
                : "Ask me anything about this code. I look for the parts that matter and show you the lines."}
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTERS[level][isOne ? "one" : "all"].map((question) => (
                <Button
                  key={question}
                  size="sm"
                  variant="outline"
                  className="h-auto max-w-full py-1.5 text-left whitespace-normal"
                  onClick={() => void talk.ask(question)}
                >
                  {question}
                </Button>
              ))}
            </div>
          </div>
        )}
        {draw(lines.slice(0, split))}
        {lines.length > 0 && (
          <div
            ref={latest}
            className={cn(
              "flex scroll-mt-4 flex-col gap-5",
              isFresh && "min-h-[60dvh] shrink-0 lg:min-h-full"
            )}
          >
            {draw(lines.slice(split))}
          </div>
        )}
      </div>
      <div className="sticky bottom-0 space-y-1.5 rounded-b-xl bg-card px-3 pt-1 pb-3 lg:static">
        <p className="px-1 text-xs text-muted-foreground">
          {isOne && (
            <>
              “This” means{" "}
              <span className="font-medium break-words text-foreground">
                {titleOf(subject, nameOf)}
              </span>
              .{" "}
            </>
          )}
          {speaker &&
            `A question takes up to ${tokensText(
              tokensOf(ROOM[speaker.provider].ask)
            )} with ${speaker.name}.`}
        </p>
        <AskBox
          talk={talk}
          state={state}
          placeholder="Ask about this code"
          limit={QUESTION}
        />
      </div>
    </div>
  )
}
