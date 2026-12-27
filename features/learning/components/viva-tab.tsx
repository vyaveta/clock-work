"use client"

import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import Link from "next/link"
import { useMutation } from "@tanstack/react-query"
import {
  ArrowUpIcon,
  CheckIcon,
  KeyboardIcon,
  MicIcon,
  MicOffIcon,
  NotebookPenIcon,
  PhoneIcon,
  PhoneOffIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Orb } from "@/features/pika/components/orb"
import type { Phase } from "@/features/pika/client/session"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { canMark } from "../lib/viva"
import { VIVA } from "../options"
import type { LearningPlan, Topic, VivaReport } from "../types"
import { InlineText } from "./markdown"
import { saving, type Keep } from "./use-plan"
import { useViva } from "./use-viva"
import { passed, VivaResult } from "./viva-report"
import type { VivaState } from "./viva-session"

type Call = ReturnType<typeof useViva>

/** A one-on-one call: Pika asks about the topic, the person answers aloud, and gets a report marked out of 10. */
export function VivaTab({
  plan,
  topic,
  reports,
  loading,
  active,
  today,
  keep,
  onNotes,
}: {
  plan: LearningPlan
  topic: Topic
  /** Earlier reports, oldest first. */
  reports: VivaReport[]
  loading: boolean
  /** This tab is the one being looked at. */
  active: boolean
  today: string
  keep: Keep
  /** Opens the topic's notes, where the reports are. */
  onNotes: () => void
}) {
  const trpc = useTRPC()
  const call = useViva(plan.id, topic.id, today, keep, active)
  const { viva, state } = call
  const setStatus = useMutation(
    trpc.learning.setStatus.mutationOptions(saving(keep, "Could not save that"))
  )

  if (loading) return <Skeleton className="h-64 w-full" />

  const { report } = state
  if (report)
    return (
      <div className="space-y-4">
        <VivaResult report={report} />
        <p className="text-xs text-muted-foreground">
          Saved in this topic&apos;s notes.
        </p>
        <div className="flex flex-wrap gap-2">
          {passed(report) && topic.status !== "done" && today && (
            <Button
              size="sm"
              onClick={() =>
                setStatus.mutate({
                  planId: plan.id,
                  topicId: topic.id,
                  status: "done",
                  today,
                })
              }
            >
              <CheckIcon />
              Mark as done
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={onNotes}>
            <NotebookPenIcon />
            Open notes
          </Button>
          <Button size="sm" variant="ghost" onClick={viva.leave}>
            Close
          </Button>
        </div>
      </div>
    )

  if (state.stage === "lobby")
    return (
      <Lobby
        call={call}
        done={topic.status === "done"}
        last={reports.at(-1)}
        ready={Boolean(today)}
        onNotes={onNotes}
      />
    )
  return <Room call={call} />
}

function Lobby({
  call: { viva, state, loading, liveOn, voiceName, canHear },
  done,
  last,
  ready,
  onNotes,
}: {
  call: Call
  /** They have finished the topic. */
  done: boolean
  last?: VivaReport
  ready: boolean
  onNotes: () => void
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed p-8 text-center">
      <Orb className="size-20" />
      <div className="max-w-sm space-y-2 text-sm text-muted-foreground">
        <p>
          {/* One text: a line break after a number in it would swallow the space. */}
          {`${done ? "You finished this topic, so let's talk about it." : "This is best once you have finished the topic."} I'll call you and ask ${VIVA.questions} questions, and you answer aloud. Afterwards you get a mark out of 10, with your mistakes and what to improve.`}
        </p>
        {!loading && (
          <p className="text-xs">
            {voiceName ? `My voice: ${voiceName}. ` : ""}
            {!liveOn &&
              "Turn on the live conversation in my settings for my live voice. "}
            {!canHear && "Nothing is set up to hear you yet. "}
            <Link
              href="/pika"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Pika&apos;s settings
            </Link>
          </p>
        )}
      </div>
      {state.trouble && (
        <p role="alert" className="text-sm">
          {state.trouble}
        </p>
      )}
      <Button
        data-pika="ask"
        size="lg"
        onClick={viva.start}
        disabled={loading || !ready}
      >
        <PhoneIcon />
        Start the call
      </Button>
      {last && (
        <Button variant="ghost" size="sm" onClick={onNotes}>
          <NotebookPenIcon />
          {`Last time: ${last.score}/10. See your notes`}
        </Button>
      )}
    </div>
  )
}

const DOING: Record<Phase, string> = {
  idle: "",
  connecting: "Calling… Allow the microphone if your browser asks.",
  opening: "Turning on your microphone…",
  listening: "Your turn. Take your time.",
  hearing: "Got it…",
  thinking: "Pika is thinking…",
  speaking: "Pika is speaking",
}

function statusOf({ stage, phase, muted, live }: VivaState) {
  if (stage === "marking") return "Writing your report…"
  if (stage === "held") return "On hold"
  const waits = phase === "idle" || (live && phase === "listening")
  if (muted && waits) return "Your microphone is off"
  return DOING[phase]
}

/** The call itself: the two of them, what was said, and the buttons. */
function Room({ call: { viva, state, note, liveOn } }: { call: Call }) {
  const { stage, phase, muted, said, heard, trouble, over, live } = state
  const [typing, setTyping] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const inCall = stage === "call"
  const yours = inCall && phase === "listening" && !muted

  // The newest words are in view, as captions are.
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [said, heard])

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Tile name="Pika" on={inCall && phase === "speaking"}>
          <Orb
            phase={stage === "marking" ? "thinking" : phase}
            className="size-16 sm:size-20"
          />
        </Tile>
        <Tile name="You" on={yours}>
          <span className="flex size-16 items-center justify-center rounded-full bg-primary/12 text-primary sm:size-20">
            {muted || !inCall ? (
              <MicOffIcon aria-hidden className="size-8 opacity-60" />
            ) : (
              <MicIcon aria-hidden className="size-8" />
            )}
          </span>
        </Tile>
      </div>

      <div className="flex items-center justify-between gap-3 text-sm">
        <p role="status" className="flex items-center gap-2">
          {stage === "marking" && <Spinner />}
          {statusOf(state)}
        </p>
        <Clock from={state.from} spent={state.spent} />
      </div>

      {(said.length > 0 || heard) && (
        <div
          ref={log}
          role="log"
          aria-label="Captions"
          tabIndex={0}
          className="max-h-56 space-y-2 overflow-y-auto rounded-xl bg-muted/40 p-3 text-sm"
        >
          {said.map(({ who, text }, index) => (
            <p key={index} className="break-words whitespace-pre-wrap">
              <span
                className={cn(
                  "font-medium",
                  who === "pika" ? "text-primary" : "text-muted-foreground"
                )}
              >
                {who === "pika" ? "Pika: " : "You: "}
              </span>
              <InlineText text={text} />
            </p>
          ))}
          {heard && <p className="text-muted-foreground">You: {heard}</p>}
        </div>
      )}

      {(trouble || (inCall && note)) && (
        <p role="alert" className="text-center text-sm">
          {trouble || note}
        </p>
      )}

      {stage === "held" && (
        <div className="flex flex-wrap justify-center gap-2">
          {!over && (
            <Button data-pika="ask" onClick={() => viva.resume()}>
              <PhoneIcon />
              Continue the call
            </Button>
          )}
          {!over && live && liveOn && trouble && (
            <Button
              data-pika="ask"
              variant="outline"
              onClick={() => viva.resume(true)}
            >
              Continue without live
            </Button>
          )}
          {canMark(said) && (
            <Button
              data-pika="ask"
              variant={over ? "default" : "outline"}
              onClick={viva.finish}
            >
              {over ? "Try again" : "End and score"}
            </Button>
          )}
          <Button variant="ghost" onClick={viva.leave}>
            Leave without a score
          </Button>
        </div>
      )}

      {inCall && (
        <>
          {typing && <Typing onSend={viva.say} />}
          <div className="flex items-center justify-center gap-3">
            <Button
              variant={muted ? "secondary" : "outline"}
              size="icon-lg"
              className="rounded-full"
              aria-pressed={muted}
              aria-label={muted ? "Turn on your microphone" : "Mute yourself"}
              title={muted ? "Turn on your microphone" : "Mute yourself"}
              onClick={() => viva.mute(!muted)}
            >
              {muted ? <MicOffIcon /> : <MicIcon />}
            </Button>
            <Button
              variant={typing ? "secondary" : "outline"}
              size="icon-lg"
              className="rounded-full"
              aria-pressed={typing}
              aria-label="Type an equation or a symbol"
              title="Type an equation or a symbol"
              onClick={() => setTyping(!typing)}
            >
              <KeyboardIcon />
            </Button>
            <Button
              data-pika="ask"
              variant="destructive"
              size="lg"
              className="rounded-full"
              onClick={viva.finish}
            >
              <PhoneOffIcon />
              End call
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

function Tile({
  name,
  on,
  children,
}: {
  name: string
  /** They are the one who talks. */
  on: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "relative flex aspect-video items-center justify-center rounded-2xl border bg-muted/40 transition-shadow",
        on && "border-primary/60 ring-3 ring-primary/25"
      )}
    >
      {children}
      <span className="absolute bottom-2 left-3 text-xs font-medium">
        {name}
      </span>
    </div>
  )
}

/** How long the call has been going on. */
function Clock({ from, spent }: { from: number | null; spent: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (from === null) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [from])
  const seconds = Math.max(
    0,
    Math.floor((from === null ? spent : now - from) / 1000)
  )
  return (
    <span className="text-xs text-muted-foreground tabular-nums">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  )
}

const SYMBOLS = [..."√²³π×÷±≤≥≠∞∫Σθ→"]

/** For what is hard to say aloud. */
function Typing({ onSend }: { onSend: (text: string) => boolean }) {
  const [text, setText] = useState("")
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => field.current?.focus(), [])

  const send = () => {
    if (onSend(text)) setText("")
  }
  const insert = (symbol: string) => {
    const at = field.current
    const start = at?.selectionStart ?? text.length
    setText(
      text.slice(0, start) + symbol + text.slice(at?.selectionEnd ?? start)
    )
    requestAnimationFrame(() => {
      at?.focus()
      at?.setSelectionRange(start + 1, start + 1)
    })
  }
  const pressed = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey) return
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    send()
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-center gap-1">
        {SYMBOLS.map((symbol) => (
          <Button
            key={symbol}
            variant="ghost"
            size="icon-sm"
            aria-label={`Insert ${symbol}`}
            onClick={() => insert(symbol)}
          >
            {symbol}
          </Button>
        ))}
      </div>
      <div className="flex items-end gap-2 rounded-xl border border-input bg-background px-3 py-2 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <textarea
          ref={field}
          value={text}
          rows={1}
          maxLength={VIVA.answer}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={pressed}
          aria-label="Type an equation or a symbol"
          placeholder="An equation or a symbol. Enter sends it."
          className="field-sizing-content max-h-28 min-h-6 min-w-0 flex-1 resize-none bg-transparent text-base leading-6 outline-none placeholder:text-muted-foreground sm:text-sm"
        />
        <Button
          size="icon-xs"
          aria-label="Send"
          disabled={!text.trim()}
          onClick={send}
        >
          <ArrowUpIcon />
        </Button>
      </div>
    </div>
  )
}
