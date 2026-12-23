"use client"

import { FolderIcon, FolderOpenIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Folder } from "../types"

/** Which files to show: everything, only what is in no folder, or one folder. */
export type FolderChoice = "all" | "none" | (string & {})

const chip = (active: boolean) => cn(
    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
    active ? "border-primary/50 bg-primary/10 font-medium text-foreground" : "bg-background text-muted-foreground hover:border-foreground/20 hover:text-foreground",
)

/** A row of folders to choose from. It scrolls sideways on a narrow screen, so it never wraps into a wall of buttons. */
export function FolderBar({ folders, counts, value, onChange }: {
    folders: Folder[]
    /** How many files each choice would show: by folder id, plus "all" and "none". */
    counts: Record<string, number>
    value: FolderChoice
    onChange: (value: FolderChoice) => void
}) {
    return (
        <div role="radiogroup" aria-label="Folder" data-pika="free" className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            <button type="button" role="radio" aria-checked={value === "all"} className={chip(value === "all")} onClick={() => onChange("all")}>
                <FolderOpenIcon className="size-3.5" />All files<span className="text-xs tabular-nums opacity-70">{counts.all ?? 0}</span>
            </button>
            {folders.map((folder) => (
                <button key={folder.id} type="button" role="radio" aria-checked={value === folder.id} className={chip(value === folder.id)} onClick={() => onChange(folder.id)} title={folder.name}>
                    <FolderIcon className="size-3.5 shrink-0" /><span className="max-w-40 truncate">{folder.name}</span><span className="text-xs tabular-nums opacity-70">{counts[folder.id] ?? 0}</span>
                </button>
            ))}
            {folders.length > 0 && (
                <button type="button" role="radio" aria-checked={value === "none"} className={chip(value === "none")} onClick={() => onChange("none")}>
                    No folder<span className="text-xs tabular-nums opacity-70">{counts.none ?? 0}</span>
                </button>
            )}
        </div>
    )
}
