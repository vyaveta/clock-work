"use client"

import { useState } from "react"
import { ChevronDownIcon, CopyIcon, PlusIcon, SearchIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { EMPTY, KIND_LABEL, SECRET_WORD } from "../lib/entry"
import { search } from "../lib/find"
import { squeeze } from "../lib/words"
import type { VaultActions } from "../hooks/use-vault"
import { EntryCard, KIND_ICON } from "./entry-card"
import { EntryForm } from "./entry-form"
import { copyText, PRIVATE } from "./fields"

/** Everything in the vault, for who would rather look than ask. */
export function SavedList({ actions }: { actions: VaultActions }) {
  const { entries } = actions
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const plain = squeeze(query)
  const starting = entries.filter(({ name, username }) =>
    squeeze(`${name} ${username}`).includes(plain)
  )
  // With typos only when nothing has the letters themselves.
  const shown = !plain
    ? entries
    : starting.length
      ? starting
      : search(entries, query).map(({ entry }) => entry)

  return (
    <section
      aria-label="Everything in your vault"
      className="overflow-hidden rounded-xl border bg-card"
    >
      <div className="flex gap-2 border-b p-3">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            aria-hidden
            className="absolute top-2.5 left-2.5 size-4 text-muted-foreground"
          />
          <Input
            {...PRIVATE}
            value={query}
            aria-label="Search your vault"
            placeholder="Search"
            className="pl-8"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label="Add something"
          aria-expanded={adding}
          onClick={() => setAdding(!adding)}
        >
          <PlusIcon />
        </Button>
      </div>
      {adding && (
        <div className="border-b bg-muted/30 p-3">
          <EntryForm
            actions={actions}
            initial={EMPTY}
            onSaved={(entry) => {
              setAdding(false)
              setQuery("")
              setOpen(entry.id)
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}
      {shown.length ? (
        <ul className="max-h-[calc(100dvh-20rem)] min-h-40 divide-y overflow-y-auto">
          {shown.map((entry) => {
            const Icon = KIND_ICON[entry.kind]
            const isOpen = open === entry.id
            const main = entry.secret || entry.note
            return (
              <li key={entry.id}>
                <div className="flex items-center gap-1 pr-2 hover:bg-muted/50">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : entry.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 pl-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  >
                    <Icon
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {entry.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {entry.username || KIND_LABEL[entry.kind]}
                      </span>
                    </span>
                    <ChevronDownIcon
                      aria-hidden
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform",
                        isOpen && "rotate-180"
                      )}
                    />
                  </button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => void copyText(main, entry.name)}
                  >
                    <CopyIcon />
                    {/* As text and not as an aria-label: Sentry notes the labels of what is pressed, to time it. */}
                    <span className="sr-only">
                      Copy the {SECRET_WORD[entry.kind]} of {entry.name}
                    </span>
                  </Button>
                </div>
                {isOpen && (
                  <div className="border-t bg-muted/30 p-3">
                    <EntryCard entry={entry} actions={actions} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="p-6 text-center text-sm text-muted-foreground">
          {entries.length
            ? "Nothing here has that name."
            : "Nothing yet. Tell Secret Keeper a password, or press the plus."}
        </p>
      )}
    </section>
  )
}
