"use client"

import { useEffect, useEffectEvent, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import {
  AudioLinesIcon,
  BlendIcon,
  EarIcon,
  MicIcon,
  TextQuoteIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Meter } from "@/features/learning/components/figures"
import { usableLinks, usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { cn } from "@/lib/utils"
import { getExtras, getPractice } from "../client/api"
import { useRound } from "../hooks/use-round"
import { useTop } from "../hooks/use-top"
import { speakers, useDeviceVoices, useVoice } from "../hooks/use-voice"
import { isMandarin, type Language } from "../lib/catalog"
import {
  FOCUSES,
  LEAST,
  LISTENING,
  makeRound,
  SPEAKING,
  spoken,
  type Focus,
  type Question,
} from "../lib/exercises"
import type { CourseSummary, StudyCard } from "../types"
import { Choice } from "./choice"
import { Exercise } from "./exercise"
import { SayWord, soundOf, WordText } from "./foreign"
import { MuteNote } from "./mute-note"

const FOCUS: Record<Focus, { name: string; about: string; icon: LucideIcon }> =
  {
    mix: {
      name: "A bit of everything",
      about: "Ten questions of every kind",
      icon: BlendIcon,
    },
    listening: {
      name: "Listening",
      about: "Hear a word, and know it or write it",
      icon: EarIcon,
    },
    speaking: {
      name: "Speaking",
      about: "Say words and sentences aloud",
      icon: MicIcon,
    },
    tones: {
      name: "Tones",
      about: "mā, má, mǎ or mà?",
      icon: AudioLinesIcon,
    },
    sentences: {
      name: "Sentences",
      about: "Fill gaps, and put words in order",
      icon: TextQuoteIcon,
    },
  }

/** Kinds with right answers that nothing here can know: a synonym, or another order of the words. */
const UNSURE: Question["kind"][] = ["type", "build"]

/** Words that went wrong, with what to do about them. */
function Missed({
  title,
  cards,
  language,
}: {
  title: string
  cards: StudyCard[]
  language: Language
}) {
  if (!cards.length) return null
  return (
    <div className="w-full text-left">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      <ul className="divide-y rounded-xl border">
        {cards.map((card) => {
          const sound = soundOf(card.word, language)
          return (
            <li
              key={card.word.text}
              className="flex items-center gap-2 px-3 py-2"
            >
              <SayWord card={card} language={language} />
              <span className="min-w-0 flex-1">
                <WordText
                  word={card.word}
                  language={language}
                  className="text-lg leading-relaxed"
                />
                {sound && (
                  <span className="ml-2 text-sm text-muted-foreground">
                    {sound}
                  </span>
                )}
              </span>
              <span className="max-w-1/2 truncate text-sm text-muted-foreground">
                {card.word.meanings[0]}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const wordsOf = (questions: Question[]) => [
  ...new Map(questions.map(({ card }) => [card.word.text, card])).values(),
]

function RoundView({
  questions,
  course,
  language,
  today,
  active,
  busy,
  onSaved,
  onClose,
  onAgain,
}: {
  questions: Question[]
  course: CourseSummary
  language: Language
  today: string
  active: boolean
  busy: boolean
  onSaved: () => void
  onClose: () => void
  onAgain: () => void
}) {
  const { round, state } = useRound(questions, language.id, today, onSaved)
  const { say, sayWord, stop } = useVoice()
  const top = useTop()
  const { at, verdict, right, missed } = state
  const total = state.questions.length
  const question = state.questions[at]
  const answered = verdict !== null

  /** What is asked by ear is said when it comes up. Everything else is said with its answer. */
  const sayNow = useEffectEvent(() => {
    if (!question || !active) return
    const { kind, card } = question
    if (LISTENING.includes(kind) ? answered : !answered || !course.autoplay)
      return
    if (kind === "build")
      void say({ ...spoken(question.tiles), text: question.sentence.text })
    else if (kind !== "say") void sayWord(card)
  })
  useEffect(() => {
    sayNow()
  }, [question, answered])

  const next = () => {
    stop()
    round.next()
  }
  const pressed = useEffectEvent((event: KeyboardEvent) => {
    if (!active || !verdict || event.key !== "Enter") return
    if ((event.target as HTMLElement).closest("button, a, [role=dialog]"))
      return
    event.preventDefault()
    next()
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => pressed(event)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])

  if (!question) {
    const forgotten = wordsOf(
      missed.filter(({ kind }) => !SPEAKING.includes(kind))
    )
    const known = new Set(forgotten.map(({ word }) => word.text))
    return (
      <section className="mx-auto flex max-w-2xl flex-col items-center gap-4 rounded-2xl border bg-card p-6 text-center sm:p-8">
        <div>
          <h2 className="text-lg font-semibold">
            {total ? `${right} of ${total} right` : "Nothing left to ask"}
          </h2>
          {missed.length === 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              {total
                ? "Everything right. Well done."
                : "Pick another kind of practice."}
            </p>
          )}
        </div>
        <Missed
          title="These come back tomorrow"
          cards={forgotten}
          language={language}
        />
        <Missed
          title="Hear these once more, and say them again"
          cards={wordsOf(missed).filter(({ word }) => !known.has(word.text))}
          language={language}
        />
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={onAgain} disabled={busy}>
            {busy && <Spinner />}
            Another round
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
        </div>
      </section>
    )
  }

  const skippable = LISTENING.includes(question.kind)
    ? { kinds: LISTENING, label: "I can't listen now" }
    : SPEAKING.includes(question.kind)
      ? { kinds: SPEAKING, label: "I can't talk now" }
      : null
  const unsure = verdict?.right === false && UNSURE.includes(question.kind)
  return (
    <div ref={top} className="mx-auto max-w-2xl scroll-mt-20 space-y-4">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="End this round"
          title="End this round"
        >
          <XIcon />
        </Button>
        <Meter
          value={at + (verdict ? 1 : 0)}
          max={total}
          label="Questions answered"
          className="flex-1"
        />
        <span className="text-xs text-muted-foreground tabular-nums">
          {Math.min(at + 1, total)} of {total}
        </span>
      </div>
      <section className="flex min-h-96 flex-col rounded-2xl border bg-card p-5 sm:p-8">
        <Exercise
          // Two questions can be of the same kind, one after the other.
          key={`${at}:${question.kind}:${question.card.word.text}`}
          question={question}
          language={language}
          active={active}
          autoplay={course.autoplay}
          verdict={verdict}
          onAnswer={round.answer}
        />
      </section>
      <div
        role="status"
        className={cn(
          "flex min-h-14 flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2",
          verdict && (verdict.right ? "bg-primary/10" : "bg-destructive/10")
        )}
      >
        {verdict ? (
          <>
            <p
              className={cn(
                "min-w-0 flex-1 text-sm",
                // Beside two buttons there is no room for it on a phone.
                unsure && "max-sm:basis-full"
              )}
            >
              <span className="font-medium">
                {verdict.right ? "Right." : "Not quite."}
              </span>{" "}
              {verdict.note}
            </p>
            {unsure && (
              <Button
                variant="ghost"
                className="ml-auto"
                onClick={round.accept}
              >
                I was right
              </Button>
            )}
            <Button key="next" onClick={next}>
              {at + 1 < total ? "Next" : "Finish"}
            </Button>
          </>
        ) : (
          skippable && (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto text-muted-foreground"
              onClick={() => {
                stop()
                round.without(skippable.kinds)
              }}
            >
              {skippable.label}
            </Button>
          )
        )}
      </div>
      <MuteNote language={language} />
    </div>
  )
}

/** Practising words that were learned already, in one of a few ways. */
export function PracticeTab({
  course,
  language,
  today,
  active,
  onStudy,
  onChanged,
}: {
  course: CourseSummary
  language: Language
  today: string
  active: boolean
  onStudy: () => void
  onChanged: () => void
}) {
  const setup = usePikaSetup()
  const voices = useDeviceVoices(language)
  const mandarin = isMandarin(language)
  const hears = usableLinks(setup, "listen").length > 0
  const [round, setRound] = useState<{
    focus: Focus
    questions: Question[]
    key: number
  } | null>(null)
  const start = useMutation({
    mutationFn: (focus: Focus) => {
      void focus
      return getPractice(language.id)
    },
    onSuccess: ({ cards, others, twins, sounds }, focus) => {
      // Those without examples have some for the next round.
      const bare = cards.filter(({ sentences }) => sentences === undefined)
      if (bare.length)
        getExtras(
          language.id,
          bare.map(({ word }) => word.text),
          "sentences"
        ).catch(() => {})
      const questions = makeRound(cards, {
        others,
        twins,
        sounds,
        speech: language.speech,
        mandarin,
        speaks:
          Boolean(voices?.voices.length) ||
          speakers(setup, language.speech).length > 0,
        hears,
        focus,
        random: Math.random,
      })
      if (questions.length)
        setRound((before) => ({
          focus,
          questions,
          key: (before?.key ?? 0) + 1,
        }))
      else
        toast.info(
          focus === "sentences"
            ? "Your words have no examples to practise with yet. Study a few more first."
            : "There isn't enough to practise with yet. Study a few more words first."
        )
    },
    onError: (error) =>
      toast.error("Could not start", { description: error.message }),
  })

  if (round)
    return (
      <RoundView
        key={round.key}
        questions={round.questions}
        course={course}
        language={language}
        today={today}
        active={active}
        busy={start.isPending}
        onSaved={onChanged}
        onClose={() => setRound(null)}
        onAgain={() => start.mutate(round.focus)}
      />
    )

  if (course.learned < LEAST)
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center">
        <p className="text-sm text-muted-foreground">
          Practice asks about words you have learned. Learn {LEAST} first.
        </p>
        <Button onClick={onStudy}>Study</Button>
      </div>
    )

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {FOCUSES.filter((focus) => focus !== "tones" || mandarin).map((focus) => {
        const { name, about, icon } = FOCUS[focus]
        const deaf = focus === "speaking" && !setup.loading && !hears
        return (
          <Choice
            key={focus}
            name={name}
            about={
              deaf
                ? "This browser can't listen. Use Chrome or Edge, or set up a service under Listening in Pika's settings."
                : about
            }
            icon={icon}
            busy={start.isPending && start.variables === focus}
            disabled={start.isPending || deaf}
            onChoose={() => start.mutate(focus)}
          />
        )
      })}
    </div>
  )
}
