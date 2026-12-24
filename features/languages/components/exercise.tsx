"use client"

import {
  useEffect,
  useEffectEvent,
  useId,
  useState,
  type ReactNode,
} from "react"
import { MicIcon, SnailIcon, SquareIcon, Volume2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { readText } from "../client/api"
import { useEars } from "../hooks/use-ears"
import { useVoice } from "../hooks/use-voice"
import {
  checkSpoken,
  checkSpokenChinese,
  checkTyped,
  type SpokenVerdict,
  type Verdict,
} from "../lib/answers"
import { isMandarin, type Language } from "../lib/catalog"
import { inOrder, spoken, type Kind, type Question } from "../lib/exercises"
import { piecesOf } from "../lib/pinyin"
import { marked } from "../lib/tokens"
import type { Piece, StudyCard, Word } from "../types"
import {
  ExampleText,
  Foreign,
  SayButton,
  SayText,
  SayWord,
  soundOf,
  WordText,
} from "./foreign"

const ASKS: Record<Kind, string> = {
  meaning: "What does it mean?",
  word: "Which word is it?",
  hear: "What do you hear?",
  type: "Write what you hear",
  tones: "Which tones does it have?",
  gap: "Which word is missing?",
  build: "Put the words in order",
  say: "Say it aloud",
}

type Of<K extends Kind> = Extract<Question, { kind: K }>
type Props<K extends Kind> = {
  question: Of<K>
  language: Language
  /** Its tab is open, so the keys are meant for it. */
  active: boolean
  /** Words are said by themselves. */
  autoplay: boolean
  /** Null until it was answered. */
  verdict: Verdict | null
  onAnswer: (verdict: Verdict) => void
}

/** Answers to choose from. The keys 1 to 4 pick one. */
function Options({
  options,
  right,
  active,
  verdict,
  onAnswer,
}: {
  options: ReactNode[]
  right: number
  active: boolean
  verdict: Verdict | null
  onAnswer: (verdict: Verdict) => void
}) {
  const answered = verdict !== null
  const [picked, setPicked] = useState<number | null>(null)
  const pick = (index: number) => {
    if (answered || index >= options.length) return
    setPicked(index)
    onAnswer({ right: index === right })
  }
  const pressed = useEffectEvent((event: KeyboardEvent) => {
    if (!active || event.ctrlKey || event.metaKey || event.altKey) return
    if ((event.target as HTMLElement).closest("input, textarea, [role=dialog]"))
      return
    if (/^[1-4]$/.test(event.key)) pick(Number(event.key) - 1)
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => pressed(event)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])
  return (
    <div className="grid w-full gap-2 sm:grid-cols-2">
      {options.map((option, index) => (
        <button
          key={index}
          type="button"
          disabled={answered}
          onClick={() => pick(index)}
          className={cn(
            "flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            !answered && "hover:border-primary/60 hover:bg-muted/50",
            answered && index === right && "border-primary/50 bg-primary/10",
            answered &&
              index === picked &&
              index !== right &&
              "border-destructive/50 bg-destructive/10"
          )}
        >
          <Kbd className="hidden sm:inline-flex">{index + 1}</Kbd>
          <span className="min-w-0 flex-1 break-words">{option}</span>
        </button>
      ))}
    </div>
  )
}

/** Plays the word, also slowly, for questions in which it is only heard. */
function Sound({ card }: { card: StudyCard }) {
  const { sayWord, saying } = useVoice()
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        size="icon-lg"
        className="size-16 rounded-full"
        onClick={() => void sayWord(card)}
        aria-label="Play it again"
        title="Play it again"
      >
        <Volume2Icon className={cn("size-7", saying && "animate-pulse")} />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        className="rounded-full"
        onClick={() => void sayWord(card, { slow: true })}
        aria-label="Play it slowly"
        title="Play it slowly"
      >
        <SnailIcon />
      </Button>
    </div>
  )
}

function OneWord({
  word,
  language,
  readings,
}: {
  word: Word
  language: Language
  readings?: boolean
}) {
  const sound = soundOf(word, language)
  return (
    <>
      <WordText
        word={word}
        language={language}
        readings={readings}
        className="text-xl leading-relaxed"
      />
      {readings !== false && sound && (
        <span className="ml-2 text-sm text-muted-foreground">{sound}</span>
      )}
    </>
  )
}

/** The word a question was about, once it is answered. */
function Answered({ card, language }: { card: StudyCard; language: Language }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-center">
      <OneWord word={card.word} language={language} />
      <SayWord card={card} language={language} />
      <span className="text-muted-foreground">{card.word.meanings[0]}</span>
    </div>
  )
}

function Meaning({
  question,
  language,
  active,
  verdict,
  onAnswer,
}: Props<"meaning">) {
  const { card, options, right } = question
  return (
    <>
      <div className="flex items-center gap-1">
        <WordText
          word={card.word}
          language={language}
          className="text-4xl leading-normal font-medium break-words"
        />
        <SayWord card={card} language={language} />
      </div>
      <Options
        options={options}
        right={right}
        active={active}
        verdict={verdict}
        onAnswer={onAnswer}
      />
    </>
  )
}

function WhichWord({
  question,
  language,
  active,
  verdict,
  onAnswer,
}: Props<"word">) {
  const { card, options, right } = question
  return (
    <>
      <p className="text-center text-2xl font-medium text-balance">
        {card.word.meanings.slice(0, 2).join(" · ")}
      </p>
      <Options
        options={options.map((word) => (
          <OneWord key={word.text} word={word} language={language} />
        ))}
        right={right}
        active={active}
        verdict={verdict}
        onAnswer={onAnswer}
      />
    </>
  )
}

function Hear({
  question,
  language,
  active,
  verdict,
  onAnswer,
}: Props<"hear">) {
  const { card, options, right } = question
  return (
    <>
      <Sound card={card} />
      {verdict && <Answered card={card} language={language} />}
      <Options
        options={options}
        right={right}
        active={active}
        verdict={verdict}
        onAnswer={onAnswer}
      />
    </>
  )
}

function TypeIt({ question, language, verdict, onAnswer }: Props<"type">) {
  const { card, twins } = question
  const [text, setText] = useState("")
  const hint = useId()
  const mandarin = isMandarin(language)
  const submit = () => {
    const found = checkTyped(text, card.word, mandarin, twins)
    onAnswer(
      found.right
        ? found
        : {
            right: false,
            note: `You wrote “${text.trim()}”. ${found.note ?? ""}`,
          }
    )
  }
  return (
    <>
      <Sound card={card} />
      {verdict ? (
        <Answered card={card} language={language} />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (text.trim()) submit()
          }}
          className="grid w-full max-w-md grid-cols-[1fr_auto] gap-2"
        >
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={80}
            lang={language.speech}
            dir={language.rtl ? "rtl" : undefined}
            aria-label="What you hear"
            aria-describedby={hint}
            className="h-11 text-base"
          />
          <Button
            type="submit"
            size="lg"
            className="h-11"
            disabled={!text.trim()}
          >
            Check
          </Button>
          <p id={hint} className="col-span-2 text-sm text-muted-foreground">
            {mandarin
              ? "In pinyin (ma3), in characters, or in English."
              : language.id === "ja"
                ? "In Japanese, in our letters, or in English."
                : `In ${language.name}, or in English.`}
          </p>
        </form>
      )}
    </>
  )
}

function Tones({
  question,
  language,
  active,
  verdict,
  onAnswer,
}: Props<"tones">) {
  const { card, options, right } = question
  return (
    <>
      <div className="flex items-center gap-1">
        <WordText
          word={card.word}
          language={language}
          readings={verdict !== null}
          className="text-4xl leading-normal font-medium"
        />
        <SayWord card={card} language={language} size="icon" />
      </div>
      <p className="text-sm text-muted-foreground">
        {card.word.meanings.slice(0, 2).join(" · ")}
      </p>
      <Options
        options={options.map((reading) => (
          <span key={reading} className="text-lg">
            {reading}
          </span>
        ))}
        right={right}
        active={active}
        verdict={verdict}
        onAnswer={onAnswer}
      />
    </>
  )
}

function Gap({ question, language, active, verdict, onAnswer }: Props<"gap">) {
  const { card, sentence, options, right } = question
  const parts = marked(sentence, card.word.text, language.speech)
  const first = parts.findIndex(({ hit }) => hit)
  return (
    <>
      <div className="space-y-2 text-center">
        <p
          lang={language.speech}
          dir={language.rtl ? "rtl" : undefined}
          className="text-2xl leading-loose break-words"
        >
          {verdict ? (
            <ExampleText
              sentence={sentence}
              word={card.word}
              language={language}
            />
          ) : (
            parts.map(({ piece, hit }, index) =>
              !hit ? (
                <Foreign key={index} language={language} pieces={[piece]} />
              ) : index === first ? (
                <span
                  key={index}
                  role="img"
                  aria-label="the missing word"
                  className="mx-1 inline-block w-16 border-b-2 border-primary align-baseline"
                />
              ) : null
            )
          )}
          {verdict && <SayText text={sentence.text} />}
        </p>
        <p className="text-sm text-muted-foreground">{sentence.translation}</p>
      </div>
      <Options
        options={options.map((word) => (
          <OneWord key={word.text} word={word} language={language} />
        ))}
        right={right}
        active={active}
        verdict={verdict}
        onAnswer={onAnswer}
      />
    </>
  )
}

function Build({
  question,
  language,
  autoplay,
  verdict,
  onAnswer,
}: Props<"build">) {
  const { sentence, tiles, order } = question
  const { say, saying } = useVoice()
  const [placed, setPlaced] = useState<number[]>([])
  const mine = spoken(placed.map((index) => tiles[index]))
  /** A word that can be heard on its own, before it is put in its place and after. */
  const tile = (index: number, onMove: () => void) => {
    const { text, pieces } = tiles[index]
    return (
      <span
        key={index}
        className="flex rounded-lg border bg-background shadow-xs transition-colors has-[[data-move]:enabled:hover]:border-primary/60"
      >
        <button
          type="button"
          data-move
          disabled={verdict !== null}
          onClick={onMove}
          className="rounded-s-lg py-1.5 ps-3 pe-2 text-lg leading-relaxed outline-none focus-visible:ring-3 focus-visible:ring-ring/50 has-[rt]:pt-3 has-[rt]:pb-0.5"
        >
          <Foreign language={language} pieces={pieces} />
        </button>
        <SayButton
          label={`Listen to ${text}`}
          active={saying === text}
          onSay={() => void say(spoken([tiles[index]]))}
          className="h-auto w-9 rounded-s-none"
        />
      </span>
    )
  }
  const place = (index: number) => {
    setPlaced((before) => [...before, index])
    if (autoplay) void say(spoken([tiles[index]]))
  }
  return (
    <>
      <p className="text-center text-xl font-medium text-balance">
        {sentence.translation}
      </p>
      <div
        dir={language.rtl ? "rtl" : undefined}
        role="group"
        aria-label="Your sentence"
        className={cn(
          "flex min-h-16 w-full flex-wrap items-center gap-2 rounded-xl border border-dashed p-2",
          verdict?.right && "border-solid border-primary/50 bg-primary/10",
          verdict &&
            !verdict.right &&
            "border-solid border-destructive/50 bg-destructive/10"
        )}
      >
        {placed.map((index) =>
          tile(index, () =>
            setPlaced((before) => before.filter((one) => one !== index))
          )
        )}
      </div>
      {verdict ? (
        <p className="flex items-center gap-1 text-center text-lg leading-loose">
          <Foreign
            language={language}
            pieces={sentence.pieces ?? [[sentence.text]]}
          />
          <SayText text={sentence.text} recording={spoken(tiles).recording} />
        </p>
      ) : (
        <>
          <div
            dir={language.rtl ? "rtl" : undefined}
            className="flex min-h-12 w-full flex-wrap content-start justify-center gap-2"
          >
            {order
              .filter((index) => !placed.includes(index))
              .map((index) => tile(index, () => place(index)))}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="lg"
              disabled={!placed.length}
              onClick={() => void say(mine)}
            >
              <Volume2Icon
                className={cn(
                  saying === mine.text && "animate-pulse text-primary"
                )}
              />
              Listen
            </Button>
            <Button
              size="lg"
              disabled={placed.length < tiles.length}
              onClick={() =>
                onAnswer(
                  inOrder(tiles, placed)
                    ? { right: true }
                    : {
                        right: false,
                        note: "Above is how it was written. Another order can be fine too.",
                      }
                )
              }
            >
              Check
            </Button>
          </div>
        </>
      )}
    </>
  )
}

/** What was said, checked against what should have been. Chinese is compared by its sound. */
async function check(
  heard: string,
  text: string,
  pieces: Piece[],
  language: Language
): Promise<SpokenVerdict> {
  if (!isMandarin(language)) return checkSpoken(text, heard)
  return checkSpokenChinese(pieces, await readText(language.id, heard))
}

function Say({ question, language, verdict, onAnswer }: Props<"say">) {
  const { card, sentence } = question
  const { stop } = useVoice()
  const ears = useEars(language.speech)
  const [tries, setTries] = useState(0)
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<SpokenVerdict | null>(null)
  const [trouble, setTrouble] = useState("")
  const text = sentence?.text ?? card.word.text
  const pieces =
    sentence?.pieces ??
    (sentence
      ? ([[text]] as Piece[])
      : isMandarin(language)
        ? piecesOf(text, card.word.reading)
        : ([[text]] as Piece[]))
  const listening = ears.phase !== "idle"

  const start = async () => {
    stop()
    setTrouble("")
    setResult(null)
    const heard = await ears.hear()
    if (!heard) return
    setChecking(true)
    try {
      const found = await check(heard, text, pieces, language)
      setResult(found)
      setTries((before) => before + 1)
      if (found.right) onAnswer(found)
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : "Try again.")
    }
    setChecking(false)
  }
  const told = trouble || ears.trouble

  return (
    <>
      <div className="space-y-2 text-center">
        <p className="text-3xl leading-loose font-medium break-words">
          <Foreign language={language} pieces={pieces} />
          {sentence ? (
            <SayText text={text} size="icon" />
          ) : (
            <SayWord card={card} language={language} size="icon" />
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          {sentence?.translation ?? card.word.meanings.slice(0, 2).join(" · ")}
        </p>
      </div>
      {result && !result.right && (
        <p lang={language.speech} className="text-center text-lg">
          {result.parts.map((part, index) => (
            <span
              key={index}
              className={cn(
                part.heard
                  ? "text-primary"
                  : "text-destructive underline decoration-dotted underline-offset-4"
              )}
            >
              {part.text}
              {isMandarin(language) || language.id === "ja" ? "" : " "}
            </span>
          ))}
        </p>
      )}
      {!verdict && (
        <div className="flex flex-col items-center gap-3">
          <Button
            type="button"
            size="icon-lg"
            variant={listening ? "outline" : "default"}
            className="size-16 rounded-full"
            disabled={checking || ears.phase === "hearing"}
            onClick={() =>
              ears.phase === "listening" ? ears.finish() : void start()
            }
            aria-label={listening ? "I'm done talking" : "Start talking"}
          >
            {checking || ears.phase === "hearing" ? (
              <Spinner className="size-6" />
            ) : listening ? (
              <SquareIcon className="size-6 fill-current" />
            ) : (
              <MicIcon className="size-7" />
            )}
          </Button>
          <p role="status" className="min-h-5 text-sm text-muted-foreground">
            {told ||
              (ears.phase === "opening" ? (
                "Turning on the microphone. Allow it if your browser asks."
              ) : ears.phase === "listening" ? (
                ears.heard ? (
                  <span lang={language.speech}>{ears.heard}</span>
                ) : (
                  "Say it now."
                )
              ) : checking || ears.phase === "hearing" ? (
                "Working out what you said…"
              ) : result ? (
                <>
                  I heard “<span lang={language.speech}>{ears.heard}</span>”.
                </>
              ) : (
                "Press, and say it."
              ))}
          </p>
          {tries > 0 && !listening && !checking && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                onAnswer({
                  right: false,
                  note: "Listen to it once more, and come back to it.",
                })
              }
            >
              Go on
            </Button>
          )}
        </div>
      )}
    </>
  )
}

/** One question, whatever its kind. */
export function Exercise({
  question,
  ...props
}: {
  question: Question
  language: Language
  active: boolean
  autoplay: boolean
  verdict: Verdict | null
  onAnswer: (verdict: Verdict) => void
}) {
  const body = () => {
    switch (question.kind) {
      case "meaning":
        return <Meaning question={question} {...props} />
      case "word":
        return <WhichWord question={question} {...props} />
      case "hear":
        return <Hear question={question} {...props} />
      case "type":
        return <TypeIt question={question} {...props} />
      case "tones":
        return <Tones question={question} {...props} />
      case "gap":
        return <Gap question={question} {...props} />
      case "build":
        return <Build question={question} {...props} />
      case "say":
        return <Say question={question} {...props} />
    }
  }
  return (
    <>
      <h2 className="text-center text-xs font-medium text-muted-foreground">
        {ASKS[question.kind]}
      </h2>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-4">
        {body()}
      </div>
    </>
  )
}
