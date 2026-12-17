"use client"

import { useState, type FormEvent } from "react"
import { Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useUpdateAsset } from "../hooks/use-assets"
import { MAX_CAPTION, MAX_NAME, withCommas } from "../lib/limits"
import type { Asset, Folder } from "../types"
import { AssetThumb } from "./asset-thumb"

const NO_FOLDER = "none"

/** Renames an asset, edits the caption that goes with it, and moves it to a folder. */
export function EditAssetDialog({ asset, folders, open, onOpenChange }: { asset: Asset; folders: Folder[]; open: boolean; onOpenChange: (open: boolean) => void }) {
    const update = useUpdateAsset()
    const [name, setName] = useState(asset.name)
    const [caption, setCaption] = useState(asset.caption)
    const [folderId, setFolderId] = useState(asset.folderId ?? NO_FOLDER)
    const [error, setError] = useState("")
    const [wasOpen, setWasOpen] = useState(open)

    // Every time it opens it shows what is saved, not what was typed and cancelled before.
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setName(asset.name)
            setCaption(asset.caption)
            setFolderId(asset.folderId ?? NO_FOLDER)
            setError("")
        }
    }

    const noun = asset.kind === "image" ? "picture" : asset.kind

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!name.trim()) return setError(`Give the ${noun} a name.`)
        update.mutate(
            { id: asset.id, name, caption, folderId: folderId === NO_FOLDER ? null : folderId },
            { onSuccess: () => onOpenChange(false) },
        )
    }

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!update.isPending) onOpenChange(next) }}>
            <DialogContent>
                <form onSubmit={submit} noValidate className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Edit {noun}</DialogTitle>
                        <DialogDescription>The name is only for you. The caption can go into a post.</DialogDescription>
                    </DialogHeader>
                    <AssetThumb asset={asset} className="mx-auto h-40 max-w-full rounded-lg" size="thumb" alt={asset.name} />
                    <Field data-invalid={!!error}>
                        <FieldLabel htmlFor="asset-name">Name</FieldLabel>
                        <Input id="asset-name" value={name} maxLength={MAX_NAME} aria-invalid={!!error} onChange={(event) => { setName(event.target.value); setError("") }} />
                        {error && <FieldError errors={[{ message: error }]} />}
                    </Field>
                    <Field>
                        <FieldLabel htmlFor="asset-folder">Folder</FieldLabel>
                        <Select value={folderId} onValueChange={setFolderId}>
                            <SelectTrigger id="asset-folder" className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={NO_FOLDER}>No folder</SelectItem>
                                {folders.map((folder) => <SelectItem key={folder.id} value={folder.id}>{folder.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </Field>
                    <Field>
                        <FieldLabel htmlFor="asset-caption">Caption <span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
                        <Textarea id="asset-caption" value={caption} rows={4} maxLength={MAX_CAPTION} placeholder="Sunrise over the harbour. #photography" onChange={(event) => setCaption(event.target.value)} />
                        <FieldDescription>
                            An Assets step hands it to later steps, for example as {"{{image.caption}}"}, so it can be a post&apos;s caption. {withCommas(caption.length)} of {withCommas(MAX_CAPTION)} characters.
                        </FieldDescription>
                    </Field>
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={update.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit" disabled={update.isPending}>{update.isPending ? <><Loader2Icon className="animate-spin" />Saving…</> : "Save"}</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
