"use client"

import { useState } from "react"
import { BugIcon, ExternalLinkIcon, LightbulbIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FeedbackKind, FeedbackStatus } from "@/lib/generated/prisma/enums"
import { cn } from "@/lib/utils"

export const KINDS = {
    [FeedbackKind.BUG]: { label: "Bug", plural: "Bugs", icon: BugIcon },
    [FeedbackKind.SUGGESTION]: { label: "Suggestion", plural: "Suggestions", icon: LightbulbIcon },
}

export const STATUSES = {
    [FeedbackStatus.OPEN]: { label: "Open", tone: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300" },
    [FeedbackStatus.IN_PROGRESS]: { label: "In progress", tone: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
    [FeedbackStatus.RESOLVED]: { label: "Resolved", tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
    [FeedbackStatus.CLOSED]: { label: "Closed", tone: "text-muted-foreground" },
}

export function KindBadge({ kind }: { kind: FeedbackKind }) {
    const { label, icon: Icon } = KINDS[kind]
    return <Badge variant={kind === FeedbackKind.BUG ? "destructive" : "secondary"}><Icon />{label}</Badge>
}

export function StatusBadge({ status }: { status: FeedbackStatus }) {
    return <Badge variant="outline" className={STATUSES[status].tone}>{STATUSES[status].label}</Badge>
}

/** The description, cut short when long until asked for. */
export function Details({ text }: { text: string }) {
    const [open, setOpen] = useState(false)
    const long = text.length > 280 || text.split("\n").length > 4
    return (
        <div>
            {/* wrap-anywhere, so one long address can't widen the whole page. */}
            <p className={cn("text-sm wrap-anywhere whitespace-pre-wrap", long && !open && "line-clamp-4")}>{text}</p>
            {long && (
                <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                    {open ? "Show less" : "Show more"}
                </button>
            )}
        </div>
    )
}

const source = (id: string) => `/api/feedback/screenshots/${id}`

/** Thumbnails that open at full size. */
export function Screenshots({ screenshots }: { screenshots: { id: string }[] }) {
    // The dialog keeps its picture while it closes, so what is shown and whether it is open are apart.
    const [shown, setShown] = useState(0)
    const [open, setOpen] = useState(false)
    if (!screenshots.length) return null
    const current = screenshots[Math.min(shown, screenshots.length - 1)].id

    return (
        <>
            <ul className="flex flex-wrap gap-2">
                {screenshots.map(({ id }, index) => (
                    <li key={id}>
                        <button
                            type="button"
                            onClick={() => { setShown(index); setOpen(true) }}
                            aria-label={`Open screenshot ${index + 1}`}
                            className="block overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element -- private, so the image optimizer can't fetch it */}
                            <img src={source(id)} alt="" loading="lazy" className="h-20 w-32 object-cover object-top transition-opacity hover:opacity-80" />
                        </button>
                    </li>
                ))}
            </ul>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-h-[calc(100dvh-2rem)] sm:max-w-5xl">
                    <DialogHeader>
                        <DialogTitle>Screenshot {shown + 1} of {screenshots.length}</DialogTitle>
                    </DialogHeader>
                    {/* eslint-disable-next-line @next/next/no-img-element -- private, so the image optimizer can't fetch it */}
                    <img src={source(current)} alt={`Screenshot ${shown + 1}`} className="mx-auto max-h-[75dvh] min-h-0 max-w-full rounded-lg object-contain" />
                    <a href={source(current)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 justify-self-start text-xs font-medium text-muted-foreground hover:text-foreground">
                        <ExternalLinkIcon className="size-3.5" />Open in a new tab
                    </a>
                </DialogContent>
            </Dialog>
        </>
    )
}
