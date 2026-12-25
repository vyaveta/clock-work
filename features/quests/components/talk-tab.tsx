"use client"

import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  CheckIcon,
  InfoIcon,
  LifeBuoyIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  SparklesIcon,
  SquareIcon,
  SquarePenIcon,
  Volume2Icon,
} from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { AskBox } from "@/features/documents/components/ask-box"
import { ConnectAi, HowTo } from "@/features/documents/components/get-ready"
import { Markdown } from "@/features/learning/components/markdown"
import { GuideSteps } from "@/features/pika/components/guide"
import { Orb } from "@/features/pika/components/orb"
import { usableLinks } from "@/features/pika/hooks/use-pika-setup"
import { GUIDES } from "@/features/pika/lib/guides"
import { clearTalk, openTalk } from "../client/api"
import type { Line, Talk } from "../client/talk"
import { takeTold, tellSoon, useTold } from "../client/told"
import { useQuests } from "../hooks/use-quests"
import { useTalk } from "../hooks/use-talk"
import { HELPLINES, needsCare } from "../lib/care"
import { notPast } from "../lib/draft"
import { LIMITS } from "../options"
import type { Offer } from "../types"
import { DraftCard } from "./draft-card"
import { sayAdded } from "./quick-add"
import { Starters } from "./tell-box"

/** Where a key for an AI is added, to come back to the talk afterwards. */
export const NEW_AI = "/credentials/new?type=GEMINI&for=quests"

/** What Pika suggested with an answer. Nothing of it happens before one of these is pressed. */
function Suggestions({
  id,
  offer,
  talk,
}: {
  id: number
  offer: Offer
  talk: Talk
}) {
  const { store, today, write, open, show } = useQuests()
  /** What is being saved: the names of the suggestions. */
  const [busy, setBusy] = useState<string[]>([])
  const { quests, changes, remember, taken } = offer
  const has = (item: string) => taken.includes(item)
  const saving = (item: string) => busy.includes(item)
  const left = quests.flatMap((_, index) =>
    has(String(index)) ? [] : [String(index)]
  )

  const add = async (items: string[]) => {
    setBusy(items)
    const saved = await store.create(
      items.map((item) => notPast(quests[Number(item)], today)),
      { message: id, taken: items }
    )
    setBusy([])
    if (!saved) return
    talk.took(id, items)
    if (saved.length === 1) sayAdded(saved[0], { today, open })
    else
      toast.success(`Added ${saved.length} quests`, {
        description: "You find them under Today when something is due.",
        action: { label: "Look at them", onClick: () => show("quests") },
      })
  }
  const take = async (item: string) => {
    setBusy([item])
    const done = await store.take(id, [item])
    setBusy([])
    if (done) talk.took(id, [item])
  }

  return (
    <div className="space-y-3">
      {quests.length > 0 && (
        <>
          <ul className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            {quests.map((draft, index) => {
              const item = String(index)
              return (
                <li key={item}>
                  <DraftCard draft={draft} today={today}>
                    {has(item) ? (
                      <p className="flex h-8 items-center gap-1.5 text-sm text-muted-foreground">
                        <CheckIcon
                          aria-hidden
                          className="size-4 text-primary"
                        />
                        Added
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={busy.length > 0}
                          aria-label={`Add ${draft.title}`}
                          onClick={() => void add([item])}
                        >
                          {saving(item) ? <Spinner /> : <PlusIcon />}
                          Add
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy.length > 0}
                          aria-haspopup="dialog"
                          aria-label={`Change it first: ${draft.title}`}
                          onClick={() =>
                            write({
                              draft: notPast(draft, today),
                              from: { message: id, taken: [item] },
                              onSaved: () => talk.took(id, [item]),
                            })
                          }
                        >
                          <PencilIcon />
                          Change it first
                        </Button>
                      </div>
                    )}
                  </DraftCard>
                </li>
              )
            })}
          </ul>
          {left.length > 1 && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy.length > 0}
              onClick={() => void add(left)}
            >
              <PlusIcon />
              Add all {left.length}
            </Button>
          )}
        </>
      )}
      {changes.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card">
          {changes.map(({ label }, index) => {
            const item = `c${index}`
            return (
              <li
                key={item}
                className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm"
              >
                <span className="min-w-0 flex-1 basis-48 break-words">
                  {label}
                </span>
                {has(item) ? (
                  <span className="flex h-8 items-center gap-1.5 text-muted-foreground">
                    <CheckIcon aria-hidden className="size-4 text-primary" />
                    Done
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy.length > 0}
                    aria-label={`Do it: ${label}`}
                    onClick={() => void take(item)}
                  >
                    {saving(item) && <Spinner />}
                    Do it
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {remember && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {has("remember") ? (
            <>
              <CheckIcon aria-hidden className="size-3.5 text-primary" />
              I&apos;ll remember: {remember}
            </>
          ) : (
            <>
              Should I remember this? “{remember}”
              <Button
                size="xs"
                variant="outline"
                disabled={busy.length > 0}
                onClick={() => void take("remember")}
              >
                {saving("remember") && <Spinner />}
                Remember it
              </Button>
            </>
          )}
        </p>
      )}
    </div>
  )
}

/** Where to find someone to talk to, right away. */
function Help() {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
      <LifeBuoyIcon aria-hidden className="size-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 basis-56">
        You can talk to someone now, for free. In danger, call your local
        emergency number.
      </p>
      <Button asChild size="sm">
        <a href={HELPLINES} target="_blank" rel="noreferrer">
          Find a helpline
        </a>
      </Button>
    </div>
  )
}

function ThreadLine({
  line,
  talk,
  canRead,
  isRead,
}: {
  line: Line
  talk: Talk
  canRead: boolean
  /** It is being read out. */
  isRead: boolean
}) {
  const { id, who, text, by, offer, care, writing, note } = line
  if (note)
    return (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        {text}
      </p>
    )
  if (who === "you")
    return (
      <p className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm break-words whitespace-pre-wrap text-primary-foreground">
        <span className="sr-only">You: </span>
        {text}
      </p>
    )
  if (writing)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Thinking about it…
      </p>
    )
  return (
    <div className="space-y-3">
      <div className="max-w-2xl">
        <span className="sr-only">Pika: </span>
        <Markdown source={text} />
      </div>
      {care && <Help />}
      {offer && <Suggestions id={id} offer={offer} talk={talk} />}
      <div className="-ml-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        {canRead && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => void talk.readAloud(id)}
          >
            {isRead ? <SquareIcon className="fill-current" /> : <Volume2Icon />}
            {isRead ? "Stop reading" : "Read aloud"}
          </Button>
        )}
        {by && <span className="px-2">{by}</span>}
      </div>
    </div>
  )
}

/** Forgets what was said, after asking. */
function StartOver({ onDone }: { onDone: () => void }) {
  const clear = useMutation({
    mutationFn: clearTalk,
    onSuccess: onDone,
    onError: (error) =>
      toast.error("That didn't work", { description: error.message }),
  })
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          // What was said can't be brought back.
          data-pika="never"
          className="text-muted-foreground"
          disabled={clear.isPending}
        >
          {clear.isPending ? <Spinner /> : <SquarePenIcon />}
          Start over
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Start over?</AlertDialogTitle>
          <AlertDialogDescription>
            Everything you and Pika said here is deleted from your database.
            Your quests stay.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => clear.mutate()}
          >
            Delete the talk
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Talking with Pika about what is going on. It listens, and suggests quests to add. */
export function TalkTab({ active }: { active: boolean }) {
  const { setup, ai, overview } = useQuests()
  const { talk, state } = useTalk(setup)
  const { lines, phase, reading, failed } = state
  const told = useTold()
  const place =
    overview.place.kind === "ready" ? overview.place.database.id : ""

  // Read once, when the talk is first opened. What is said from then on is on the screen already.
  const history = useQuery({
    queryKey: ["life-quests-talk", place],
    queryFn: openTalk,
    enabled: active,
    staleTime: Infinity,
    gcTime: 0,
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const { data, error } = history
  useEffect(() => {
    if (data) talk.load(data.messages)
  }, [data, talk])

  const canAnswer = ai.kind === "ready" || ai.kind === "resting"
  // Said somewhere else on the page, or in Pika's panel. Without an AI it waits, unless it can't.
  const canSay =
    told !== null &&
    data !== undefined &&
    ai.kind !== "loading" &&
    (canAnswer || needsCare(told.text))
  useEffect(() => {
    if (!active || !canSay) return
    const next = takeTold()
    if (next) void talk.say(next.text, next)
  }, [active, canSay, talk])
  const say = (text: string) =>
    canAnswer || needsCare(text) ? void talk.say(text) : tellSoon(text)

  /* What was said last goes to the top, so that the answer and its suggestions are read from the beginning. */
  const lastSaid = lines.findLastIndex(({ who }) => who === "you")
  const said = lines[lastSaid]?.id
  const latest = useRef<HTMLDivElement>(null)
  const seen = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!active || said === undefined || said === seen.current) return
    const isFirst = seen.current === undefined
    // It was only given its number by the server.
    const isSame = seen.current !== undefined && seen.current < 0 && said > 0
    seen.current = said
    if (!isSame)
      latest.current?.scrollIntoView({
        block: "start",
        behavior: isFirst ? "instant" : "smooth",
      })
  }, [active, said])

  const canRead = usableLinks(setup, "speak").length > 0
  const draw = (from: number, to?: number) =>
    lines
      .slice(from, to)
      .map((line) => (
        <ThreadLine
          key={line.id}
          line={line}
          talk={talk}
          canRead={canRead}
          isRead={reading === line.id}
        />
      ))
  const split = Math.max(lastSaid, 0)
  /** Said since the page was opened. */
  const isFresh =
    said !== undefined && (said < 0 || said > (data?.messages.at(-1)?.id ?? 0))
  const missing = ai.kind === "none" || ai.kind === "unused"

  return (
    <div
      className="flex min-h-[calc(100dvh-18rem)] flex-col"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) talk.stop()
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <p className="min-w-0 flex-1 basis-72 text-xs text-muted-foreground">
          What you say goes to the AI you connected, together with your quests
          and your note, and is kept in your own database.
        </p>
        {lines.length > 0 && (
          <StartOver
            onDone={() => {
              talk.clear()
              seen.current = undefined
            }}
          />
        )}
      </div>
      <div
        role="log"
        aria-label="Talk with Pika"
        className="flex flex-1 flex-col gap-5 pt-5 pb-18"
      >
        {!data && !error && !lines.length && (
          <div className="space-y-3" role="status">
            <span className="sr-only">Opening the talk</span>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-4/5" />
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 p-3 text-sm"
          >
            <p className="min-w-0 flex-1 basis-60">{error.message}</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void history.refetch()}
            >
              <RotateCcwIcon />
              Try again
            </Button>
          </div>
        )}
        {missing && (
          <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <SparklesIcon
                aria-hidden
                className="size-4 shrink-0 text-primary"
              />
              <p className="min-w-0 flex-1 basis-64">
                {ai.kind === "unused"
                  ? `You have a ${ai.name} key. I can think with it.`
                  : "I need an AI to think with. Google's Gemini has a free tier, and you don't need a card."}
              </p>
              <ConnectAi ai={ai} href={NEW_AI} />
            </div>
            {told && (
              <p className="rounded-lg bg-muted px-3 py-2 text-muted-foreground">
                I answer as soon as I have one: “{told.text}”
              </p>
            )}
            {ai.kind === "none" && (
              <HowTo label="Show me how to get a key">
                <GuideSteps guide={GUIDES.ai} whole className="max-w-xl" />
              </HowTo>
            )}
          </section>
        )}
        {data && !lines.length && (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <Orb phase={phase} className="size-16" />
            <div>
              <h2 className="text-lg font-medium">
                What is going on in your life?
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                Write it down or press the orb and talk. We make a plan
                together, and nothing is added before you say so.
              </p>
            </div>
            <div className="max-w-2xl [&>div]:justify-center">
              <Starters onSay={say} />
            </div>
          </div>
        )}
        {draw(0, split)}
        {lines.length > 0 && (
          <div
            ref={latest}
            className={
              // With room below, so that it can go to the top.
              isFresh
                ? "flex min-h-[calc(100dvh-20rem)] scroll-mt-20 flex-col gap-5"
                : "flex scroll-mt-20 flex-col gap-5"
            }
          >
            {draw(split)}
            {failed && phase === "idle" && (
              <Button
                size="sm"
                variant="outline"
                className="self-start"
                onClick={() => talk.again()}
              >
                <RotateCcwIcon />
                Try again
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="sticky bottom-0 -mx-1 bg-background px-1 pt-2 pb-4">
        <AskBox
          talk={{ ask: say, stop: talk.stop, toggleMic: talk.toggleMic }}
          state={state}
          label="Tell Pika"
          placeholder="Tell me what is going on"
          limit={LIMITS.message}
        />
      </div>
    </div>
  )
}
