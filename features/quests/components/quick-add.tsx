"use client"

import { useState } from "react"
import { PlusIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { clockHere } from "../lib/clock"
import { useQuests, type Quests } from "../hooks/use-quests"
import { capital } from "../lib/days"
import { emptyDraft } from "../lib/draft"
import { readQuickAdd, whenOf } from "../lib/quick-add"
import { AREAS } from "../options"
import type { Quest } from "../types"

/** Says that something was added. Its first day can be weeks away, so it isn't always in sight. */
export const sayAdded = (
  quest: Quest,
  { today, open }: Pick<Quests, "today" | "open">
) =>
  toast.success(`Added: ${quest.title}`, {
    description: capital(whenOf(quest, today)),
    action: { label: "Look at it", onClick: () => open(quest.id) },
  })

/** Adding one thing in one line. What was understood is shown while it is typed. */
export function QuickAdd() {
  const { store, today, open, write } = useQuests()
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  const draft = text.trim() ? readQuickAdd(text, clockHere()) : null

  const add = async () => {
    if (!draft || saving) return
    setSaving(true)
    const saved = await store.create([draft])
    setSaving(false)
    if (!saved) return
    setText("")
    sayAdded(saved[0], { today, open })
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void add()
      }}
      className="rounded-xl border bg-card p-3"
    >
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={300}
          aria-label="Something to do"
          aria-describedby="quick-add-reads"
          placeholder="Add something: call mom tomorrow 5pm"
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={!draft || saving}>
          {saving ? <Spinner /> : <PlusIcon />}
          Add
        </Button>
      </div>
      <p
        id="quick-add-reads"
        aria-live="polite"
        className="mt-2 min-h-5 px-1 text-xs text-muted-foreground"
      >
        {draft ? (
          <>
            <span className="font-medium text-foreground">{draft.title}</span>
            {` · ${whenOf(draft, today)} · ${AREAS[draft.area].label} `}
            <button
              type="button"
              aria-haspopup="dialog"
              className="font-medium text-primary hover:underline"
              onClick={() => write({ draft, onSaved: () => setText("") })}
            >
              More details
            </button>
          </>
        ) : (
          <>
            Days and times are understood, and “every weekday” as well.{" "}
            <button
              type="button"
              aria-haspopup="dialog"
              className="font-medium text-primary hover:underline"
              onClick={() => write({ draft: emptyDraft() })}
            >
              Or write a whole quest
            </button>
          </>
        )}
      </p>
    </form>
  )
}
