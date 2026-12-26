"use client"

import { Fragment, useCallback, useState, type ReactNode } from "react"
import Link from "next/link"
import {
  CheckIcon,
  CopyIcon,
  InfoIcon,
  SquareIcon,
  Volume2Icon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Markdown } from "@/features/learning/components/markdown"
import type { Line, Talk, TalkState } from "../client/talk"
import { citesIn, ownLinksOnly, withoutCites } from "../lib/cite"
import { excerptText, fitting, markWords } from "../lib/excerpt"
import type { Source } from "../types"
import { ConnectAi, type AiState } from "./get-ready"
import { PageChip, placeOf } from "./page-chip"

const FROM: Record<NonNullable<Line["from"]>, string | null> = {
  all: "read all of it",
  spread: "read parts from beginning to end",
  search: null,
}

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      variant="ghost"
      size="xs"
      className="text-muted-foreground"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {copied ? "Copied" : "Copy"}
    </Button>
  )
}

/** What can be done with an answer, and who gave it. */
export function AnswerBar({
  text,
  about,
  reading,
  onRead,
}: {
  /** What is copied. */
  text: string
  about: string
  reading: boolean
  /** Null: there is no voice to read it with. */
  onRead: (() => void) | null
}) {
  return (
    <div className="-ml-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      {onRead && (
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
          onClick={onRead}
        >
          {reading ? <SquareIcon className="fill-current" /> : <Volume2Icon />}
          {reading ? "Stop reading" : "Read aloud"}
        </Button>
      )}
      <Copy text={text} />
      {about && <span className="px-2">{about}</span>}
    </div>
  )
}

/** Something in passing: another service took over, or the microphone heard nothing. */
export function NoteLine({ text }: { text: string }) {
  return (
    <div className="flex gap-1.5 text-xs text-muted-foreground">
      <InfoIcon aria-hidden className="mt-0.5 size-3 shrink-0" />
      <span className="min-w-0 break-words">{text}</span>
    </div>
  )
}

/** What the person asked. */
export function AskedLine({ text }: { text: string }) {
  return (
    <div className="ml-10 w-fit max-w-[85%] self-end rounded-2xl rounded-br-md bg-primary/12 px-3.5 py-2 text-sm break-words whitespace-pre-wrap">
      <span className="sr-only">You: </span>
      {text}
    </div>
  )
}

/** An answer in Pika's words, with the page behind each thing it says. */
function Answer({
  line,
  question,
  files,
  reading,
  canRead,
  talk,
}: {
  line: Line
  question: string
  files: string[]
  reading: boolean
  canRead: boolean
  talk: Talk
}) {
  const { text, writing, sources, by, from } = line
  const show = useCallback(
    (words: string): ReactNode => {
      const found = (n: number) => sources?.find((source) => source.n === n)
      let said = ""
      return citesIn(words, (n) => found(n) !== undefined).map(
        (part, index) => {
          if (typeof part === "string") {
            said = part
            return <Fragment key={index}>{part}</Fragment>
          }
          return (
            <PageChip
              key={index}
              source={found(part)!}
              said={/\p{L}/u.test(said) ? said : question}
              files={files}
            />
          )
        }
      )
    },
    [sources, question, files]
  )
  if (!text)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {by ? "Thinking…" : "Looking through it…"}
      </p>
    )
  const file = (sources ?? []).map((source) => source.text).join("\n")
  const about = [by, from && FROM[from]].filter(Boolean).join(" · ")
  return (
    <div className="space-y-2">
      <span className="sr-only">Pika: </span>
      <Markdown source={ownLinksOnly(text, file)} show={show} />
      {!writing && (
        <AnswerBar
          text={withoutCites(text)}
          about={about}
          reading={reading}
          onRead={canRead ? () => void talk.readAloud(line.id) : null}
        />
      )}
    </div>
  )
}

/** What the file says about a question, for when there is no AI to put it in other words. */
function Quote({
  source,
  room,
  question,
  files,
}: {
  source: Source
  /** How much of it is shown at first. */
  room: number
  question: string
  files: string[]
}) {
  const [whole, setWhole] = useState(false)
  const text = source.text ?? "This text is not in your database any more."
  const part = fitting(text, question, room)
  const long = part.before || part.after
  const shown = (whole ? text : excerptText(part)).replace(/\n\s*\n/g, "\n")
  return (
    <figure className="rounded-xl border bg-card p-3">
      <figcaption className="mb-1.5 text-xs font-medium text-muted-foreground">
        {placeOf(source, files)}
      </figcaption>
      <blockquote className="text-sm break-words whitespace-pre-wrap">
        {markWords(shown, question).map(({ text, asked }, index) =>
          asked ? (
            <mark
              key={index}
              className="rounded-sm bg-primary/15 text-foreground"
            >
              {text}
            </mark>
          ) : (
            <Fragment key={index}>{text}</Fragment>
          )
        )}
      </blockquote>
      {long && (
        <button
          type="button"
          onClick={() => setWhole(!whole)}
          className="mt-1.5 text-xs font-medium text-primary hover:underline"
        >
          {whole ? "Show less" : "Show all of it"}
        </button>
      )}
    </figure>
  )
}

function Found({
  line,
  question,
  files,
  ai,
}: {
  line: Line
  question: string
  files: string[]
  ai: AiState
}) {
  const { sources = [] } = line
  return (
    <div className="space-y-3 text-sm">
      <p>
        {sources.length
          ? "I can't put it in my own words right now. These parts fit your question best:"
          : "I need an AI for that. Without one I can only look for the words in your question."}
      </p>
      {sources.map((source, index) => (
        <Quote
          key={source.n}
          source={source}
          room={index ? 180 : 420}
          question={question}
          files={files}
        />
      ))}
      {(ai.kind === "none" || ai.kind === "unused") && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3">
          <p className="min-w-0 flex-1 basis-56 text-muted-foreground">
            With an AI I answer in my own words. Gemini and Groq have a free
            tier.
          </p>
          <ConnectAi ai={ai} variant="outline" />
        </div>
      )}
      {ai.kind === "resting" && (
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

export function ThreadLine({
  line,
  question,
  files,
  ai,
  state,
  canRead,
  talk,
}: {
  line: Line
  /** What was asked last. */
  question: string
  /** The names of the files that are talked about. With several, a page alone doesn't say where something is. */
  files: string[]
  ai: AiState
  state: TalkState
  canRead: boolean
  talk: Talk
}) {
  if (line.note) return <NoteLine text={line.text} />
  if (line.who === "you") return <AskedLine text={line.text} />
  if (line.found)
    return <Found line={line} question={question} files={files} ai={ai} />
  return (
    <Answer
      line={line}
      question={question}
      files={files}
      reading={state.reading === line.id}
      canRead={canRead}
      talk={talk}
    />
  )
}
