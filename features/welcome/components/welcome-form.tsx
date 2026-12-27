"use client"

import { useActionState, useState } from "react"
import { ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { answerWelcome } from "../actions"
import { FOCUSES, NO_FOCUS, type Focus } from "../lib/focus"
import { FOCUS_ICON } from "./focus-icon"

/** Asks what someone came for. One press answers it, and opens the page that goes with it. */
export function WelcomeForm({ choices }: { choices: Focus[] }) {
  const [problem, answer, isSaving] = useActionState(answerWelcome, null)
  const [pressed, setPressed] = useState<string | null>(null)
  return (
    <form action={answer} className="space-y-4">
      <ul className="grid gap-3">
        {FOCUSES.filter(({ id }) => choices.includes(id)).map(({ id, label, about }) => {
          const Icon = FOCUS_ICON[id]
          const isThis = isSaving && pressed === id
          return (
            <li key={id}>
              <button
                type="submit"
                name="focus"
                value={id}
                disabled={isSaving}
                onClick={() => setPressed(id)}
                className={cn(
                  "group flex w-full items-center gap-4 rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none",
                  isThis ? "border-primary" : isSaving && "opacity-60"
                )}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{label}</span>
                  <span className="block text-sm text-muted-foreground">
                    {about}
                  </span>
                </span>
                {isThis ? (
                  <Spinner className="shrink-0" />
                ) : (
                  <ChevronRightIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  />
                )}
              </button>
            </li>
          )
        })}
      </ul>
      {problem && !isSaving && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-center text-sm text-destructive"
        >
          {problem}
        </p>
      )}
      <Button
        type="submit"
        variant="ghost"
        name="focus"
        value={NO_FOCUS}
        disabled={isSaving}
        onClick={() => setPressed("skip")}
        className="mx-auto flex text-muted-foreground"
      >
        {isSaving && pressed === "skip" && <Spinner />}
        Skip for now
      </Button>
    </form>
  )
}
