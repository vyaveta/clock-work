"use client"

import type { MouseEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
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
import { removeCodebase } from "../client/api"
import { useUploads } from "../hooks/use-uploads"

/** Asks before a codebase goes, and stays open until it is gone. */
export function RemoveCodebase({
  codebase: { id, name },
  onClose,
  onRemoved,
}: {
  codebase: { id: string; name: string }
  onClose: () => void
  onRemoved?: () => void
}) {
  const client = useQueryClient()
  const { drop } = useUploads()
  const remove = useMutation({
    mutationFn: () => {
      drop(id)
      return removeCodebase(id)
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["codebases"] })
      onRemoved?.()
      onClose()
    },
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
          <AlertDialogTitle>Remove {name}?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              {remove.error && (
                <p role="alert" className="text-destructive">
                  {remove.error.message}
                </p>
              )}
              <p>
                Its code, its map, the explanations and what you asked about it
                are deleted from your database. The files on your computer stay.
                This can&apos;t be undone.
              </p>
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
            {remove.isPending ? "Removing…" : "Remove codebase"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
