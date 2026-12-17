"use client"

import { useState, type FormEvent, type MouseEvent } from "react"
import { Loader2Icon } from "lucide-react"
import { toast } from "sonner"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useCreateFolder, useDeleteFolder, useRenameFolder } from "../hooks/use-assets"
import { MAX_FOLDER_NAME } from "../lib/limits"
import type { Folder } from "../types"

/** Makes a folder, or renames the one given. */
export function FolderDialog({ folder, open, onOpenChange, onSaved }: { folder?: Folder | null; open: boolean; onOpenChange: (open: boolean) => void; onSaved?: (folder: Folder) => void }) {
    const create = useCreateFolder()
    const rename = useRenameFolder()
    const [name, setName] = useState(folder?.name ?? "")
    const [error, setError] = useState("")
    const [wasOpen, setWasOpen] = useState(open)
    const pending = create.isPending || rename.isPending

    // Every time it opens it starts from the folder's name, or empty for a new one.
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setName(folder?.name ?? "")
            setError("")
        }
    }

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!name.trim()) return setError("Give the folder a name.")
        const done = (saved: Folder) => {
            toast.success(folder ? "Folder renamed" : `Folder “${saved.name}” made`)
            onOpenChange(false)
            onSaved?.(saved)
        }
        const failed = (problem: { message: string }) => setError(problem.message)
        if (folder) rename.mutate({ id: folder.id, name }, { onSuccess: done, onError: failed })
        else create.mutate({ name }, { onSuccess: done, onError: failed })
    }

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next) }}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} noValidate className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>{folder ? "Rename folder" : "New folder"}</DialogTitle>
                        <DialogDescription>Folders keep pictures, videos and documents together. An Assets step can pick from one folder.</DialogDescription>
                    </DialogHeader>
                    <Field data-invalid={!!error}>
                        <FieldLabel htmlFor="folder-name">Name</FieldLabel>
                        <Input
                            id="folder-name"
                            value={name}
                            maxLength={MAX_FOLDER_NAME}
                            autoFocus
                            autoComplete="off"
                            placeholder="Summer campaign"
                            aria-invalid={!!error}
                            onChange={(event) => { setName(event.target.value); setError("") }}
                        />
                        {error && <FieldError errors={[{ message: error }]} />}
                    </Field>
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit" disabled={pending}>{pending ? <><Loader2Icon className="animate-spin" />Saving…</> : folder ? "Rename" : "Make folder"}</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

/** Asks before deleting a folder, and says that what is in it stays. */
export function DeleteFolderDialog({ folder, count, open, onOpenChange, onDeleted }: { folder: Folder; count: number; open: boolean; onOpenChange: (open: boolean) => void; onDeleted?: () => void }) {
    const remove = useDeleteFolder()

    const confirm = (event: MouseEvent) => {
        event.preventDefault()
        remove.mutate({ id: folder.id }, {
            onSuccess: () => {
                toast.success(`Folder “${folder.name}” deleted`)
                onOpenChange(false)
                onDeleted?.()
            },
        })
    }

    return (
        <AlertDialog open={open} onOpenChange={(next) => { if (!remove.isPending) onOpenChange(next) }}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete the folder “{folder.name}”?</AlertDialogTitle>
                    <AlertDialogDescription>
                        {count > 0
                            ? <>The {count === 1 ? "1 file" : `${count} files`} in it {count === 1 ? "is" : "are"} not deleted: {count === 1 ? "it" : "they"} stay in your assets, without a folder. </>
                            : <>It is empty. </>}
                        An Assets step set to pick from this folder will fail until you choose another.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={confirm} disabled={remove.isPending}>
                        {remove.isPending ? <><Loader2Icon className="animate-spin" />Deleting…</> : "Delete folder"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
