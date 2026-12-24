"use client"

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
} from "react"
import {
  ArrowUpIcon,
  CheckIcon,
  CircleCheckIcon,
  CircleIcon,
  InfoIcon,
  LanguagesIcon,
  LightbulbIcon,
  MicIcon,
  SnailIcon,
  SquareIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Orb } from "@/features/pika/components/orb"
import { usableLinks, usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { cn } from "@/lib/utils"
import type { OwnLine, PikaLine } from "../client/conversation"
import { useConversation } from "../hooks/use-conversation"
import { useEars } from "../hooks/use-ears"
import { useTop } from "../hooks/use-top"
import { useVoice } from "../hooks/use-voice"
import { isEnglish, type Language, wordsBefore } from "../lib/catalog"
import type { Scene } from "../lib/scenes"
import type { CourseSummary, Phrase } from "../types"
import { AddWord } from "./add-word"
import { Foreign, PressableText, SayText } from "./foreign"
import { MuteNote } from "./mute-note"

/** As much as fits in one turn. */
const LONGEST = 400
/** Someone who knows fewer words sees what Pika says in English, too. */
const BEGINNER = 400

/** How a text is read, below it, for writing that can't have that above each letter. */
function Reading({ phrase, shown }: { phrase: Phrase; shown: boolean }) {
  return shown && phrase.reading ? (
    <p className="text-sm text-muted-foreground">{phrase.reading}</p>
  ) : null
}

function SaidByPika({
  line,
  language,
  readings,
  translated,
  onWord,
}: {
  line: PikaLine
  language: Language
  readings: boolean
  /** Everything is translated. Else it is asked for, line by line. */
  translated: boolean
  onWord: (word: string) => void
}) {
  const { say } = useVoice()
  const [asked, setAsked] = useState(false)
  const { text, translation } = line.say
  const helped = translated || asked
  return (
    <div className="mr-6 max-w-xl space-y-1">
      <span className="sr-only">Pika: </span>
      <p className="text-xl leading-loose break-words">
        <PressableText
          phrase={line.say}
          language={language}
          readings={readings || asked}
          onWord={onWord}
        />
      </p>
      <Reading phrase={line.say} shown={readings || asked} />
      {helped && translation && (
        <p className="text-sm text-muted-foreground">{translation}</p>
      )}
      <div className="-ml-2 flex items-center">
        <SayText text={text} />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          onClick={() => void say({ text, slow: true })}
          aria-label="Listen to it slowly"
          title="Listen to it slowly"
        >
          <SnailIcon />
        </Button>
        {!helped && translation && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => setAsked(true)}
          >
            <LanguagesIcon />
            Translate
          </Button>
        )}
      </div>
      {line.note && (
        <p className="flex gap-1.5 text-xs text-muted-foreground">
          <InfoIcon aria-hidden className="mt-0.5 size-3 shrink-0" />
          {line.note}
        </p>
      )}
    </div>
  )
}

function SaidByYou({
  line,
  language,
  readings,
}: {
  line: OwnLine
  language: Language
  readings: boolean
}) {
  const { text, heard, judged, correction } = line
  return (
    <div className="ml-10 flex flex-col items-end gap-1.5 self-end">
      <p className="w-fit max-w-full rounded-2xl rounded-br-md bg-primary/12 px-3.5 py-1.5 text-lg leading-loose break-words whitespace-pre-wrap">
        <span className="sr-only">You: </span>
        <Foreign
          language={language}
          pieces={heard?.pieces ?? [[text]]}
          readings={readings}
        />
      </p>
      {correction ? (
        <div className="max-w-full rounded-xl border bg-background px-3.5 py-2">
          <p className="text-xs font-medium text-muted-foreground">Better</p>
          <p className="text-lg leading-loose break-words">
            <Foreign
              language={language}
              pieces={correction.pieces}
              readings={readings}
            />
            <SayText text={correction.text} className="ml-1 align-middle" />
          </p>
          <Reading phrase={correction} shown={readings} />
          {correction.why && (
            <p className="text-sm text-muted-foreground">{correction.why}</p>
          )}
        </div>
      ) : (
        judged && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <CheckIcon aria-hidden className="size-3 text-primary" />
            Nothing to correct
          </p>
        )
      )}
    </div>
  )
}

/** The small things to manage in a scene, ticked off as they are. */
function Goals({ goals, reached }: { goals: string[]; reached: Set<number> }) {
  return (
    <ul
      aria-label="What to manage"
      className="flex flex-wrap gap-x-4 gap-y-1 border-b px-4 py-2 text-sm"
    >
      {goals.map((goal, index) => {
        const done = reached.has(index)
        const Icon = done ? CircleCheckIcon : CircleIcon
        return (
          <li
            key={goal}
            className={cn(
              "flex items-center gap-1.5",
              done ? "text-primary" : "text-muted-foreground"
            )}
          >
            <Icon aria-hidden className="size-3.5 shrink-0" />
            {goal}
            {done && <span className="sr-only"> (done)</span>}
          </li>
        )
      })}
    </ul>
  )
}

/** One conversation, from Pika's first line on. */
export function ConversationView({
  scene,
  course,
  language,
  today,
  active,
  onClose,
  onChanged,
}: {
  scene: Scene
  course: CourseSummary
  language: Language
  today: string
  active: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const setup = usePikaSetup()
  const { conversation, state } = useConversation(
    language.id,
    scene.id,
    today,
    onChanged
  )
  const { say, stop } = useVoice()
  const ears = useEars(language.speech)
  const top = useTop<HTMLElement>()
  const end = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState("")
  const [word, setWord] = useState("")
  const [stuck, setStuck] = useState(false)
  const [translated, setTranslated] = useState(
    () => wordsBefore(language, course.level) + course.learned < BEGINNER
  )
  const { lines, waiting, trouble } = state
  const last = lines.at(-1)
  const ideas = last?.who === "pika" ? last.ideas : []
  const reached = new Set(
    lines.flatMap((line) => (line.who === "pika" ? line.reached : []))
  )
  const managed =
    scene.goals.length > 0 && reached.size === scene.goals.length && !waiting
  const hears = usableLinks(setup, "listen").length > 0
  const listening = ears.phase !== "idle"

  const said = useRef(-1)
  const arrived = useEffectEvent(() => {
    // It is the last line once more after one was taken back.
    if (last?.who !== "pika" || last.id <= said.current) return
    said.current = last.id
    if (active && course.autoplay) void say({ text: last.say.text })
  })
  useEffect(() => arrived(), [last])
  useEffect(() => {
    end.current?.parentElement?.scrollTo({ top: end.current.offsetTop })
  }, [last, waiting, trouble, stuck, managed])

  const { cancel } = ears
  const hush = useEffectEvent(() => stop())
  useEffect(() => {
    if (active) return
    cancel()
    hush()
  }, [active, cancel])

  const send = (words: string) => {
    stop()
    if (!conversation.send(words)) return false
    setStuck(false)
    return true
  }
  const talk = async () => {
    stop()
    const words = await ears.hear()
    // Pika may have been asked something else by now. What was said isn't lost.
    if (words && !send(words)) setText(words)
  }
  const submit = () => {
    if (!text.trim()) return
    cancel()
    if (send(text)) setText("")
  }
  const typed = (event: KeyboardEvent) => {
    // Enter also picks a character while Chinese or Japanese is typed.
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return
    event.preventDefault()
    submit()
  }
  const write = (words: string) => {
    setText(words)
    field.current?.focus()
  }
  const status =
    ears.phase === "opening"
      ? "Turning on the microphone. Allow it if your browser asks."
      : ears.phase === "hearing"
        ? "Working out what you said…"
        : ears.phase === "listening" && !ears.heard
          ? "Listening. Pika answers when you pause."
          : ears.trouble

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {/* As high as the screen, but for the page's header above it and the music player below. */}
      <section
        ref={top}
        aria-label={scene.name}
        className="flex h-[min(48rem,calc(100dvh-10.75rem))] min-h-96 scroll-mt-20 flex-col rounded-2xl border bg-card"
      >
        <header className="flex items-center gap-2 border-b py-2 pr-4 pl-2">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="End this conversation"
            title="End this conversation"
          >
            <XIcon />
          </Button>
          <h2 className="min-w-0 flex-1 truncate font-medium">{scene.name}</h2>
          {!isEnglish(language) && (
            <>
              <Label htmlFor="translate-all" className="font-normal">
                In English, too
              </Label>
              <Switch
                id="translate-all"
                checked={translated}
                onCheckedChange={setTranslated}
              />
            </>
          )}
        </header>
        {scene.goals.length > 0 && (
          <Goals goals={scene.goals} reached={reached} />
        )}

        <div
          role="log"
          aria-label="What was said"
          className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto scroll-smooth p-4"
        >
          {lines.map((line, index) =>
            line.who === "pika" ? (
              <div key={line.id}>
                <SaidByPika
                  line={line}
                  language={language}
                  readings={course.readings}
                  translated={translated}
                  onWord={setWord}
                />
                {index === 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Press a word to see what it means.
                  </p>
                )}
              </div>
            ) : (
              <SaidByYou
                key={line.id}
                line={line}
                language={language}
                readings={course.readings}
              />
            )
          )}
          {waiting && (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Orb phase="thinking" className="size-6" />
              Thinking…
            </p>
          )}
          {trouble && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-sm"
            >
              <p className="min-w-0 flex-1 basis-56">{trouble}</p>
              <Button size="sm" variant="outline" onClick={conversation.retry}>
                Try again
              </Button>
            </div>
          )}
          {managed && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-primary/10 p-3 text-sm">
              <p className="min-w-0 flex-1 basis-56">
                <span className="font-medium">You managed all of it.</span> Go
                on talking, or try another scene.
              </p>
              <Button size="sm" onClick={onClose}>
                Another scene
              </Button>
            </div>
          )}
          <div ref={end} />
        </div>

        <footer className="space-y-2 border-t p-3">
          {stuck && ideas.length > 0 && (
            <ul aria-label="You could say" className="space-y-1">
              {ideas.map((idea) => (
                <li key={idea.text} className="flex items-center gap-1">
                  <SayText text={idea.text} />
                  <button
                    type="button"
                    onClick={() => write(idea.text)}
                    className="min-w-0 flex-1 rounded-lg px-2 py-1 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Foreign
                      language={language}
                      pieces={idea.pieces}
                      readings={course.readings}
                      className="text-lg"
                    />
                    <span className="block text-sm text-muted-foreground">
                      {[idea.reading, idea.translation]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex min-h-7 flex-wrap items-center gap-1">
            {!stuck && ideas.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => setStuck(true)}
              >
                <LightbulbIcon />
                What could I say?
              </Button>
            )}
            {lines.some(({ who }) => who === "you") && !listening && (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => {
                  stop()
                  write(conversation.takeBack())
                }}
              >
                <Undo2Icon />
                Say it again differently
              </Button>
            )}
            <p
              role="status"
              className="min-w-0 flex-1 px-2 text-xs text-muted-foreground"
            >
              {ears.phase === "listening" && ears.heard ? (
                <span lang={language.speech} className="text-sm">
                  {ears.heard}
                </span>
              ) : (
                status
              )}
            </p>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
            className="flex items-end gap-2"
          >
            {hears && (
              <Button
                type="button"
                size="icon-lg"
                variant={listening ? "outline" : "default"}
                className="shrink-0 rounded-full"
                disabled={waiting || ears.phase === "hearing"}
                onClick={() =>
                  ears.phase === "listening"
                    ? ears.finish()
                    : listening
                      ? cancel()
                      : void talk()
                }
                aria-label={
                  listening ? "I'm done talking" : "Answer by talking"
                }
                title={listening ? "I'm done talking" : "Answer by talking"}
              >
                {ears.phase === "hearing" ? (
                  <Spinner />
                ) : listening ? (
                  <SquareIcon className="fill-current" />
                ) : (
                  <MicIcon />
                )}
              </Button>
            )}
            <textarea
              ref={field}
              value={text}
              rows={1}
              maxLength={LONGEST}
              lang={language.speech}
              dir={language.rtl && text ? "rtl" : undefined}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={typed}
              aria-label="Your answer"
              placeholder={
                isEnglish(language)
                  ? "Your answer"
                  : `In ${language.name}. If you are stuck, in English.`
              }
              className="field-sizing-content max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-lg border bg-background px-3 py-2 text-base leading-6 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <Button
              type="submit"
              size="icon-lg"
              variant={hears ? "outline" : "default"}
              className="shrink-0 rounded-full"
              disabled={!text.trim() || waiting}
              aria-label="Send"
            >
              <ArrowUpIcon />
            </Button>
          </form>
        </footer>
      </section>
      <MuteNote language={language} />
      {word && (
        <AddWord
          language={language}
          start={word}
          pressed
          onClose={() => setWord("")}
          onAdded={onChanged}
        />
      )}
    </div>
  )
}
