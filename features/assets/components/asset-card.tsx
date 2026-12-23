"use client"

import { useState } from "react"
import { CheckCircle2Icon, CircleDashedIcon, DownloadIcon, EllipsisIcon, EyeIcon, FolderIcon, FolderInputIcon, PencilIcon, PlayIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useMoveAssets, useSetAssetUsed } from "../hooks/use-assets"
import { describeAsset, formatDuration } from "../lib/format"
import { assetSrc } from "../lib/urls"
import type { Asset, Folder } from "../types"
import { DeleteAssetDialog } from "./delete-asset-dialog"
import { EditAssetDialog } from "./edit-asset-dialog"
import { InstagramBadge, UsedBadge } from "./asset-badges"
import { AssetThumb } from "./asset-thumb"
import { PreviewAssetDialog } from "./preview-asset-dialog"

export function AssetCard({ asset, folders, showFolder = false }: { asset: Asset; folders: Folder[]; /** Names the folder on the card: for a list that is not of one folder. */ showFolder?: boolean }) {
    const setUsed = useSetAssetUsed()
    const move = useMoveAssets()
    const [editing, setEditing] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [previewing, setPreviewing] = useState(false)
    const used = asset.usedCount > 0
    const folder = showFolder && asset.folderId ? folders.find((candidate) => candidate.id === asset.folderId) : undefined

    return (
        <article className="@container flex h-full flex-col overflow-hidden rounded-xl border bg-card">
            <div className="relative">
                <button type="button" aria-haspopup="dialog" onClick={() => setPreviewing(true)} className="group/thumb relative block w-full cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <AssetThumb asset={asset} alt={asset.caption || asset.name} className="aspect-square w-full" />
                    {asset.kind === "video" && (
                        <>
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="flex size-10 items-center justify-center rounded-full bg-black/55 text-white shadow-sm transition-transform group-hover/thumb:scale-105"><PlayIcon className="size-5 fill-current" /></span>
                            </span>
                            {asset.durationSeconds !== null && (
                                <span className="pointer-events-none absolute right-2 bottom-2 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums">{formatDuration(asset.durationSeconds)}</span>
                            )}
                        </>
                    )}
                    <span className="sr-only">Preview {asset.name}</span>
                </button>
                <div className="pointer-events-none absolute inset-x-2 top-2 flex items-start justify-between gap-2">
                    <span className="pointer-events-auto min-w-0"><UsedBadge asset={asset} /></span>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="secondary" size="icon-xs" className="pointer-events-auto shrink-0 shadow-sm"><EllipsisIcon /><span className="sr-only">Actions for {asset.name}</span></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-52">
                            <DropdownMenuItem onSelect={() => setPreviewing(true)}><EyeIcon />{asset.kind === "document" ? "Details" : "Preview"}</DropdownMenuItem>
                            <DropdownMenuItem asChild><a href={assetSrc(asset.id)} download><DownloadIcon />Download</a></DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setEditing(true)}><PencilIcon />Edit name, caption and folder</DropdownMenuItem>
                            {folders.length > 0 && (
                                <DropdownMenuSub>
                                    <DropdownMenuSubTrigger><FolderInputIcon />Move to folder</DropdownMenuSubTrigger>
                                    <DropdownMenuSubContent className="max-h-72 min-w-44 overflow-y-auto">
                                        <DropdownMenuItem disabled={asset.folderId === null || move.isPending} onSelect={() => move.mutate({ ids: [asset.id], folderId: null })}>No folder</DropdownMenuItem>
                                        {folders.map((candidate) => (
                                            <DropdownMenuItem key={candidate.id} disabled={asset.folderId === candidate.id || move.isPending} onSelect={() => move.mutate({ ids: [asset.id], folderId: candidate.id })}>
                                                <span className="truncate">{candidate.name}</span>
                                            </DropdownMenuItem>
                                        ))}
                                    </DropdownMenuSubContent>
                                </DropdownMenuSub>
                            )}
                            <DropdownMenuItem disabled={setUsed.isPending} onSelect={() => setUsed.mutate({ id: asset.id, used: !used })}>
                                {used ? <><CircleDashedIcon />Mark as not used</> : <><CheckCircle2Icon />Mark as used</>}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}><Trash2Icon />Delete</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
            <div className="flex flex-1 flex-col gap-1.5 p-3">
                <h3 className="truncate text-sm font-medium" title={asset.name}>{asset.name}</h3>
                {asset.caption
                    ? <p className="line-clamp-2 text-xs break-words text-muted-foreground">{asset.caption}</p>
                    : asset.kind !== "document" && <p className="text-xs text-muted-foreground/70 italic">No caption</p>}
                <p className="mt-auto pt-1 text-[11px] text-muted-foreground">{describeAsset(asset)}</p>
                {folder && <p className="flex items-center gap-1 text-[11px] text-muted-foreground"><FolderIcon className="size-3 shrink-0" /><span className="truncate" title={folder.name}>{folder.name}</span></p>}
                {asset.kind !== "document" && <div><InstagramBadge asset={asset} /></div>}
            </div>
            <EditAssetDialog asset={asset} folders={folders} open={editing} onOpenChange={setEditing} />
            <DeleteAssetDialog asset={asset} open={deleting} onOpenChange={setDeleting} />
            {previewing && <PreviewAssetDialog asset={asset} open onOpenChange={setPreviewing} />}
        </article>
    )
}
