"use client"

import { useQuery } from "@tanstack/react-query"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { listHashes } from "../client/api"
import { useUploads } from "../hooks/use-uploads"
import { filesText } from "../lib/say"
import { TakeIn } from "./take-in"

type Own = { id: string; name: string }

/** Takes in more files, or a newer version of them. Only what is new or has changed is sent. */
function Update({
  codebase: { id, name },
  title,
  missing,
  onStarted,
}: {
  codebase: Own
  title: string
  /** What its code asks for that isn't there. */
  missing: string[]
  onStarted?: () => void
}) {
  const { start } = useUploads()
  const { data, error, refetch } = useQuery({
    queryKey: ["codebase-hashes", id],
    queryFn: ({ signal }) => listHashes(id, signal),
    // It has to be what is there right now.
    gcTime: 0,
    staleTime: Infinity,
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  if (error)
    return (
      <ErrorState
        compact
        title="I couldn't look up which files are there"
        description={error.message}
        error={error}
        onRetry={() => void refetch()}
        retry
      />
    )
  if (!data)
    return (
      <div role="status">
        <span className="sr-only">Looking up which files are there</span>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    )
  return (
    <TakeIn
      title={title}
      known={data.files}
      missing={missing}
      isBusy={false}
      onReady={({ files, gone }) => {
        void start({ id, name, files, gone })
        onStarted?.()
      }}
    />
  )
}

export function UpdateCode({
  codebase,
  missing,
  onClose,
}: {
  codebase: Own
  missing: string[]
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] grid-cols-1 overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add or update files</DialogTitle>
          <DialogDescription>
            I only take in what is new or has changed. Explanations of the rest
            stay as they are.
          </DialogDescription>
        </DialogHeader>
        <Update
          codebase={codebase}
          title="Drop the folder again, or some more files"
          missing={missing}
          onStarted={onClose}
        />
      </DialogContent>
    </Dialog>
  )
}

/** A codebase whose files haven't all arrived: the upload was stopped, or the page was closed. */
export function GoOn({ codebase }: { codebase: Own }) {
  const { id, name } = codebase
  const { start } = useUploads()
  const { data } = useQuery({
    queryKey: ["codebase-arrived", id],
    queryFn: ({ signal }) => listHashes(id, signal),
    gcTime: 0,
    retry: 1,
    refetchOnWindowFocus: false,
  })
  const count = data?.files.length ?? 0
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="font-medium">Not all of its files have arrived</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Choose the same folder again, and it goes on from where it stopped.
          {count > 0 && ` ${filesText(count)} are there already.`}
        </p>
      </div>
      <Update
        codebase={codebase}
        title="Drop the same folder here"
        missing={[]}
      />
      {count > 0 && (
        <Button
          variant="outline"
          onClick={() => void start({ id, name, files: [], gone: [] })}
        >
          Make the map from what is there
        </Button>
      )}
    </div>
  )
}
