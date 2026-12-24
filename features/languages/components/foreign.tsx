"use client"

import { Fragment, type MouseEvent } from "react"
import { Volume2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useVoice } from "../hooks/use-voice"
import type { Language } from "../lib/catalog"
import { joined } from "../lib/pinyin"
import { rubyOf } from "../lib/ruby"
import { sentencePage } from "../lib/sentences"
import { inWords, marked } from "../lib/tokens"
import { sayable } from "../lib/voices"
import type {
  Phrase,
  Piece,
  Recording,
  Sentence,
  StudyCard,
  Word,
} from "../types"

/** Text of the language that is learned, and what belongs to it. */

/**
 * A text with its readings above it, where it has any. The browser needs to know its language: Chinese and Japanese
 * draw some of the same characters differently.
 */
export function Foreign({
  language,
  pieces,
  hits,
  readings = true,
  className,
}: {
  language: Language
  pieces: Piece[]
  /** Which of them to point out. */
  hits?: boolean[]
  /** Off to hide the readings. */
  readings?: boolean
  className?: string
}) {
  return (
    <span
      lang={language.speech}
      dir={language.rtl ? "rtl" : undefined}
      className={className}
    >
      {pieces.map(([text, reading], index) => {
        const written =
          reading && readings ? (
            <ruby>
              {text}
              <rt className="px-px text-[length:max(0.5em,0.75rem)] leading-none font-normal text-muted-foreground select-none">
                {reading}
              </rt>
            </ruby>
          ) : (
            text
          )
        return hits?.[index] ? (
          <strong key={index} className="font-semibold text-primary">
            {written}
          </strong>
        ) : (
          <Fragment key={index}>{written}</Fragment>
        )
      })}
    </span>
  )
}

/** A text in which each word can be pressed. By keyboard, a word is looked up among someone's words. */
export function PressableText({
  phrase,
  language,
  readings,
  onWord,
  className,
}: {
  phrase: Phrase
  language: Language
  readings?: boolean
  onWord: (word: string) => void
  className?: string
}) {
  const pressed = (event: MouseEvent) => {
    // They are marking a part of it.
    if (window.getSelection()?.toString()) return
    const { word } =
      (event.target as HTMLElement).closest<HTMLElement>("[data-word]")
        ?.dataset ?? {}
    if (word) onWord(word)
  }
  return (
    <span
      lang={language.speech}
      dir={language.rtl ? "rtl" : undefined}
      onClick={pressed}
      className={className}
    >
      {inWords(phrase, language.speech).map(({ text, word, pieces }, index) => {
        const written = (
          <Foreign language={language} pieces={pieces} readings={readings} />
        )
        return word ? (
          <span
            key={index}
            data-word={text}
            className={cn(
              "cursor-pointer rounded-sm transition-colors hover:bg-primary/15",
              // Without spaces, a line could end in the middle of a word.
              text.length < 9 && "whitespace-nowrap"
            )}
          >
            {written}
          </span>
        ) : (
          <Fragment key={index}>{written}</Fragment>
        )
      })}
    </span>
  )
}

/** Says something when it is pressed. */
export function SayButton({
  label,
  active,
  onSay,
  size = "icon-sm",
  className,
}: {
  label: string
  /** It is being said right now. */
  active: boolean
  onSay: () => void
  size?: "icon-xs" | "icon-sm" | "icon" | "icon-lg"
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size={size}
      onClick={onSay}
      aria-label={label}
      title="Listen"
      className={cn(
        "text-muted-foreground",
        active && "text-primary",
        className
      )}
    >
      <Volume2Icon className={cn(active && "animate-pulse")} />
    </Button>
  )
}

export function SayWord({
  card,
  language,
  ...props
}: {
  card: Pick<StudyCard, "word" | "recording">
  language: Language
  size?: "icon-xs" | "icon-sm" | "icon" | "icon-lg"
  className?: string
}) {
  const { sayWord, saying } = useVoice()
  return (
    <SayButton
      label={`Listen to ${card.word.text}`}
      active={saying === sayable(card.word, language)}
      onSay={() => void sayWord(card)}
      {...props}
    />
  )
}

export function SayText({
  text,
  recording,
  ...props
}: {
  text: string
  /** Its words, said by somebody, for a device without a voice. */
  recording?: Pick<Recording, "urls"> | null
  size?: "icon-xs" | "icon-sm" | "icon" | "icon-lg"
  className?: string
}) {
  const { say, saying } = useVoice()
  return (
    <SayButton
      label={`Listen to ${text}`}
      active={saying === text}
      onSay={() => void say({ text, recording })}
      {...props}
    />
  )
}

/** A word with its reading above it, or below it where that can't be put above the letters. */
export function WordText({
  word,
  language,
  readings = true,
  className,
}: {
  word: Pick<Word, "text" | "reading">
  language: Language
  readings?: boolean
  className?: string
}) {
  return (
    <Foreign
      language={language}
      pieces={rubyOf(word, language.id) ?? [[word.text]]}
      readings={readings}
      className={className}
    />
  )
}

/** How a word sounds, where that isn't written above it already. */
export const soundOf = (word: Word, language: Language) =>
  rubyOf(word, language.id) ? "" : word.reading

/** How long a big word may get before it needs smaller letters. */
export const bigSize = (text: string) => {
  const wide =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(
      text
    )
  const length = [...text].length * (wide ? 2 : 1)
  return length <= 8
    ? "text-5xl sm:text-6xl"
    : length <= 14
      ? "text-4xl sm:text-5xl"
      : length <= 22
        ? "text-3xl sm:text-4xl"
        : "text-2xl sm:text-3xl"
}

/** "Noun · feminine · counted with 本 běn · traditional 書". */
export function WordFacts({
  word,
  language,
  className,
}: {
  word: Word
  language: Language
  className?: string
}) {
  const { kinds, gender, measures, other } = word
  const facts = [
    kinds.join(", "),
    gender,
    measures && (
      <>
        counted with{" "}
        {measures.map((measure, index) => {
          const [text, ...reading] = measure.split(" ")
          return (
            <Fragment key={measure}>
              {index > 0 && ", "}
              <span lang={language.speech} className="text-foreground">
                {text}
              </span>{" "}
              {joined(reading.join(" "))}
            </Fragment>
          )
        })}
      </>
    ),
    other && (
      <>
        {OTHER[language.id] ?? "with its marks"}{" "}
        <span
          lang={OTHER_SPEECH[language.id] ?? language.speech}
          className="text-foreground"
        >
          {other}
        </span>
      </>
    ),
  ].filter(Boolean)
  if (!facts.length) return null
  return (
    <p className={cn("text-sm text-muted-foreground", className)}>
      {facts.map((fact, index) => (
        <Fragment key={index}>
          {index > 0 && " · "}
          {fact}
        </Fragment>
      ))}
    </p>
  )
}

const OTHER: Record<string, string> = {
  zh: "traditional",
  "zh-Hant": "simplified",
}
const OTHER_SPEECH: Record<string, string> = { zh: "zh-TW", "zh-Hant": "zh-CN" }

/** An example, with the word it is there for pointed out. */
export function ExampleText({
  sentence,
  word,
  language,
  readings,
}: {
  sentence: Sentence
  word: Word
  language: Language
  readings?: boolean
}) {
  const parts = marked(sentence, word.text, language.speech)
  return (
    <Foreign
      language={language}
      pieces={parts.map(({ piece }) => piece)}
      hits={parts.map(({ hit }) => hit)}
      readings={readings}
    />
  )
}

/** Example sentences from Tatoeba, each with a link to who wrote it. */
export function Examples({
  sentences,
  word,
  language,
  readings = true,
  className,
}: {
  sentences: Sentence[]
  word: Word
  language: Language
  readings?: boolean
  className?: string
}) {
  return (
    <ul className={cn("space-y-3 text-left", className)}>
      {sentences.map((sentence) => (
        <li key={sentence.id} className="flex items-start gap-2">
          <SayText text={sentence.text} size="icon-xs" className="mt-1.5" />
          <div className="min-w-0 flex-1">
            <p className="text-lg leading-loose break-words">
              <ExampleText
                sentence={sentence}
                word={word}
                language={language}
                readings={readings}
              />
            </p>
            <p className="text-sm text-muted-foreground">
              {sentence.translation}{" "}
              {sentence.by && (
                <a
                  href={sentencePage(sentence.id)}
                  target="_blank"
                  rel="noreferrer"
                  title={`Written by ${sentence.by} on Tatoeba`}
                  className="text-xs whitespace-nowrap underline-offset-2 opacity-70 hover:underline"
                >
                  {sentence.by}
                </a>
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}
