"use client"

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowRightIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  InfoIcon,
  Settings2Icon,
  SparklesIcon,
  SquareIcon,
  SquarePenIcon,
  XIcon,
} from "lucide-react"
import { NODES } from "@/components/layout/node-catalog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"
import {
  closePanel,
  comeBack,
  draftTaken,
  shrinkPanel,
  usePanel,
} from "../client/panel"
import {
  choose,
  clearPika,
  pikaState,
  send,
  stopPika,
  toggleMic,
  usePikaState,
  type Entry,
  type Phase,
} from "../client/session"
import { usePika } from "../hooks/use-pika"
import { usableLinks } from "../hooks/use-pika-setup"
import type { StepSpec } from "../lib/commands"
import type { Waiting } from "../lib/conversation"
import { describeSpec } from "../lib/describe"
import { suggestionsFor } from "../lib/examples"
import {
  GUIDES,
  NEW_DATABASE,
  newDatabaseFrom,
  type GuideId,
} from "../lib/guides"
import type { Mode } from "../settings"
import { Abilities, Example } from "./abilities"
import { Afloat } from "./afloat"
import { GuideSteps } from "./guide"
import { Orb } from "./orb"
import { ProductCards } from "./product-cards"

const DOING: Record<Phase, string> = {
  idle: "",
  connecting: "Connecting…",
  opening: "Turning on the microphone…",
  listening: "Listening…",
  hearing: "Working out what you said…",
  thinking: "On it…",
  speaking: "Speaking…",
}

const HINT: Partial<Record<Phase, string>> = {
  connecting: "Allow the microphone if your browser asks.",
  opening: "Allow it if your browser asks.",
  listening: "I'll answer when you pause.",
}

const MODE_LABEL: Record<Mode, string> = {
  basic: "Built in",
  smart: "With AI",
  live: "Live",
}

/** On a phone the keyboard would cover half of what was just opened. */
const hasKeyboard = () => window.matchMedia("(pointer: fine)").matches

/** The end of a long sentence: what was said just now. */
const tailOf = (words: string) =>
  words.length > 70 ? `…${words.slice(-68)}` : words

/** What Pika is doing, and the button to talk to it. */
function Stage({ className }: { className?: string }) {
  const { phase, live, heard } = usePikaState()
  const idle = phase === "idle"
  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      <button
        type="button"
        onClick={toggleMic}
        aria-label={
          live
            ? "End the live conversation"
            : phase === "listening"
              ? "Stop listening and use what I said"
              : phase === "opening" || phase === "hearing"
                ? "Stop listening"
                : "Talk to Pika"
        }
        className="shrink-0 rounded-full p-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Orb phase={phase} className="size-12" />
      </button>
      <div className="min-w-0 flex-1 text-sm">
        <p role="status" className={cn("truncate", idle && "font-medium")}>
          {idle ? "Press to talk" : DOING[phase]}
        </p>
        <p className="line-clamp-2 text-xs text-muted-foreground">
          {tailOf(heard) ||
            (idle ? (
              <>
                <span className="[@media(pointer:coarse)]:hidden">
                  or press <Kbd>Ctrl</Kbd> <Kbd>K</Kbd>
                </span>
                <span className="hidden [@media(pointer:coarse)]:inline">
                  or type below
                </span>
              </>
            ) : live && phase !== "connecting" ? (
              "Just talk. You can interrupt."
            ) : (
              (HINT[phase] ?? (
                <>
                  <span className="[@media(pointer:coarse)]:hidden">
                    Press Esc to stop.
                  </span>
                  <span className="hidden [@media(pointer:coarse)]:inline">
                    Tap the square to stop.
                  </span>
                </>
              ))
            ))}
        </p>
      </div>
      {!idle && (
        <Button
          variant="outline"
          size="icon-sm"
          onClick={stopPika}
          aria-label={live ? "End the conversation" : "Stop"}
          title={live ? "End the conversation" : "Stop"}
        >
          <SquareIcon className="size-3 fill-current" />
        </Button>
      )}
    </div>
  )
}

/** The steps of a workflow Pika is about to make, in order. */
function StepsPreview({ steps }: { steps: StepSpec[] }) {
  return (
    <ol className="flex flex-wrap items-center gap-1.5">
      {steps.map((step, index) => {
        const Icon = NODES.find(({ type }) => type === step.node)?.icon
        return (
          <li key={index} className="flex items-center gap-1.5">
            {index > 0 && (
              <ArrowRightIcon
                aria-hidden
                className="size-3 text-muted-foreground"
              />
            )}
            <span className="flex items-center gap-1.5 rounded-lg border bg-background px-2 py-1 text-xs">
              {typeof Icon === "string" ? (
                <Image src={Icon} alt="" width={14} height={14} />
              ) : (
                Icon && <Icon className="size-3.5 text-muted-foreground" />
              )}
              {describeSpec(step)}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Buttons for what Pika asked, for those who would rather click than answer. */
function Answers({ waiting }: { waiting: Waiting }) {
  if (waiting.for === "detail") return null
  if (waiting.for === "choice" && waiting.shown) return null
  if (waiting.for === "choice")
    return (
      <div className="flex flex-wrap gap-1.5">
        {waiting.options.map((option) => (
          <Button
            key={option.label}
            variant="outline"
            size="sm"
            className="h-auto max-w-full py-1.5 text-left whitespace-normal"
            onClick={() => void choose(option)}
          >
            {option.label}
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => void send("no")}>
          None of these
        </Button>
      </div>
    )
  const specs = waiting.steps.flatMap((step) =>
    step.do === "create_workflow" ? (step.with.steps ?? []) : []
  )
  // A window's own question has its own words for them: "Send it", "Not yet".
  const { yes, no } = waiting.words ?? { yes: "Yes", no: "No" }
  return (
    <div className="space-y-2.5">
      {specs.length > 0 && <StepsPreview steps={specs} />}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void send("yes")}>
          <CheckIcon />
          {yes}
        </Button>
        <Button variant="outline" size="sm" onClick={() => void send("no")}>
          {no}
        </Button>
      </div>
    </div>
  )
}

/** How to set something up, with a button to where it is finished. */
function Guide({ id }: { id: GuideId }) {
  const guide = GUIDES[id]
  const path = usePathname()
  const { open, other } = guide
  const href = open.href === NEW_DATABASE ? newDatabaseFrom(path) : open.href
  return (
    <section className="space-y-3 rounded-xl border bg-background/60 p-3">
      <h3 className="text-xs font-medium text-muted-foreground">
        {guide.title}
      </h3>
      <GuideSteps guide={guide} whole />
      <div className="flex flex-wrap gap-1.5">
        <Button asChild size="sm">
          <Link href={href}>{open.label}</Link>
        </Button>
        {other && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              void choose({
                label: other.label,
                steps: [{ do: "show_guide", with: { topic: other.id } }],
              })
            }
          >
            {other.label}
          </Button>
        )}
      </div>
    </section>
  )
}

function Line({
  entry,
  onExample = () => {},
  smart = false,
  isAdmin = false,
}: {
  entry: Entry
  onExample?: (words: string) => void
  smart?: boolean
  isAdmin?: boolean
}) {
  if (entry.note)
    return (
      <div data-line className="flex gap-1.5 text-xs text-muted-foreground">
        <InfoIcon aria-hidden className="mt-0.5 size-3 shrink-0" />
        <span className="min-w-0 break-words">{entry.text}</span>
      </div>
    )
  if (entry.who === "you")
    return (
      <div
        data-line
        className="ml-10 w-fit self-end rounded-2xl rounded-br-md bg-primary/12 px-3 py-2 text-sm break-words whitespace-pre-wrap"
      >
        <span className="sr-only">You: </span>
        {entry.text}
      </div>
    )
  return (
    <div data-line className="space-y-3 text-sm">
      <p className="break-words whitespace-pre-wrap">
        <span className="sr-only">Pika: </span>
        {entry.text}
        {entry.by && (
          <span className="ml-1.5 text-xs whitespace-nowrap text-muted-foreground">
            {entry.by}
          </span>
        )}
      </p>
      {entry.finds && <ProductCards finds={entry.finds} />}
      {entry.guide && <Guide id={entry.guide} />}
      {entry.link && (
        <Button asChild variant="outline" size="sm" className="max-w-full">
          <Link href={entry.link.href}>
            <span className="truncate">{entry.link.label}</span>
            <ArrowRightIcon />
          </Link>
        </Button>
      )}
      {entry.help && (
        <>
          <Abilities isAdmin={isAdmin} onPick={onExample} />
          {!smart && <ConnectAi />}
        </>
      )}
    </div>
  )
}

const ConnectAi = () => (
  <Link
    href="/pika"
    className="flex items-center gap-2.5 rounded-xl border border-dashed p-3 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
  >
    <SparklesIcon className="size-4 shrink-0 text-primary" />
    <span>
      Connect an AI, like Gemini or Groq, and just say what you need. Both have
      a free tier.
    </span>
  </Link>
)

/** A round button in the panel's header. */
function Tool({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="text-muted-foreground"
    >
      {children}
    </Button>
  )
}

/** Where to type to Pika. */
function Ask({
  field,
  text,
  onText,
  onSend,
  onArrowUp,
  slim = false,
}: {
  field: RefObject<HTMLTextAreaElement | null>
  text: string
  onText: (text: string) => void
  onSend: () => void
  /** In an empty field: what was asked last comes back, to change it. */
  onArrowUp: () => boolean
  /** For the small panel. */
  slim?: boolean
}) {
  const { waiting } = usePikaState()
  const typed = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      onSend()
    }
    if (event.key === "ArrowUp" && !text && onArrowUp()) event.preventDefault()
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSend()
      }}
      className={cn(
        "flex items-end gap-2 rounded-xl border border-input bg-background px-3 py-2 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
        slim && "mx-1 mt-1.5 mb-1 py-1 pr-1.5"
      )}
    >
      <textarea
        ref={field}
        value={text}
        rows={1}
        maxLength={1000}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={typed}
        aria-label="Ask Pika"
        placeholder={
          waiting
            ? "Your answer"
            : slim
              ? "Tell Pika what to do"
              : "Open, press, add, search, learn…"
        }
        className="field-sizing-content max-h-28 min-h-6 min-w-0 flex-1 resize-none bg-transparent text-base leading-6 outline-none placeholder:text-muted-foreground sm:text-sm"
      />
      <Button
        type="submit"
        size="icon-xs"
        disabled={!text.trim()}
        aria-label="Send"
      >
        <ArrowUpIcon />
      </Button>
    </form>
  )
}

/** Only the orb and a line to type in, to work beside it, and what Pika says from then on. */
function SmallPanel({
  onEscape,
  children,
}: {
  onEscape: () => void
  children: ReactNode
}) {
  const { entries, waiting, phase } = usePikaState()
  // What was already there has been read.
  const [seen] = useState(() => entries.at(-1)?.id ?? 0)
  const asked = entries.findLastIndex((entry) => entry.who === "you")
  const said = entries
    .slice(asked + 1)
    .filter((entry) => entry.id > seen || waiting)
  return (
    <Afloat size="small" onEscape={onEscape} className="px-2 py-1.5 sm:w-80">
      <div className="flex items-center gap-1">
        <Stage className="flex-1" />
        <Tool label="Show the conversation" onClick={() => shrinkPanel(false)}>
          <ChevronDownIcon />
        </Tool>
        <Tool label="Close Pika" onClick={closePanel}>
          <XIcon />
        </Tool>
      </div>
      {said.length > 0 && (
        <div
          role="log"
          aria-label="What Pika said"
          className="mt-1.5 max-h-[min(18rem,50dvh)] space-y-2.5 overflow-y-auto overscroll-contain border-t px-2 pt-2.5 pb-1.5"
        >
          {said.map((entry) => (
            <Line key={entry.id} entry={{ ...entry, help: false }} />
          ))}
          {waiting && phase !== "thinking" && <Answers waiting={waiting} />}
        </div>
      )}
      {children}
    </Afloat>
  )
}

export function PikaPanel({
  userId,
  isAdmin,
  home,
  hidden,
}: {
  userId: string
  isAdmin: boolean
  home: string
  hidden: string[]
}) {
  const setup = usePika({ userId, isAdmin, home, hidden })
  const { small, draft } = usePanel()
  const { entries, waiting, phase } = usePikaState()
  const path = usePathname()
  const [text, setText] = useState("")
  /** They typed what Pika is working on now, and may well type the next thing. */
  const typing = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  // What would answer now. That is less than what was picked while a key is missing, or everything has run out.
  const mode: Mode = usableLinks(setup, "live").length
    ? "live"
    : usableLinks(setup, "think").length
      ? "smart"
      : "basic"

  /** Puts words in the field, to be changed before they are sent. */
  const write = (words: string) => {
    setText(words)
    field.current?.focus()
  }

  useEffect(() => {
    if (!small && hasKeyboard()) field.current?.focus()
  }, [small])
  useEffect(comeBack, [path])

  // A "try it" button elsewhere has words for the field.
  const [taken, setTaken] = useState("")
  if (draft && draft !== taken) {
    setTaken(draft)
    setText(draft)
  }
  useEffect(() => {
    if (!draft) return
    draftTaken()
    field.current?.focus()
  }, [draft])

  // The shortcut that opened it starts and stops listening from then on, wherever the focus is.
  useEffect(() => {
    const pressed = (event: globalThis.KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        event.repeat ||
        event.defaultPrevented
      )
        return
      event.preventDefault()
      toggleMic()
    }
    window.addEventListener("keydown", pressed)
    return () => window.removeEventListener("keydown", pressed)
  }, [])

  // What was said last is in view: down to its end, or from its start when it is longer than the panel.
  useEffect(() => {
    const box = log.current
    if (!box) return
    const last = box.querySelector<HTMLElement>("[data-line]:last-of-type")
    box.scrollTop = Math.min(
      box.scrollHeight - box.clientHeight,
      last ? last.offsetTop - 16 : Infinity
    )
  }, [entries, waiting, small])

  // Working on the page takes the cursor there, and so does making itself small. It comes back for the next request,
  // unless the person has gone on to something else by then.
  useEffect(() => {
    if (phase === "thinking" || !typing.current) return
    typing.current = false
    if (hasKeyboard()) field.current?.focus({ preventScroll: true })
  }, [phase])
  useEffect(() => {
    const elsewhere = () => {
      typing.current = false
    }
    window.addEventListener("pointerdown", elsewhere, true)
    return () => window.removeEventListener("pointerdown", elsewhere, true)
  }, [])

  const submit = () => {
    if (!text.trim()) return
    typing.current = true
    void send(text)
    setText("")
  }

  const askedLast = () => {
    const last = entries.findLast((entry) => entry.who === "you" && !entry.note)
    if (last) setText(last.text)
    return Boolean(last)
  }

  const escaped = () => {
    if (pikaState().phase === "idle") closePanel()
    else stopPika()
  }

  const ask = (
    <Ask
      field={field}
      text={text}
      onText={setText}
      onSend={submit}
      onArrowUp={askedLast}
      slim={small}
    />
  )
  if (small) return <SmallPanel onEscape={escaped}>{ask}</SmallPanel>

  return (
    <Afloat
      size="full"
      onEscape={escaped}
      className="flex max-h-[75dvh] animate-in flex-col duration-150 fade-in-0 slide-in-from-top-2 sm:max-h-[min(40rem,calc(100dvh-5rem))]"
    >
      <header className="flex items-center gap-0.5 border-b py-2 pr-2 pl-4">
        <h2 className="text-sm font-semibold">Pika</h2>
        {!setup.loading && (
          <Badge asChild variant="secondary" className="ml-2">
            <Link href="/pika" title="Change how Pika works">
              {MODE_LABEL[mode]}
            </Link>
          </Badge>
        )}
        <span className="flex-1" />
        {entries.length > 0 && (
          <Tool label="Start over" onClick={clearPika}>
            <SquarePenIcon />
          </Tool>
        )}
        <Button
          asChild
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground"
        >
          <Link href="/pika" aria-label="Pika's settings" title="Settings">
            <Settings2Icon />
          </Link>
        </Button>
        <Tool label="Make it small" onClick={() => shrinkPanel(true)}>
          <ChevronUpIcon />
        </Tool>
        <Tool label="Close Pika" onClick={closePanel}>
          <XIcon />
        </Tool>
      </header>

      <div
        ref={log}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
      >
        {entries.length === 0 ? (
          <div className="space-y-4">
            <p className="text-sm">
              Hi, I&apos;m Pika. Tell me what you need, in your own words.
            </p>
            <ul className="flex flex-col items-start gap-1.5">
              {suggestionsFor(path).map((words) => (
                <li key={words} className="max-w-full">
                  <Example words={words} onPick={(said) => void send(said)} />
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => void send("What can you do?")}
              className="text-xs font-medium text-primary underline-offset-4 hover:underline"
            >
              See everything I can do
            </button>
            {!setup.loading && mode === "basic" && <ConnectAi />}
          </div>
        ) : (
          <div
            role="log"
            aria-label="Conversation"
            className="flex flex-col gap-3"
          >
            {entries.map((entry) => (
              <Line
                key={entry.id}
                entry={entry}
                onExample={write}
                smart={mode !== "basic"}
                isAdmin={isAdmin}
              />
            ))}
          </div>
        )}
        {waiting && phase !== "thinking" && (
          <div className="mt-3">
            <Answers waiting={waiting} />
          </div>
        )}
      </div>

      <footer className="space-y-3 border-t p-3">
        <Stage />
        {ask}
      </footer>
    </Afloat>
  )
}
