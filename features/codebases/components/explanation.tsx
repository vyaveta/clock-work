"use client"

import { useMemo, type ReactNode } from "react"
import Link from "next/link"
import { HistoryIcon, RotateCcwIcon, SparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ConnectAi } from "@/features/documents/components/get-ready"
import { AnswerBar, NoteLine } from "@/features/documents/components/thread"
import { Meter } from "@/features/learning/components/figures"
import { useCodebase } from "../hooks/use-codebase"
import { useWriting } from "../hooks/use-explaining"
import { estimateFor, ROOM } from "../lib/digest"
import { tokensText } from "../lib/say"
import { keyOf, madeOf, type Target } from "../lib/targets"
import type { Level, Note } from "../types"
import { CodeText } from "./code-text"
import { NEW_AI } from "./get-ready"

export const LEVEL_NAME: Record<Level, string> = {
  beginner: "Beginner",
  developer: "Developer",
  interview: "Interview prep",
}

/** What explaining something takes, before it is asked for: "about 4,000 tokens with Gemini". */
function useCost(targets: Target[], lines?: number): string {
  const { graph, speaker } = useCodebase()
  const keys = targets.map(keyOf).join("\n")
  return useMemo(() => {
    if (!speaker) return ""
    const tokens = targets.reduce((sum, target) => {
      const work = target.kind === "overview" ? "overview" : "explain"
      return (
        sum + estimateFor(graph, target, ROOM[speaker.provider][work], lines)
      )
    }, 0)
    return `${tokensText(tokens)} with ${speaker.name}`
    // The targets are new objects every time, and their keys say which they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, speaker?.provider, speaker?.name, keys, lines])
}

/** What stands in place of the button when no AI can be asked. Null: one can. */
function WithoutAi() {
  const { ai } = useCodebase()
  if (ai.kind === "resting")
    return (
      <p className="text-sm text-muted-foreground">
        The AI you use has run out for now.{" "}
        <Link href="/pika" className="font-medium text-primary hover:underline">
          See when it is back, or add another
        </Link>
      </p>
    )
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3 text-sm">
      <p className="min-w-0 flex-1 basis-48 text-muted-foreground">
        {ai.kind === "unused"
          ? `You have a ${ai.name} key. I can explain this with it.`
          : "With an AI, I explain this in plain words. Gemini has a free tier."}
      </p>
      <ConnectAi ai={ai} variant="outline" href={NEW_AI} />
    </div>
  )
}

/** An explanation that is there, that is being written, or that can be asked for. */
export function Explanation({
  target,
  lines,
  ask = "Explain it",
  show,
}: {
  target: Target
  /** How long it is, when that is known. */
  lines?: number
  /** What the button says. */
  ask?: string
  /** Draws a note that is more than a text. */
  show?: (note: Note) => ReactNode
}) {
  const { id, graph, notes, level, setLevel, ai, explaining } = useCodebase()
  const key = keyOf(target)
  const cost = useCost([target], lines)
  const writing = useWriting(id, key, level)
  const own = notes.filter((note) => note.target === key)
  const note = own.find((one) => one.level === level)
  const now = useMemo(
    () => madeOf(graph, target),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph, key]
  )
  const isStale = note !== undefined && note.madeOf !== now

  if (writing && !writing.problem)
    return (
      <div className="space-y-3">
        {writing.notes.map((text, index) => (
          <NoteLine key={index} text={text} />
        ))}
        {writing.text ? (
          <CodeText source={writing.text} />
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {target.kind === "overview"
              ? "Looking at the whole of it. This can take half a minute."
              : writing.by
                ? "Thinking…"
                : "Reading the code…"}
          </p>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => explaining.stop(key)}
        >
          Stop
        </Button>
      </div>
    )

  const problem = writing?.problem && (
    <p role="alert" className="text-sm text-destructive">
      {writing.problem}
    </p>
  )
  const others = own.map((one) => one.level)
  if (!note)
    return (
      <div className="space-y-2">
        {problem}
        {ai.kind === "loading" ? (
          // Its place, so that nothing jumps.
          <Skeleton className="h-9 w-40" />
        ) : ai.kind === "ready" ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button size="sm" onClick={() => explaining.explain(key)}>
              <SparklesIcon />
              {ask}
            </Button>
            <span className="text-xs text-muted-foreground">{cost}</span>
          </div>
        ) : (
          <WithoutAi />
        )}
        {others.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Explained already for{" "}
            {others.map((other, index) => (
              <span key={other}>
                {index > 0 && " and "}
                <button
                  type="button"
                  className="font-medium text-primary hover:underline"
                  onClick={() => setLevel(other)}
                >
                  {LEVEL_NAME[other]}
                </button>
              </span>
            ))}
            .
          </p>
        )}
      </div>
    )

  const { body, by } = note
  return (
    <div className="space-y-3">
      {problem}
      {isStale && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <HistoryIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 basis-40">
            The code has changed since this was written.
          </span>
        </div>
      )}
      {show
        ? show(note)
        : body.kind === "text" && <CodeText source={body.text} />}
      <div className="flex flex-wrap items-center gap-1">
        <AnswerBar
          text={body.kind === "text" ? body.text : body.overview.summary}
          about={by}
          reading={false}
          onRead={null}
        />
        {ai.kind === "ready" && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            title={cost}
            onClick={() => explaining.explain(key)}
          >
            <RotateCcwIcon />
            Explain again
          </Button>
        )}
      </div>
    </div>
  )
}

/** Explains all boxes that are drawn, one after another. */
export function ExplainEach({ targets }: { targets: Target[] }) {
  const { graph, notes, level, ai, explaining } = useCodebase()
  const { round } = explaining
  const left = targets.filter((target) => {
    const key = keyOf(target)
    const note = notes.find((one) => one.target === key && one.level === level)
    return !note || note.madeOf !== madeOf(graph, target)
  })
  const cost = useCost(left)
  if (round?.isRunning)
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-sm">
            Explaining box {Math.min(round.done + 1, round.total)} of{" "}
            {round.total}
          </p>
          <Button size="sm" variant="ghost" onClick={explaining.stopRound}>
            Stop
          </Button>
        </div>
        <Meter
          value={round.done}
          max={round.total}
          label="Boxes explained"
          className="h-1.5"
        />
      </div>
    )
  if (ai.kind !== "ready" || left.length < 2) return null
  return (
    <div className="space-y-2">
      {round?.problem && (
        <p role="alert" className="text-sm text-destructive">
          {round.problem} {round.done} of {round.total} are explained, and the
          rest can wait.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          size="sm"
          variant="outline"
          onClick={() => explaining.explainEach(left.map(keyOf))}
        >
          <SparklesIcon />
          {left.length === targets.length
            ? `Explain all ${left.length} boxes`
            : `Explain the other ${left.length} boxes`}
        </Button>
        <span className="text-xs text-muted-foreground">{cost}</span>
      </div>
    </div>
  )
}
