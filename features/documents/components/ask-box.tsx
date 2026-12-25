"use client"

import { useRef, useState, type KeyboardEvent } from "react"
import { ArrowUpIcon, SquareIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Phase } from "@/features/pika/client/session"
import { Orb } from "@/features/pika/components/orb"
import type { TalkState } from "../client/talk"
import { QUESTION } from "../types"

const DOING: Record<Phase, string> = {
  idle: "",
  connecting: "",
  opening: "Turning on the microphone. Allow it if your browser asks.",
  listening: "Listening. I'll answer when you pause.",
  hearing: "Working out what you said…",
  thinking: "",
  speaking: "Speaking…",
}

/** The end of a long sentence: what was said just now. */
const tailOf = (words: string) =>
  words.length > 90 ? `…${words.slice(-88)}` : words

/** Where a question is typed, or asked by pressing the orb. */
export function AskBox({
  talk,
  state,
  placeholder,
  label = "Your question",
  limit = QUESTION,
}: {
  talk: {
    ask: (text: string) => unknown
    stop: () => void
    toggleMic: () => void
  }
  state: Pick<TalkState, "phase" | "heard">
  placeholder: string
  label?: string
  /** The most characters there can be. */
  limit?: number
}) {
  const [text, setText] = useState("")
  const field = useRef<HTMLTextAreaElement>(null)
  const { phase, heard } = state
  const busy = phase !== "idle"
  const hears =
    phase === "listening" || phase === "opening" || phase === "hearing"

  const send = () => {
    if (!text.trim()) return
    void talk.ask(text)
    setText("")
  }
  const typed = (event: KeyboardEvent) => {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return
    event.preventDefault()
    send()
  }
  const doing = tailOf(heard) || DOING[phase]

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
      className="rounded-2xl border bg-popover p-2 shadow-lg shadow-black/5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
    >
      {doing && (
        <p
          role="status"
          className="truncate px-2 pt-0.5 pb-1.5 text-xs text-muted-foreground"
        >
          {doing}
        </p>
      )}
      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={talk.toggleMic}
          aria-label={
            phase === "listening"
              ? "Stop listening and use what I said"
              : hears
                ? "Stop listening"
                : "Ask by talking"
          }
          title={hears ? undefined : "Ask by talking"}
          className="shrink-0 rounded-full p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Orb phase={phase} className="size-8" />
        </button>
        <textarea
          ref={field}
          value={text}
          rows={1}
          maxLength={limit}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={typed}
          aria-label={label}
          placeholder={placeholder}
          className="field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base leading-6 outline-none placeholder:text-muted-foreground sm:text-sm"
        />
        {busy && !text.trim() ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={talk.stop}
            aria-label="Stop"
            title="Stop"
          >
            <SquareIcon className="size-3.5 fill-current" />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            disabled={!text.trim()}
            aria-label="Send"
          >
            <ArrowUpIcon />
          </Button>
        )}
      </div>
    </form>
  )
}
