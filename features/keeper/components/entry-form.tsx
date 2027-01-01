"use client"

import { useId, useState } from "react"
import { WandSparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { LIMITS } from "../options"
import { makePassword } from "../lib/crypto"
import { KIND_LABEL, problemOf, SECRET_WORD, type Draft } from "../lib/entry"
import { sameAs } from "../lib/find"
import { useTask, type VaultActions } from "../hooks/use-vault"
import type { Kind, Saved } from "../types"
import { PRIVATE, Problem, SecretInput } from "./fields"

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** What is about to be kept, to look over and change. Nothing is saved before the button is pressed. */
export function EntryForm({
  actions,
  initial,
  was = null,
  written = null,
  others = [],
  shown = false,
  onSaved,
  onCancel,
}: {
  actions: VaultActions
  initial: Draft
  /** The entry that is changed. */
  was?: Saved | null
  /** The name as it was typed, if a typo in it was put right. */
  written?: string | null
  /** Other ways to read the secret in what was typed. */
  others?: string[]
  /** Starts with the secret in sight: it was just typed, and has to be checked. */
  shown?: boolean
  onSaved: (entry: Saved, replaced: boolean) => void
  onCancel: () => void
}) {
  const id = useId()
  const [draft, setDraft] = useState(initial)
  const [more, setMore] = useState(Boolean(was || initial.note || initial.site))
  const { busy, problem, setProblem, run } = useTask()
  const set = (patch: Partial<Draft>) => {
    setProblem("")
    setDraft({ ...draft, ...patch })
  }
  const isNote = draft.kind === "note"
  const [same] = was ? [] : sameAs(actions.entries, draft)
  const readings = [...new Set([initial.secret, ...others])].filter(
    (one) => one && one !== draft.secret
  )

  const save = (over: Saved | null) => {
    const wrong = problemOf(draft)
    if (wrong) return setProblem(wrong)
    void run(async () => {
      // Taking the place of another one, what wasn't typed stays as it was.
      const merged =
        over && !was
          ? {
              ...draft,
              username: draft.username || over.username,
              site: draft.site || over.site,
              note: draft.note || over.note,
            }
          : draft
      onSaved(await actions.save(merged, over), over !== null)
    })
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        save(was ?? same ?? null)
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_9rem]">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            {...PRIVATE}
            id={`${id}-name`}
            value={draft.name}
            maxLength={LIMITS.name}
            placeholder="Goibibo"
            onChange={(event) => set({ name: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-kind`}>Kind</Label>
          <select
            id={`${id}-kind`}
            value={draft.kind}
            onChange={(event) => set({ kind: event.target.value as Kind })}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30 [&>option]:bg-popover"
          >
            {Object.entries(KIND_LABEL).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {written && draft.name !== written && (
        <p className="text-xs text-muted-foreground">
          You wrote “{written}”.{" "}
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={() => set({ name: written })}
          >
            Use that instead
          </button>
        </p>
      )}
      {!isNote && (
        <>
          <div className="space-y-2">
            <SecretInput
              label={capital(SECRET_WORD[draft.kind])}
              shown={shown}
              value={draft.secret}
              maxLength={LIMITS.secret}
              onChange={(event) => set({ secret: event.target.value })}
            />
            {readings.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                Or is it
                {readings.map((reading) => (
                  <button
                    key={reading}
                    type="button"
                    className="max-w-full truncate rounded-md border px-1.5 py-0.5 font-mono text-foreground hover:bg-muted"
                    onClick={() => set({ secret: reading })}
                  >
                    {reading}
                  </button>
                ))}
              </div>
            )}
            {draft.kind === "password" && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="-ml-1 text-muted-foreground"
                onClick={() => set({ secret: makePassword() })}
              >
                <WandSparklesIcon />
                Make a strong one
              </Button>
            )}
          </div>
          {draft.kind !== "secret" && draft.kind !== "pin" && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-user`}>
                {draft.kind === "wifi" ? "Network" : "Username or email"}
              </Label>
              <Input
                {...PRIVATE}
                id={`${id}-user`}
                value={draft.username}
                maxLength={LIMITS.username}
                placeholder="If you like"
                onChange={(event) => set({ username: event.target.value })}
              />
            </div>
          )}
        </>
      )}
      {more || isNote ? (
        <>
          {draft.kind === "password" && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-site`}>Website</Label>
              <Input
                {...PRIVATE}
                id={`${id}-site`}
                value={draft.site}
                maxLength={LIMITS.site}
                placeholder="goibibo.com"
                onChange={(event) => set({ site: event.target.value })}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-note`}>Note</Label>
            <textarea
              {...PRIVATE}
              id={`${id}-note`}
              value={draft.note}
              rows={isNote ? 4 : 2}
              maxLength={LIMITS.note}
              onChange={(event) => set({ note: event.target.value })}
              className="field-sizing-content max-h-60 w-full resize-none rounded-lg border border-input bg-transparent px-3 py-1.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
            />
          </div>
        </>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="-ml-1 text-muted-foreground"
          onClick={() => setMore(true)}
        >
          Add a {draft.kind === "password" ? "website or a note" : "note"}
        </Button>
      )}
      {same && (
        <p className="rounded-lg border bg-muted/50 p-2.5 text-xs">
          You already have {same.name}
          {same.username && ` (${same.username})`}. Replacing it keeps the
          earlier one under “Earlier”.
        </p>
      )}
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy && <Spinner />}
          {was ? "Save changes" : same ? "Replace it" : "Save"}
        </Button>
        {same && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => save(null)}
          >
            Keep both
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
        >
          {was ? "Cancel" : "Don't save"}
        </Button>
      </div>
    </form>
  )
}
