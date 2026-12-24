"use client"

import { useEffect, useEffectEvent, useState } from "react"
import { EyeIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Meter } from "@/features/learning/components/figures"
import { cn } from "@/lib/utils"
import { useStudy } from "../hooks/use-study"
import { useTop } from "../hooks/use-top"
import { useVoice } from "../hooks/use-voice"
import type { Language } from "../lib/catalog"
import type { Step } from "../lib/session"
import type { Answer, Course, StudyCard, StudySet } from "../types"
import {
  bigSize,
  Examples,
  SayWord,
  soundOf,
  WordFacts,
  WordText,
} from "./foreign"
import { MuteNote } from "./mute-note"
import { SessionEnd } from "./session-end"

const ASKS: Record<Step["kind"], string> = {
  meet: "A new word",
  meaning: "What does it mean?",
  word: "How do you say it?",
}

function Meanings({ meanings }: { meanings: string[] }) {
  const [first, ...rest] = meanings
  return (
    <div>
      <p className="text-xl font-medium text-balance">{first}</p>
      {rest.length > 0 && (
        <p className="mt-1 text-sm text-balance text-muted-foreground">
          {rest.join(" · ")}
        </p>
      )}
    </div>
  )
}

function Face({
  step: { kind },
  card,
  shown,
  course,
  language,
}: {
  step: Step
  card: StudyCard
  shown: boolean
  course: Course
  language: Language
}) {
  const { word, sentences = [] } = card
  const open = kind === "meet" || shown
  const wordShown = open || kind === "meaning"
  const readings = open || course.readings
  const sound = soundOf(word, language)
  return (
    <>
      <p className="text-xs font-medium text-muted-foreground">{ASKS[kind]}</p>
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-6">
        {wordShown ? (
          <div className="flex max-w-full flex-col items-center gap-2">
            <WordText
              word={word}
              language={language}
              readings={readings}
              className={cn(
                "leading-normal font-medium break-words",
                bigSize(word.text)
              )}
            />
            <div className="flex items-center gap-1 text-muted-foreground">
              {readings && sound && <span>{sound}</span>}
              <SayWord card={card} language={language} />
            </div>
          </div>
        ) : (
          <Meanings meanings={word.meanings} />
        )}
        {open && kind !== "word" && <Meanings meanings={word.meanings} />}
        {open ? (
          <WordFacts word={word} language={language} />
        ) : (
          kind === "word" &&
          word.kinds.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {word.kinds.join(", ")}
            </p>
          )
        )}
      </div>
      {open && sentences.length > 0 && (
        <Examples
          sentences={sentences.slice(0, 2)}
          word={word}
          language={language}
          className="border-t pt-4"
        />
      )}
    </>
  )
}

/** Words one after another: new ones are shown, and asked again a little later. The others are only asked. */
export function Flashcards({
  set,
  course,
  language,
  today,
  active,
  busy,
  onDone,
  onClose,
  onMore,
  onPractise,
}: {
  set: StudySet
  course: Course
  language: Language
  today: string
  /** Its tab is open, so the keys are meant for it. */
  active: boolean
  /** More words are being fetched. */
  busy: boolean
  /** Every answer is saved. */
  onDone: () => void
  onClose: () => void
  onMore: (count: number) => void
  onPractise: () => void
}) {
  const { study, state } = useStudy(set, language.id, today, onDone)
  const { sayWord, stop } = useVoice()
  const top = useTop()
  const { session, shown, unsaved } = state
  const now = study.current()
  const step = now?.step ?? null
  const asking = step !== null && step.kind !== "meet" && !shown
  /** The card whose word nothing here could say. */
  const [unsaid, setUnsaid] = useState<Step | null>(null)

  /** Says the word as soon as it may be known. */
  const sayNow = useEffectEvent(() => {
    if (!now || !active || !course.autoplay) return
    if (now.step.kind === "word" && !shown) return
    // It was said when the card came up.
    if (now.step.kind === "meaning" && shown && !unsaid) return
    const { step } = now
    void sayWord(now.card).then((heard) => setUnsaid(heard ? null : step))
  })
  useEffect(() => {
    sayNow()
  }, [step, shown])

  // A recording may be found a moment after the card is there.
  const recording = now?.card.recording
  useEffect(() => {
    if (recording && unsaid && unsaid === step) sayNow()
  }, [recording, unsaid, step])

  const answer = (given: Answer) => {
    stop()
    study.answer(given)
  }

  const pressed = useEffectEvent((event: KeyboardEvent) => {
    if (!active || !now || event.ctrlKey || event.metaKey || event.altKey)
      return
    const target = event.target as HTMLElement
    if (target.closest("input, textarea, select, [role=dialog]")) return
    const onButton = target.closest("button, a") !== null
    const { key } = event
    if ((key === " " || key === "Enter") && !onButton) {
      if (asking) study.show()
      else answer("knew")
    } else if (key === "1" && !asking)
      answer(now.step.kind === "meet" ? "already" : "missed")
    else if (key === "2" && !asking) answer("knew")
    else if (key.toLowerCase() === "r" && now.step.kind !== "word")
      void sayWord(now.card)
    else if (key.toLowerCase() === "r" && shown) void sayWord(now.card)
    else return
    event.preventDefault()
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => pressed(event)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])

  if (!now)
    return (
      <SessionEnd
        state={state}
        left={set.more}
        language={language}
        busy={busy}
        onClose={onClose}
        onMore={onMore}
        onPractise={onPractise}
        onRetry={study.retry}
      />
    )

  const { card } = now
  return (
    <div ref={top} className="mx-auto max-w-2xl scroll-mt-20 space-y-4">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="End this session"
          title="End this session"
        >
          <XIcon />
        </Button>
        <Meter
          value={session.done}
          max={session.total}
          label="Words finished"
          className="flex-1"
        />
        <span className="text-xs text-muted-foreground tabular-nums">
          {session.done} of {session.total}
        </span>
      </div>

      <section
        aria-live="polite"
        className="flex min-h-80 flex-col rounded-2xl border bg-card p-5 text-center sm:min-h-96 sm:p-8"
      >
        <Face
          step={now.step}
          card={card}
          shown={shown}
          course={course}
          language={language}
        />
      </section>

      <div className="grid grid-cols-2 gap-3">
        {asking ? (
          <Button
            key="show"
            size="lg"
            className="col-span-2"
            onClick={study.show}
          >
            <EyeIcon />
            Show answer
            <Kbd className="hidden bg-primary-foreground/20 text-primary-foreground sm:inline-flex">
              Space
            </Kbd>
          </Button>
        ) : (
          <>
            <Button
              key="no"
              size="lg"
              variant="outline"
              onClick={() =>
                answer(now.step.kind === "meet" ? "already" : "missed")
              }
            >
              {now.step.kind === "meet" ? "I know it already" : "Forgot it"}
              <Kbd className="hidden sm:inline-flex">1</Kbd>
            </Button>
            <Button key="yes" size="lg" onClick={() => answer("knew")}>
              {now.step.kind === "meet" ? "Got it" : "Knew it"}
              <Kbd className="hidden bg-primary-foreground/20 text-primary-foreground sm:inline-flex">
                2
              </Kbd>
            </Button>
          </>
        )}
      </div>

      <MuteNote language={language} />
      {unsaved > 0 && (
        <p role="status" className="text-center text-sm text-muted-foreground">
          {unsaved} answer{unsaved === 1 ? " isn't" : "s aren't"} saved yet.{" "}
          <button
            type="button"
            onClick={study.retry}
            className="font-medium text-primary hover:underline"
          >
            Try again
          </button>
        </p>
      )}
    </div>
  )
}
