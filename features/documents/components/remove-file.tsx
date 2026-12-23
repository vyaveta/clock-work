"use client"

import { useState, type MouseEvent } from "react"
import { useMutation } from "@tanstack/react-query"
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
import { Spinner } from "@/components/ui/spinner"
import { removeFile } from "../client/api"
import { forgetEmbedding } from "../client/embedding"

/** Asks before a file goes, and stays open until it is gone. */
export function RemoveFile({
  file,
  onClose,
  onRemoved,
}: {
  file: { id: string; name: string; connected: boolean }
  onClose: () => void
  onRemoved: () => void
}) {
  // Its database can't be reached, so all that can be done is to take it off the list.
  const [anyway, setAnyway] = useState(!file.connected)
  const remove = useMutation({
    mutationFn: () => removeFile(file.id, anyway),
    onSuccess: () => {
      forgetEmbedding(file.id)
      onRemoved()
      onClose()
    },
    onError: () => setAnyway(true),
  })
  const confirm = (event: MouseEvent) => {
    event.preventDefault()
    remove.mutate()
  }
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !remove.isPending) onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {file.name}?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              {remove.error ? (
                <>
                  <p className="text-destructive">{remove.error.message}</p>
                  <p>
                    You can take the file off your list anyway. Its text then
                    stays in that database.
                  </p>
                </>
              ) : file.connected ? (
                <p>
                  Its text, and what you and Pika said about it, are deleted
                  from your database. The file on your device stays. This
                  can&apos;t be undone.
                </p>
              ) : (
                <p>
                  Its database isn&apos;t connected any more, so the text in it
                  stays there. The file is only taken off your list.
                </p>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={confirm}
            disabled={remove.isPending}
          >
            {remove.isPending && <Spinner />}
            {remove.isPending
              ? "Removing…"
              : remove.error
                ? "Take it off the list"
                : "Remove file"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
