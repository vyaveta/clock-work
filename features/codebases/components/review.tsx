"use client"

import { useId, useMemo, useState } from "react"
import { ChevronDownIcon, ShieldCheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import type { Draft, LeftOut, Ready } from "../client/gather"
import { counted, filesText } from "../lib/say"
import { PACKED, REASONS, type Reason } from "../lib/skip"
import { changesOf, folderFor, foldersOf, type Known } from "../lib/update"

export type Chosen = { name: string; files: Ready[]; gone: string[] }

/** Folders that are shown before there is a button for the others. */
const FOLDERS = 8
const NAMES = 12

/** What stays on the person's computer, and why. */
function LeftOutList({ left }: { left: LeftOut[] }) {
  const byReason = new Map<Reason, string[]>()
  for (const { path, reason } of left)
    byReason.set(reason, [...(byReason.get(reason) ?? []), path])
  return (
    <Collapsible className="group/left rounded-lg border text-sm">
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span>
          <span className="font-medium">What stays out</span>{" "}
          <span className="text-muted-foreground">
            ({left.length}), and why
          </span>
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/left:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <dl className="divide-y border-t">
          {[...byReason].map(([reason, paths]) => (
            <div key={reason} className="px-3 py-2">
              <dt className="text-muted-foreground">{REASONS[reason]}</dt>
              <dd className="mt-0.5 font-mono text-xs break-all">
                {paths.slice(0, NAMES).join(", ")}
                {paths.length > NAMES && ` and ${paths.length - NAMES} more`}
              </dd>
            </div>
          ))}
        </dl>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** The folders of what was chosen, to leave some of them out. */
function Folders({
  folders,
  out,
  known,
  onChange,
}: {
  folders: { folder: string; count: number }[]
  /** Those that were left out by hand. */
  out: Set<string>
  known: Known[] | null
  onChange: (out: Set<string>) => void
}) {
  const id = useId()
  const [all, setAll] = useState(false)
  const shown = all ? folders : folders.slice(0, FOLDERS)
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">What should go in?</legend>
      <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {shown.map(({ folder, count }, index) => (
          <li key={folder} className="flex min-w-0 items-center gap-2">
            <Checkbox
              id={`${id}-${index}`}
              checked={!out.has(folder)}
              onCheckedChange={(on) => {
                const next = new Set(out)
                if (on) next.delete(folder)
                else next.add(folder)
                onChange(next)
              }}
            />
            <Label
              htmlFor={`${id}-${index}`}
              className="min-w-0 flex-1 font-normal"
            >
              <span className="truncate">
                {folder ? (
                  <span className="font-mono text-xs">{folder}</span>
                ) : (
                  "Files beside the folders"
                )}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {filesText(count)}
                {known?.length &&
                folder &&
                !known.some(({ path }) => path.startsWith(folder))
                  ? " · new"
                  : ""}
              </span>
            </Label>
          </li>
        ))}
      </ul>
      {folders.length > shown.length && (
        <button
          type="button"
          className="mt-2 text-sm font-medium text-primary hover:underline"
          onClick={() => setAll(true)}
        >
          Show {folders.length - shown.length} more
        </button>
      )}
    </fieldset>
  )
}

/** What goes into the codebase and what doesn't, before anything is sent. */
export function Review({
  draft,
  known,
  isBusy,
  onReady,
  onCancel,
  onMore,
}: {
  draft: Draft
  /** What is in the codebase already. Null: it is a new one. */
  known: Known[] | null
  isBusy: boolean
  onReady: (chosen: Chosen) => void
  onCancel: () => void
  /** Chooses more files. Null: it was a whole folder. */
  onMore: (() => void) | null
}) {
  const id = useId()
  const [name, setName] = useState(draft.name)
  const [out, setOut] = useState<Set<string>>(new Set())
  const folders = useMemo(() => foldersOf(draft.files), [draft.files])
  const files = useMemo(
    () => draft.files.filter(({ path }) => !out.has(folderFor(path, folders))),
    [draft.files, folders, out]
  )
  const lines = files.reduce((sum, file) => sum + file.lines, 0)
  const changes = useMemo(
    () => known && changesOf(files, known, draft.whole),
    [files, known, draft.whole]
  )
  const isEmpty = !draft.files.length

  if (isEmpty)
    return (
      <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        <div role="alert" className="space-y-1">
          <h2 className="font-medium">There is nothing in there I can read</h2>
          <p className="text-sm text-muted-foreground">
            {draft.left.some(({ reason }) => reason === "packed")
              ? PACKED
              : "I need code or a readme."}
          </p>
        </div>
        {draft.left.length > 0 && <LeftOutList left={draft.left} />}
        <Button variant="outline" onClick={onCancel}>
          Choose something else
        </Button>
      </section>
    )

  const isUnchanged =
    changes &&
    !changes.added.length &&
    !changes.changed.length &&
    !changes.gone.length
  const said = changes
    ? [
        [changes.added.length, "new"],
        [changes.changed.length, "changed"],
        [changes.gone.length, "to take out"],
        [changes.same.length, "the same as before"],
      ].flatMap(([count, word]) => (count ? [`${count} ${word}`] : []))
    : []
  return (
    <form
      className="space-y-5 rounded-xl border bg-card p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault()
        onReady({ name: name.trim(), files, gone: changes?.gone ?? [] })
      }}
    >
      <div>
        <h2 className="font-medium">
          {filesText(files.length)}, {counted(lines, "line")}
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {changes
            ? isUnchanged
              ? "Nothing has changed since the last time."
              : `${said.join(", ")}.`
            : "Making the map is free. An AI only reads something when you ask it to explain."}
        </p>
      </div>
      {!known && (
        <div className="space-y-2">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            required
            className="max-w-sm"
          />
        </div>
      )}
      {folders.length > 1 && (
        <Folders folders={folders} out={out} known={known} onChange={setOut} />
      )}
      {changes && changes.gone.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Not in there any more, so I take them out:{" "}
          <span className="font-mono text-xs break-all text-foreground">
            {changes.gone.slice(0, NAMES).join(", ")}
          </span>
          {changes.gone.length > NAMES &&
            ` and ${changes.gone.length - NAMES} more`}
        </p>
      )}
      {draft.hidden > 0 && (
        <p className="flex gap-2 text-sm text-muted-foreground">
          <ShieldCheckIcon
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-primary"
          />
          {draft.hidden === 1
            ? "I took out something that looks like a password or a key."
            : `I took out ${draft.hidden} things that look like passwords or keys.`}{" "}
          They never leave this computer.
        </p>
      )}
      {draft.left.length > 0 && <LeftOutList left={draft.left} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        {onMore && (
          <Button type="button" variant="outline" onClick={onMore}>
            Add more files
          </Button>
        )}
        <Button
          type="submit"
          disabled={
            isBusy || !files.length || (known ? !!isUnchanged : !name.trim())
          }
        >
          {isBusy && <Spinner />}
          {known ? "Update the map" : "Make the map"}
        </Button>
      </div>
    </form>
  )
}
