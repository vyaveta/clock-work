"use client"

import { DownloadIcon, FileTextIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { describeAsset } from "../lib/format"
import { assetSrc } from "../lib/urls"
import type { Asset } from "../types"

/** Shows a picture whole, plays a video, or offers a document to save. Only mounted while open, so nothing loads before. */
export function PreviewAssetDialog({ asset, open, onOpenChange }: { asset: Asset; open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle className="truncate pr-6">{asset.name}</DialogTitle>
                    <DialogDescription>{describeAsset(asset)}</DialogDescription>
                </DialogHeader>
                {asset.kind === "image" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={assetSrc(asset.id)} alt={asset.caption || asset.name} className="mx-auto max-h-[70vh] w-auto max-w-full rounded-lg bg-muted object-contain" />
                )}
                {asset.kind === "video" && (
                    <video
                        src={assetSrc(asset.id)}
                        poster={asset.hasThumb ? assetSrc(asset.id, "thumb") : undefined}
                        controls
                        playsInline
                        preload="metadata"
                        className="mx-auto max-h-[70vh] w-full rounded-lg bg-black"
                    />
                )}
                {asset.kind === "document" && (
                    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-muted/40 px-6 py-10 text-center">
                        <FileTextIcon className="size-10 text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">Documents are saved to your computer and opened in your own app.</p>
                        <Button asChild><a href={assetSrc(asset.id)} download><DownloadIcon />Download</a></Button>
                    </div>
                )}
                {asset.caption && <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">{asset.caption}</p>}
            </DialogContent>
        </Dialog>
    )
}
