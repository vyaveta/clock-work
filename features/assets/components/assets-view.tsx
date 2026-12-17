"use client"

import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react"
import Link from "next/link"
import { FilmIcon, FileTextIcon, FolderPlusIcon, ImagePlusIcon, ImagesIcon, Loader2Icon, PencilIcon, RotateCcwIcon, Trash2Icon, WorkflowIcon } from "lucide-react"
import { toast } from "sonner"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { useAddAssets, useAssets, useResetAssetUsage } from "../hooks/use-assets"
import { ACCEPTED_FILES, ASSET_KINDS, KIND_TITLES, kindOfFile, type AssetKind } from "../lib/kinds"
import { MAX_PER_BATCH, MAX_VIDEO_SECONDS, megabytes } from "../lib/limits"
import { AssetCard } from "./asset-card"
import { FolderBar, type FolderChoice } from "./folder-bar"
import { DeleteFolderDialog, FolderDialog } from "./folder-dialogs"

type KindFilter = "all" | AssetKind

export function AssetsView() {
    const list = useAssets()
    const add = useAddAssets()
    const reset = useResetAssetUsage()
    const input = useRef<HTMLInputElement>(null)
    const [dragging, setDragging] = useState(false)
    const [confirmingReset, setConfirmingReset] = useState(false)
    const [kind, setKind] = useState<KindFilter>("all")
    const [choice, setChoice] = useState<FolderChoice>("all")
    const [makingFolder, setMakingFolder] = useState(false)
    const [renamingFolder, setRenamingFolder] = useState(false)
    const [deletingFolder, setDeletingFolder] = useState(false)

    const assets = useMemo(() => list.data?.assets ?? [], [list.data])
    const folders = useMemo(() => list.data?.folders ?? [], [list.data])
    // A folder that was deleted (here or in another tab) falls back to everything.
    const folderChoice: FolderChoice = choice === "all" || choice === "none" || folders.some((folder) => folder.id === choice) ? choice : "all"
    const selectedFolder = folders.find((folder) => folder.id === folderChoice)

    const inFolder = (folderId: string | null, wanted: FolderChoice) => wanted === "all" || (wanted === "none" ? folderId === null : folderId === wanted)

    const { counts, kindCounts, visible } = useMemo(() => {
        // Each row of choices counts what clicking it would show, with the other row's choice kept.
        const byKind = assets.filter((asset) => kind === "all" || asset.kind === kind)
        const byFolder = assets.filter((asset) => inFolder(asset.folderId, folderChoice))
        const counts: Record<string, number> = { all: byKind.length, none: byKind.filter((asset) => asset.folderId === null).length }
        for (const asset of byKind) if (asset.folderId) counts[asset.folderId] = (counts[asset.folderId] ?? 0) + 1
        const kindCounts: Record<string, number> = { all: byFolder.length }
        for (const asset of byFolder) kindCounts[asset.kind] = (kindCounts[asset.kind] ?? 0) + 1
        return { counts, kindCounts, visible: byKind.filter((asset) => inFolder(asset.folderId, folderChoice)) }
    }, [assets, kind, folderChoice])

    const addFiles = (files: File[]) => {
        const accepted = files.filter((file) => kindOfFile(file))
        if (!accepted.length) return void toast.error("Choose pictures, MP4, MOV or WebM videos, or PDF, Word or text files.")
        if (accepted.length < files.length) toast.info(`${files.length - accepted.length} ${files.length - accepted.length === 1 ? "file was" : "files were"} skipped: it is not a picture, a video or a document.`)
        if (accepted.length > MAX_PER_BATCH) toast.info(`Adding the first ${MAX_PER_BATCH} files. Add the others afterwards.`)
        add.mutate({ files: accepted.slice(0, MAX_PER_BATCH), folderId: selectedFolder?.id ?? null })
    }
    const choose = (event: ChangeEvent<HTMLInputElement>) => {
        addFiles([...(event.target.files ?? [])])
        event.target.value = ""
    }
    const drop = (event: DragEvent) => {
        event.preventDefault()
        setDragging(false)
        if (!add.isPending) addFiles([...event.dataTransfer.files])
    }

    if (list.isPending) {
        return (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading">
                {Array.from({ length: 8 }, (_, key) => <li key={key} className="aspect-[4/5] animate-pulse rounded-xl border bg-card" />)}
            </ul>
        )
    }
    if (list.isError && !list.data) {
        return (
            <div className="rounded-xl border bg-card px-6 py-10 text-center text-sm text-muted-foreground">
                <p>Couldn&apos;t load your assets.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => list.refetch()}>Try again</Button>
            </div>
        )
    }

    const { limits } = list.data
    const bytes = assets.reduce((sum, asset) => sum + asset.sizeBytes, 0)
    const used = assets.filter((asset) => asset.usedCount > 0).length
    const full = assets.length >= limits.assets || bytes >= limits.bytes
    const overall = add.progress ? ((add.progress.index - 1 + add.progress.fraction) / add.progress.total) * 100 : 0

    return (
        <div
            className="relative space-y-5"
            onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true) } }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
            onDrop={drop}
        >
            <input ref={input} type="file" accept={ACCEPTED_FILES} multiple className="sr-only" aria-label="Choose files to add" onChange={choose} />

            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground" aria-live="polite">
                    {assets.length
                        ? <>{assets.length} of {limits.assets} files · {megabytes(bytes)} of {megabytes(limits.bytes)} · {assets.length - used} not used yet</>
                        : <>Room for {limits.assets} files, {megabytes(limits.bytes)} in all.</>}
                </p>
                <div className="flex flex-wrap gap-2">
                    {used > 0 && (
                        <Button variant="outline" size="sm" disabled={reset.isPending} onClick={() => setConfirmingReset(true)}>
                            <RotateCcwIcon />Mark all as not used
                        </Button>
                    )}
                    <Button variant="outline" size="sm" disabled={folders.length >= limits.folders} onClick={() => setMakingFolder(true)}>
                        <FolderPlusIcon />New folder
                    </Button>
                    <Button size="sm" disabled={add.isPending || full} onClick={() => input.current?.click()}>
                        {add.isPending ? <Loader2Icon className="animate-spin" /> : <ImagePlusIcon />}
                        {add.isPending ? "Adding…" : selectedFolder ? `Add to ${selectedFolder.name.length > 18 ? `${selectedFolder.name.slice(0, 17)}…` : selectedFolder.name}` : "Add files"}
                    </Button>
                </div>
            </div>
            {full && <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm">Your assets are full. Delete some files to add more.</p>}

            {add.progress && (
                <div role="status" className="rounded-lg border bg-card px-3 py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate">Adding {add.progress.index} of {add.progress.total}: {add.progress.name}</span>
                        <span className="shrink-0 text-muted-foreground tabular-nums">{Math.round(overall)}%</span>
                    </div>
                    <Progress value={overall} className="mt-2" />
                </div>
            )}

            {assets.length > 0 && (
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div role="radiogroup" aria-label="Type" className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-lg border bg-muted/50 p-0.5">
                            {(["all", ...ASSET_KINDS] as KindFilter[]).map((option) => {
                                const active = option === kind
                                return (
                                    <button
                                        key={option}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        onClick={() => setKind(option)}
                                        className={cn(
                                            "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-sm whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                                            active ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                                        )}
                                    >
                                        {option === "all" ? "All" : KIND_TITLES[option]}
                                        <span className="text-xs tabular-nums opacity-70">{kindCounts[option] ?? 0}</span>
                                    </button>
                                )
                            })}
                        </div>
                        {selectedFolder && (
                            <div className="flex gap-1">
                                <Button variant="ghost" size="sm" onClick={() => setRenamingFolder(true)}><PencilIcon />Rename folder</Button>
                                <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setDeletingFolder(true)}><Trash2Icon />Delete folder</Button>
                            </div>
                        )}
                    </div>
                    {(folders.length > 0 || folderChoice !== "all") && <FolderBar folders={folders} counts={counts} value={folderChoice} onChange={setChoice} />}
                </div>
            )}

            {assets.length === 0
                ? (
                    <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
                        <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary"><ImagesIcon className="size-6" /></span>
                        <p className="mt-4 font-medium">No assets yet</p>
                        <p className="mt-1 max-w-md text-sm text-muted-foreground">
                            Drop files here, or add them with the button: pictures, short videos of up to {MAX_VIDEO_SECONDS} seconds, and documents such as your resume.
                            Then use an Assets step in a workflow to pick one, for example to post a new picture to Instagram every day.
                        </p>
                        <div className="mt-5 flex flex-wrap justify-center gap-2">
                            <Button disabled={add.isPending} onClick={() => input.current?.click()}><ImagePlusIcon />Add files</Button>
                            <Button variant="outline" asChild><Link href="/workflows"><WorkflowIcon />Open workflows</Link></Button>
                        </div>
                    </div>
                )
                : visible.length === 0
                    ? (
                        <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-12 text-center">
                            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                {kind === "video" ? <FilmIcon className="size-5" /> : kind === "document" ? <FileTextIcon className="size-5" /> : <ImagesIcon className="size-5" />}
                            </span>
                            <p className="mt-3 font-medium">
                                {kind === "all" ? "Nothing here yet" : `No ${KIND_TITLES[kind].toLowerCase()} here yet`}
                            </p>
                            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                                {selectedFolder ? <>Drop files here to add them to “{selectedFolder.name}”, or choose another folder.</> : <>Drop files here to add them, or choose another type.</>}
                            </p>
                            {(kind !== "all" || folderChoice !== "all") && (
                                <Button variant="outline" size="sm" className="mt-4" onClick={() => { setKind("all"); setChoice("all") }}>Show everything</Button>
                            )}
                        </div>
                    )
                    : (
                        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                            {visible.map((asset) => <li key={asset.id}><AssetCard asset={asset} folders={folders} showFolder={folderChoice === "all"} /></li>)}
                        </ul>
                    )}

            <p className="text-xs text-muted-foreground">
                Pictures are saved as JPEG, at most 2048 pixels on the longest side, which is what Instagram takes; location and camera details are removed.
                Videos can be MP4, MOV or WebM, up to {MAX_VIDEO_SECONDS} seconds and {megabytes(25 * 1024 * 1024)}. Documents can be PDF, Word or text, up to 4 MB.
            </p>

            <div className={cn("pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-background/80 text-sm font-medium text-primary transition-opacity", dragging ? "opacity-100" : "opacity-0")} aria-hidden={!dragging}>
                {selectedFolder ? `Drop files to add them to “${selectedFolder.name}”` : "Drop files to add them"}
            </div>

            <FolderDialog open={makingFolder} onOpenChange={setMakingFolder} onSaved={(folder) => setChoice(folder.id)} />
            {selectedFolder && (
                <>
                    <FolderDialog folder={selectedFolder} open={renamingFolder} onOpenChange={setRenamingFolder} />
                    <DeleteFolderDialog
                        folder={selectedFolder}
                        count={assets.filter((asset) => asset.folderId === selectedFolder.id).length}
                        open={deletingFolder}
                        onOpenChange={setDeletingFolder}
                        onDeleted={() => setChoice("all")}
                    />
                </>
            )}

            <AlertDialog open={confirmingReset} onOpenChange={setConfirmingReset}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Mark everything as not used?</AlertDialogTitle>
                        <AlertDialogDescription>
                            An Assets step set to &ldquo;Next unused&rdquo; starts again from the first file you added, so pictures and videos already posted can be posted again.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => reset.mutate()}>Mark all as not used</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
