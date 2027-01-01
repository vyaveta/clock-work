"use client"

import { useEffect, useState } from "react"
import {
  CopyIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  LockKeyholeIcon,
  PencilIcon,
  StickyNoteIcon,
  Trash2Icon,
  WifiIcon,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { KIND_LABEL, SECRET_WORD } from "../lib/entry"
import { SHOWN_MS } from "../options"
import { useTask, type VaultActions } from "../hooks/use-vault"
import type { Kind, Saved } from "../types"
import { EntryForm } from "./entry-form"
import { copyText, Problem } from "./fields"

export const KIND_ICON: Record<Kind, LucideIcon> = {
  password: KeyRoundIcon,
  pin: LockKeyholeIcon,
  wifi: WifiIcon,
  secret: LockKeyholeIcon,
  note: StickyNoteIcon,
}

/** Only addresses of websites become links. */
function linkOf(site: string) {
  try {
    const url = new URL(
      /^[a-z][a-z\d+.-]*:/i.test(site) ? site : `https://${site}`
    )
    return /^https?:$/.test(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

/** A secret under dots, that hides itself again after a while. */
function Covered({ secret, what }: { secret: string; what: string }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!shown) return
    const timer = setTimeout(() => setShown(false), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [shown])
  return (
    <div className="flex items-center gap-1 rounded-lg border bg-muted/40 py-1 pr-1 pl-3">
      <span className="min-w-0 flex-1 font-mono text-sm break-all whitespace-pre-wrap">
        {shown ? secret : <span aria-label="Hidden">••••••••••</span>}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={shown ? `Hide the ${what}` : `Show the ${what}`}
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        {shown ? <EyeOffIcon /> : <EyeIcon />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Copy the ${what}`}
        onClick={() =>
          void copyText(secret, what.charAt(0).toUpperCase() + what.slice(1))
        }
      >
        <CopyIcon />
      </Button>
    </div>
  )
}

/** One thing that is kept, with everything that can be done with it. */
export function EntryCard({
  entry,
  actions,
  deleting: startsDeleting = false,
}: {
  entry: Saved
  actions: VaultActions
  /** Opens with the question whether to delete it. */
  deleting?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(startsDeleting)
  const { busy, problem, run } = useTask()
  const { kind, name, username, secret, site, note, before } = entry
  const Icon = KIND_ICON[kind]
  const link = site && linkOf(site)
  if (editing)
    return (
      <EntryForm
        actions={actions}
        initial={entry}
        was={entry}
        onSaved={() => setEditing(false)}
        onCancel={() => setEditing(false)}
      />
    )
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
          <Icon aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-xs text-muted-foreground">{KIND_LABEL[kind]}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Edit"
          onClick={() => setEditing(true)}
        >
          <PencilIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Delete"
          onClick={() => setDeleting(true)}
        >
          <Trash2Icon />
        </Button>
      </div>
      {deleting ? (
        <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
          <p className="text-sm">Delete {name} for good?</p>
          <Problem>{problem}</Problem>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={() => void run(() => actions.remove(entry))}
            >
              {busy && <Spinner />}
              Delete
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setDeleting(false)}
            >
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <>
          {username && (
            <div className="flex items-center gap-1 rounded-lg border py-1 pr-1 pl-3">
              <span className="min-w-0 flex-1 text-sm break-all">
                {username}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={
                  kind === "wifi" ? "Copy the network" : "Copy the username"
                }
                onClick={() =>
                  void copyText(
                    username,
                    kind === "wifi" ? "Network" : "Username"
                  )
                }
              >
                <CopyIcon />
              </Button>
            </div>
          )}
          {secret && <Covered secret={secret} what={SECRET_WORD[kind]} />}
          {note &&
            (kind === "note" ? (
              <Covered secret={note} what="note" />
            ) : (
              <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">
                {note}
              </p>
            ))}
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary hover:underline"
            >
              <span className="truncate">{site}</span>
              <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
            </a>
          )}
          {before.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-xs text-muted-foreground">
                Earlier ({before.length})
              </summary>
              <ul className="mt-2 space-y-2">
                {before.map(({ secret: old, until }, at) => (
                  <li key={`${until}-${at}`} className="space-y-1">
                    <p className="text-xs text-muted-foreground">
                      Until {new Date(until).toLocaleDateString()}
                    </p>
                    <Covered secret={old} what="earlier one" />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  )
}
