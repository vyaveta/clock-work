"use client"

import { useState } from "react"
import Link from "next/link"
import {
  EllipsisVerticalIcon,
  FolderCodeIcon,
  PencilIcon,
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
import { CODEBASES_PAGE } from "@/features/pika/lib/guides"
import type { Upload } from "../client/uploads"
import { useUploads } from "../hooks/use-uploads"
import { filesText } from "../lib/say"
import type { Listed } from "../types"
import { RemoveCodebase } from "./remove-codebase"
import { RenameCodebase } from "./rename-codebase"
import { UploadState } from "./upload-state"

function Row({
  codebase: { id, name, stats, updatedAt },
  upload,
  onAct,
}: {
  codebase: Listed
  upload?: Upload
  onAct: (what: "rename" | "remove") => void
}) {
  return (
    <li className="relative flex items-start gap-3 px-4 py-3 transition-colors has-[a.row:hover]:bg-accent/50">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <FolderCodeIcon aria-hidden className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={`${CODEBASES_PAGE}/${id}`}
          className="row block truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
        >
          {name}
        </Link>
        {upload ? (
          <div className="relative z-10 mt-1 max-w-md">
            <UploadState upload={upload} />
          </div>
        ) : stats ? (
          <>
            {stats.about && (
              <p className="line-clamp-2 text-sm text-muted-foreground">
                {stats.about}
              </p>
            )}
            <p className="mt-0.5 text-xs text-muted-foreground">
              {[filesText(stats.files), stats.languages.join(", ")]
                .filter(Boolean)
                .join(" · ")}
              {" · "}
              <RelativeTime date={updatedAt} />
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Not all of its files have arrived. Open it to go on.
          </p>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative z-10"
            aria-label={`More for ${name}`}
          >
            <EllipsisVerticalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onAct("rename")}>
            <PencilIcon />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => onAct("remove")}
          >
            <TrashIcon />
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

export function CodebaseList({ codebases }: { codebases: Listed[] }) {
  const { all } = useUploads()
  const [acting, setActing] = useState<{
    what: "rename" | "remove"
    codebase: Listed
  } | null>(null)
  const close = () => setActing(null)
  return (
    <>
      <ul className="divide-y rounded-xl border bg-card">
        {codebases.map((codebase) => (
          <Row
            key={codebase.id}
            codebase={codebase}
            upload={all.find(({ id }) => id === codebase.id)}
            onAct={(what) => setActing({ what, codebase })}
          />
        ))}
      </ul>
      {acting?.what === "rename" && (
        <RenameCodebase codebase={acting.codebase} onClose={close} />
      )}
      {acting?.what === "remove" && (
        <RemoveCodebase codebase={acting.codebase} onClose={close} />
      )}
    </>
  )
}
