"use client"

import type { MouseEvent } from "react"
import { Loader2Icon } from "lucide-react"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useRemoveAsset } from "../hooks/use-assets"
import type { Asset } from "../types"

/** Asks before deleting, and stays open, showing progress, until the asset is gone. */
export function DeleteAssetDialog({ asset, open, onOpenChange }: { asset: Asset; open: boolean; onOpenChange: (open: boolean) => void }) {
    const remove = useRemoveAsset()

    const confirm = (event: MouseEvent) => {
        event.preventDefault()
        remove.mutate({ id: asset.id }, { onSuccess: () => onOpenChange(false) })
    }

    return (
        <AlertDialog open={open} onOpenChange={(next) => { if (!remove.isPending) onOpenChange(next) }}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete {asset.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                        It is erased from your assets. An Assets step set to this exact one will fail until you choose another.
                        Posts already published are not affected. This cannot be undone.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={confirm} disabled={remove.isPending}>
                        {remove.isPending ? <><Loader2Icon className="animate-spin" />Deleting…</> : `Delete ${asset.kind === "image" ? "picture" : asset.kind}`}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
