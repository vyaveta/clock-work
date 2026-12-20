"use client"

import { useState } from "react"
import Link from "next/link"
import { Bot } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AiChoiceFields, PROVIDERS, type AiChoice } from "../use-ai-choice"

/** Which AI does the work: one line, and the three pickers when asked for. `verb` finishes "… by Gemini": "Read" or "Written". */
export function AiBar({ choice, idPrefix, verb }: { choice: AiChoice; idPrefix: string; verb: string }) {
  const [show, setShow] = useState(false)
  // With no usable key the pickers open by themselves, so the way out is in view.
  const open = show || Boolean(choice.modelError)
  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Bot className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{verb} by {PROVIDERS[choice.provider]} · {choice.summary}</span>
        <Button type="button" variant="ghost" size="sm" aria-expanded={open} onClick={() => setShow((value) => !value)}>
          {show ? "Done" : "Change AI"}
        </Button>
      </div>
      {open && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <AiChoiceFields choice={choice} idPrefix={idPrefix} />
        </div>
      )}
      {choice.modelError && (
        <p className="mt-2 text-xs text-destructive">
          <Link href="/credentials/new" className="underline">Add a key</Link>{" "}or pick another one above.
        </p>
      )}
    </div>
  )
}
