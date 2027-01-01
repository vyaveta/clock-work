"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  ArrowLeftIcon,
  InfoIcon,
  MessagesSquareIcon,
  RotateCcwIcon,
  ScanTextIcon,
  SparklesIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { ConnectAi } from "@/features/documents/components/get-ready"
import { Markdown } from "@/features/learning/components/markdown"
import { localDay, longDay } from "@/features/learning/lib/dates"
import { Orb } from "@/features/pika/components/orb"
import { fileAt } from "../client/api"
import { previewOf } from "../client/image"
import { takeTold, useTold } from "../client/told"
import { useChat, type ChatState, type Pending } from "../hooks/use-chat"
import { EditProvider } from "../hooks/use-edit"
import { useMoney } from "../hooks/use-money"
import { MONEY_PAGE } from "../options"
import type { Message } from "../types"
import { Cards } from "./cards"
import { ChatList } from "./chat-list"
import { Composer } from "./composer"
import { NEW_AI } from "./get-ready"
import { ModelPicker } from "./model-picker"
import { Picture } from "./picture"
import { VoiceBubble } from "./voice-bubble"

const timeOf = (at: string) =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })

const BUBBLE =
  "max-w-[85%] self-end space-y-2 rounded-2xl rounded-br-md bg-primary p-2.5 text-sm text-primary-foreground sm:max-w-md"

function Shot({ src }: { src: string }) {
  return (
    <Picture src={src}>
      <button
        type="button"
        aria-label="Open the screenshot"
        className="block w-full overflow-hidden rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="Screenshot you sent"
          className="max-h-64 min-h-44 w-full min-w-44 bg-background object-cover object-top"
        />
      </button>
    </Picture>
  )
}

function Mine({ message }: { message: Message }) {
  const { text, image, voice, at } = message
  return (
    <div className={BUBBLE}>
      <span className="sr-only">You: </span>
      {image && <Shot src={fileAt(image.file)} />}
      {voice && <VoiceBubble {...voice} src={fileAt(voice.file)} />}
      {text && (
        <p
          className={
            voice
              ? "px-1 text-xs break-words whitespace-pre-wrap opacity-85"
              : "px-1 break-words whitespace-pre-wrap"
          }
        >
          {text}
        </p>
      )}
      <p className="flex items-center justify-end gap-2 px-1 text-[11px] leading-none opacity-75">
        {image?.seen && (
          <span className="inline-flex items-center gap-1">
            <ScanTextIcon aria-hidden className="size-3" />
            read by {image.seen.by}
          </span>
        )}
        {timeOf(at)}
      </p>
    </div>
  )
}

function Theirs({
  message: { id, text, cards, note, by, at },
  onPress,
}: {
  message: Message
  onPress: ChatState["press"]
}) {
  return (
    <div className="flex gap-2.5">
      <Orb className="mt-0.5 size-7 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="text-sm">
          <span className="sr-only">Pika: </span>
          <Markdown source={text} />
        </div>
        {cards && (
          <Cards
            cards={cards}
            onPress={(card, what, edited) => onPress(id, card, what, edited)}
          />
        )}
        {note && (
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <InfoIcon aria-hidden className="mt-px size-3.5 shrink-0" />
            {note}
          </p>
        )}
        <p className="text-[11px] text-muted-foreground">
          {[by, timeOf(at)].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  )
}

const DOING: Record<Exclude<Pending["stage"], "failed">, string> = {
  hearing: "Listening to your message…",
  seeing: "Reading the screenshot…",
  thinking: "Thinking…",
}

/** What is on its way, as it will look, and how far it is. */
function OnItsWay({ pending, chat }: { pending: Pending; chat: ChatState }) {
  const { text, image, recorded, stage, problem, isFinal } = pending
  return (
    <>
      <div className={BUBBLE}>
        <span className="sr-only">You: </span>
        {image && <Shot src={previewOf(image)} />}
        {recorded && (
          <VoiceBubble
            src={recorded.voice ? previewOf(recorded.voice) : ""}
            seconds={recorded.seconds}
            wave={recorded.wave}
          />
        )}
        {text && (
          <p
            className={
              recorded
                ? "px-1 text-xs break-words whitespace-pre-wrap opacity-85"
                : "px-1 break-words whitespace-pre-wrap"
            }
          >
            {text}
          </p>
        )}
      </div>
      {stage === "failed" ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 self-end rounded-xl border border-destructive/40 bg-card px-3 py-2 text-sm"
        >
          <p className="min-w-0 flex-1 basis-52">{problem}</p>
          {!isFinal && (
            <Button size="xs" variant="outline" onClick={chat.again}>
              <RotateCcwIcon />
              Try again
            </Button>
          )}
          <Button size="xs" variant="ghost" onClick={chat.discard}>
            Discard
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2.5">
          <Orb
            phase={stage === "hearing" ? "hearing" : "thinking"}
            className="size-7 shrink-0"
          />
          <p role="status" className="text-sm text-muted-foreground">
            {DOING[stage]}
          </p>
        </div>
      )}
    </>
  )
}

const STARTERS = [
  "My dentist costs 22000 in all. I pay part of it on every visit.",
  "My rent is 12000 a month, due on the 5th.",
  "Did I pay the rent for last month?",
  "How much did I spend this month?",
]

function Empty({ onSay }: { onSay: ((text: string) => void) | null }) {
  return (
    <div className="m-auto flex flex-col items-center gap-4 py-8 text-center">
      <Orb className="size-16" />
      <div>
        <h2 className="text-lg font-medium">What did you pay?</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          Send me the screenshot, and hold the microphone to say who it was for.
          I write down the amount, the time and the transaction IDs.
        </p>
      </div>
      {onSay && (
        <div className="flex max-w-xl flex-wrap justify-center gap-2">
          {STARTERS.map((text) => (
            <Button
              key={text}
              variant="outline"
              size="sm"
              className="h-auto max-w-full py-1.5 text-left whitespace-normal"
              onClick={() => onSay(text)}
            >
              {text}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Chatting with Pika about money, with screenshots and voice messages. */
export function ChatView() {
  return (
    <EditProvider>
      <Chatting />
    </EditProvider>
  )
}

function Chatting() {
  const { ai } = useMoney()
  const chat = useChat()
  const [list, setList] = useState(false)
  const { messages, pending, id, send, isBusy } = chat
  const canAnswer = ai.kind === "ready" || ai.kind === "resting"
  const shown = id ? (messages.data ?? []) : []
  const isOpening = id !== null && messages.isLoading

  // Said in Pika's panel, or somewhere else in the app.
  const told = useTold()
  const canSay =
    told !== null && canAnswer && !isBusy && !isOpening && !chat.chats.isLoading
  useEffect(() => {
    if (!canSay) return
    const next = takeTold()
    if (next) void send({ text: next, image: null, recorded: null })
  }, [canSay, send])

  /* The end stays in view, as in any chat, unless they scrolled up to read. */
  const log = useRef<HTMLDivElement>(null)
  const isAtEnd = useRef(true)
  const last = shown.at(-1)?.id
  useLayoutEffect(() => {
    isAtEnd.current = true
  }, [id, pending?.chat])
  useLayoutEffect(() => {
    const box = log.current
    if (box && isAtEnd.current) box.scrollTop = box.scrollHeight
  }, [last, pending, id, isOpening])
  useEffect(() => {
    const box = log.current
    const inside = box?.firstElementChild
    if (!box || !inside) return
    // A screenshot only has its height once it is there.
    const grows = new ResizeObserver(() => {
      if (isAtEnd.current) box.scrollTop = box.scrollHeight
    })
    grows.observe(inside)
    return () => grows.disconnect()
  }, [])

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-96">
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-background/60 lg:flex">
        <ChatList chat={chat} />
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b bg-background/60 px-3 py-2 sm:px-4">
          <Button asChild variant="ghost" size="icon-sm">
            <Link href={MONEY_PAGE} aria-label="Back to Money">
              <ArrowLeftIcon />
            </Link>
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">
            {chat.chats.data?.find((one) => one.id === id)?.title ??
              "New chat with Pika"}
          </h1>
          <ModelPicker choice={chat.choice} />
          <Sheet open={list} onOpenChange={setList}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="lg:hidden"
                aria-label="All chats"
              >
                <MessagesSquareIcon />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="gap-0 p-0">
              <SheetHeader>
                <SheetTitle>Chats</SheetTitle>
                <SheetDescription>Kept in your own database</SheetDescription>
              </SheetHeader>
              <ChatList chat={chat} onPicked={() => setList(false)} />
            </SheetContent>
          </Sheet>
        </header>
        <div
          ref={log}
          role="log"
          aria-label="Chat with Pika"
          onScroll={({ currentTarget: box }) => {
            isAtEnd.current =
              box.scrollHeight - box.scrollTop - box.clientHeight < 80
          }}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-5 px-3 py-5 sm:px-4">
            {isOpening && (
              <div className="space-y-3" role="status">
                <span className="sr-only">Opening the chat</span>
                <Skeleton className="ml-auto h-10 w-1/2" />
                <Skeleton className="h-16 w-2/3" />
              </div>
            )}
            {id && messages.error && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 p-3 text-sm"
              >
                <p className="min-w-0 flex-1 basis-60">
                  {messages.error.message}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void messages.refetch()}
                >
                  <RotateCcwIcon />
                  Try again
                </Button>
              </div>
            )}
            {!isOpening &&
              !chat.chats.isLoading &&
              !shown.length &&
              !pending &&
              !messages.error && (
                <Empty
                  onSay={
                    canAnswer
                      ? (text) =>
                          void send({ text, image: null, recorded: null })
                      : null
                  }
                />
              )}
            {shown.map((message, at) => {
              const its = localDay(new Date(message.at))
              const before = shown[at - 1]
              const isNew = !before || localDay(new Date(before.at)) !== its
              return [
                isNew && (
                  <p
                    key={its}
                    className="self-center rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground"
                  >
                    {longDay(its)}
                  </p>
                ),
                message.who === "you" ? (
                  <Mine key={message.id} message={message} />
                ) : (
                  <Theirs
                    key={message.id}
                    message={message}
                    onPress={chat.press}
                  />
                ),
              ]
            })}
            {pending && <OnItsWay pending={pending} chat={chat} />}
          </div>
        </div>
        <div className="mx-auto w-full max-w-3xl px-3 pb-3 sm:px-4 sm:pb-4">
          {(ai.kind === "none" || ai.kind === "unused") && (
            <div className="mb-2 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 text-sm">
              <SparklesIcon
                aria-hidden
                className="size-4 shrink-0 text-primary"
              />
              <p className="min-w-0 flex-1 basis-60">
                {ai.kind === "unused"
                  ? `You have a ${ai.name} key. I can think with it.`
                  : "I need an AI to think with. Google's Gemini has a free tier, reads screenshots, and needs no card."}
                {told && (
                  <span className="mt-1 block text-muted-foreground">
                    I answer as soon as I have one: “{told}”
                  </span>
                )}
              </p>
              <ConnectAi ai={ai} href={NEW_AI} />
            </div>
          )}
          <Composer
            isBusy={isBusy}
            canAnswer={canAnswer}
            onSend={(said) => void send(said)}
          />
          <p className="mt-1.5 px-2 text-center text-[11px] text-muted-foreground">
            Goes to the AI you connected, and is kept in your own database.
          </p>
        </div>
      </section>
    </div>
  )
}
