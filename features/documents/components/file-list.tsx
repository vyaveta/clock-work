"use client"

import { useState } from "react"
import Link from "next/link"
import {
  EllipsisVerticalIcon,
  FileTextIcon,
  FilesIcon,
  TrashIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { formatCount } from "@/features/executions/limits"
import { FILES_PAGE, newDatabaseFrom } from "@/features/pika/lib/guides"
import { cn } from "@/lib/utils"
import { embedMore } from "../client/api"
import {
  keepEmbedding,
  useEmbeddings,
  type Embedding,
} from "../client/embedding"
import type { FilesOverview } from "../server/service"
import { ALL_FILES } from "../types"
import { RemoveFile } from "./remove-file"

type File = FilesOverview["files"][number]

export const pagesText = (pages: number) =>
  `${formatCount(pages)} page${pages === 1 ? "" : "s"}`

/** How far Pika is with a file it can already be asked about. */
function Learning({ file, live }: { file: File; live?: Embedding }) {
  const { embedded, passages } = live ?? file
  if (embedded >= passages || live?.needsKey) return null
  if (live?.phase === "stopped")
    return (
      <span className="text-foreground">
        You can ask about it already. Finding things by their meaning has to
        wait: {live.problem}{" "}
        <button
          type="button"
          className="relative z-10 font-medium text-primary hover:underline"
          onClick={() => void keepEmbedding(file, embedMore, { again: true })}
        >
          Try again
        </button>
      </span>
    )
  return (
    <span role="status">
      Still learning it: {Math.floor((embedded / passages) * 100)}%. You can ask
      already.
    </span>
  )
}

function Row({
  file,
  live,
  onRemove,
}: {
  file: File
  live?: Embedding
  onRemove: () => void
}) {
  const usable = file.status === "ready" && file.connected
  return (
    <li className="relative flex items-center gap-3 px-4 py-3 transition-colors has-[a.row:hover]:bg-accent/50">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <FileTextIcon aria-hidden className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        {usable ? (
          <Link
            href={`${FILES_PAGE}/${file.id}`}
            className="row block truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
          >
            {file.name}
          </Link>
        ) : (
          <p className="truncate text-sm font-medium">{file.name}</p>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">
          {file.status === "adding" ? (
            file.abandoned ? (
              <span className="text-destructive">
                Not all of it arrived. Remove it, and add it again.
              </span>
            ) : (
              "Being added"
            )
          ) : !file.connected ? (
            <span className="text-destructive">
              Its database isn&apos;t connected any more.{" "}
              <Link
                href={newDatabaseFrom(FILES_PAGE)}
                className="relative z-10 font-medium text-primary hover:underline"
              >
                Connect it again
              </Link>
            </span>
          ) : (
            <>
              {file.kind === "pdf" ? "PDF" : "Word"} · {pagesText(file.pages)}
              {" · added "}
              <RelativeTime date={file.addedAt} />
              {(live ?? file).embedded < file.passages && !live?.needsKey && (
                <> · </>
              )}
              <Learning file={file} live={live} />
            </>
          )}
        </p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative z-10"
            aria-label={`More for ${file.name}`}
          >
            <EllipsisVerticalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" onSelect={onRemove}>
            <TrashIcon />
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

/** Every file, and a way to ask about all of them at once. */
export function FileList({
  files,
  onRemoved,
}: {
  files: File[]
  onRemoved: () => void
}) {
  const embeddings = useEmbeddings()
  const [removing, setRemoving] = useState<File | null>(null)
  const usable = files.filter(
    ({ status, connected }) => status === "ready" && connected
  )
  // Only when nothing is in the way: a question about all files needs all of them.
  const together =
    usable.length > 1 &&
    files.every(({ status, connected }) => status !== "ready" || connected)
  return (
    <>
      <ul className={cn("divide-y overflow-hidden rounded-xl border bg-card")}>
        {together && (
          <li className="relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/50">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <FilesIcon aria-hidden className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <Link
                href={`${FILES_PAGE}/${ALL_FILES}`}
                className="block text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
              >
                All {usable.length} files together
              </Link>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Ask one question about all of them, or have them compared.
              </p>
            </div>
          </li>
        )}
        {files.map((file) => (
          <Row
            key={file.id}
            file={file}
            live={embeddings.get(file.id)}
            onRemove={() => setRemoving(file)}
          />
        ))}
      </ul>
      {removing && (
        <RemoveFile
          file={removing}
          onClose={() => setRemoving(null)}
          onRemoved={onRemoved}
        />
      )}
    </>
  )
}
