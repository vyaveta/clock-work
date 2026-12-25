"use client"

import { useState } from "react"
import { ArrowUpIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Orb } from "@/features/pika/components/orb"
import { useQuests } from "../hooks/use-quests"
import { LIMITS } from "../options"

/** What can be said with one press, for whoever doesn't know where to begin. */
export const STARTERS = [
  "I want to get my driver's licence",
  "I have a lot of college work to finish",
  "I should apply for jobs, but I keep putting it off",
  "I want to learn something new",
  "My days have no plan at all",
]

export function Starters({ onSay }: { onSay: (text: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {STARTERS.map((text) => (
        <Button
          key={text}
          type="button"
          variant="outline"
          size="sm"
          className="h-auto min-h-8 whitespace-normal"
          onClick={() => onSay(text)}
        >
          {text}
        </Button>
      ))}
    </div>
  )
}

/** Telling Pika what is going on, from anywhere on the page. It goes on in the talk. */
export function TellBox({ large }: { large?: boolean }) {
  const { tell } = useQuests()
  const [text, setText] = useState("")
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex items-center gap-4">
        <Orb className={large ? "size-14 shrink-0" : "size-10 shrink-0"} />
        <div className="min-w-0">
          <h2 className={large ? "text-lg font-medium" : "font-medium"}>
            What is going on in your life?
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Tell me what is on your mind or what you keep putting off, and we
            make quests out of it.
          </p>
        </div>
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (text.trim()) tell(text)
        }}
      >
        <textarea
          value={text}
          rows={large ? 2 : 1}
          maxLength={LIMITS.message}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key !== "Enter" ||
              event.shiftKey ||
              event.nativeEvent.isComposing
            )
              return
            event.preventDefault()
            if (text.trim()) tell(text)
          }}
          aria-label="Tell Pika what is going on"
          placeholder="I start college in two weeks and still have no licence…"
          className="field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base leading-6 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm dark:bg-input/30"
        />
        <Button
          type="submit"
          size="icon"
          disabled={!text.trim()}
          aria-label="Tell Pika"
        >
          <ArrowUpIcon />
        </Button>
      </form>
      {large && <Starters onSay={tell} />}
    </section>
  )
}
