"use client"

import { CheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { StudyState } from "../client/study"
import type { Language } from "../lib/catalog"
import { SayWord, soundOf, WordText } from "./foreign"

/** What a session came to, and how to go on. */
export function SessionEnd({
  state: { session, cards, unsaved },
  left,
  language,
  busy,
  onClose,
  onMore,
  onPractise,
  onRetry,
}: {
  state: StudyState
  /** Words that are still due. */
  left: number
  language: Language
  busy: boolean
  onClose: () => void
  onMore: (count: number) => void
  onPractise: () => void
  onRetry: () => void
}) {
  const missed = session.missed.flatMap((text) => cards.get(text) ?? [])
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="flex flex-col items-center gap-4 rounded-2xl border bg-card p-6 text-center sm:p-8">
        <span className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary">
          <CheckIcon className="size-6" />
        </span>
        <div>
          <h2 className="text-lg font-semibold">
            {session.done} word{session.done === 1 ? "" : "s"} done
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {missed.length
              ? "These didn't stick yet. They come back tomorrow."
              : "You knew them all. They come back when you are about to forget them."}
          </p>
        </div>
        {missed.length > 0 && (
          <ul className="w-full divide-y rounded-xl border text-left">
            {missed.map((card) => {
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
        )}
        <div className="flex flex-wrap justify-center gap-2">
          {left > 0 ? (
            <Button onClick={() => onMore(0)} disabled={busy}>
              {busy && <Spinner />}
              Review {left} more
            </Button>
          ) : (
            <Button onClick={onPractise}>Practise</Button>
          )}
          <Button variant="outline" onClick={() => onMore(5)} disabled={busy}>
            {busy && left === 0 && <Spinner />}
            Learn 5 more words
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
        </div>
        {unsaved > 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {unsaved} answer{unsaved === 1 ? " isn't" : "s aren't"} saved yet.{" "}
            <button
              type="button"
              onClick={onRetry}
              className="font-medium text-primary hover:underline"
            >
              Try again
            </button>
          </p>
        )}
      </section>
    </div>
  )
}
