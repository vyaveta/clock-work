"use client"

import { useId, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { renameCodebase } from "../client/api"
import { codebaseOptions } from "../client/queries"

export function RenameCodebase({
  codebase: { id, name },
  onClose,
}: {
  codebase: { id: string; name: string }
  onClose: () => void
}) {
  const field = useId()
  const client = useQueryClient()
  const [text, setText] = useState(name)
  const rename = useMutation({
    mutationFn: () => renameCodebase(id, text.trim()),
    onSuccess: ({ name }) => {
      client.setQueryData(
        codebaseOptions(id).queryKey,
        (codebase) => codebase && { ...codebase, name }
      )
      void client.invalidateQueries({ queryKey: ["codebases"] })
      onClose()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            rename.mutate()
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename codebase</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={field}>Name</Label>
            <Input
              id={field}
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={120}
            />
            {rename.error && (
              <p role="alert" className="text-sm text-destructive">
                {rename.error.message}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!text.trim() || rename.isPending}>
              {rename.isPending && <Spinner />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
