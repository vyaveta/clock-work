"use client"

import { useState } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Input } from "@/components/ui/input"
import type { LiveState } from "../client/connection"

/** A message or question that a site opens over its page. It waits for the answer, and so does everything on it. */
export function SiteQuestion({
  question: { kind, text, value },
  host,
  onAnswer,
}: {
  question: NonNullable<LiveState["question"]>
  host: string
  onAnswer: (yes: boolean, text: string) => void
}) {
  const [typed, setTyped] = useState(value)
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onAnswer(false, "")
      }}
    >
      <AlertDialogContent data-pika="private">
        <AlertDialogHeader>
          <AlertDialogTitle className="break-all">{host} says</AlertDialogTitle>
          <AlertDialogDescription className="max-h-60 overflow-y-auto break-words whitespace-pre-wrap">
            {text}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {kind === "prompt" && (
          <Input
            autoFocus
            aria-label="Your answer"
            value={typed}
            maxLength={5_000}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing)
                onAnswer(true, typed)
            }}
          />
        )}
        <AlertDialogFooter>
          {kind !== "alert" && <AlertDialogCancel>Cancel</AlertDialogCancel>}
          <AlertDialogAction
            onClick={(event) => {
              // Closing it by itself would also say no.
              event.preventDefault()
              onAnswer(true, typed)
            }}
          >
            OK
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
