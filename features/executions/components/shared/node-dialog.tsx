"use client"

import type { FormEvent, FocusEvent, ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { NodeGlyph } from "./fields"

const WIDTHS = {
    sm: "sm:max-w-lg",
    md: "sm:max-w-2xl",
    lg: "sm:max-w-4xl",
} as const

/**
 * The frame every node settings dialog shares: a header with the node's icon,
 * a scrolling body (with an optional side panel on wide screens) and a fixed footer.
 */
export function NodeDialog({
    open, onOpenChange, icon, title, description, onSubmit, children, aside, footer,
    submitLabel = "Save", size = "md", onFocusCapture,
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
    icon: string | LucideIcon
    title: string
    description: ReactNode
    onSubmit: (event: FormEvent<HTMLFormElement>) => void
    children: ReactNode
    /** Side panel, e.g. a preview or help. Hidden on small screens. */
    aside?: ReactNode
    /** Short text at the left of the footer. */
    footer?: ReactNode
    submitLabel?: string
    size?: keyof typeof WIDTHS
    onFocusCapture?: (event: FocusEvent) => void
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className={cn("max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden p-0", WIDTHS[aside ? "lg" : size])}>
                <form
                    noValidate
                    onSubmit={onSubmit}
                    onFocusCapture={onFocusCapture}
                    className="grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto]"
                >
                    <header className="flex items-start gap-3 border-b px-6 py-4 pr-12">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background shadow-xs">
                            <NodeGlyph icon={icon} size={22} className="size-5.5 text-primary" />
                        </span>
                        <div className="min-w-0">
                            <DialogTitle className="text-base">{title}</DialogTitle>
                            <DialogDescription className="mt-0.5">{description}</DialogDescription>
                        </div>
                    </header>

                    <div className={cn("grid min-h-0", aside && "md:grid-cols-[minmax(0,1fr)_19rem]")}>
                        <div className="min-h-0 space-y-7 overflow-y-auto px-6 py-5">{children}</div>
                        {aside && <aside className="hidden min-h-0 overflow-y-auto border-l bg-muted/30 p-5 md:block">{aside}</aside>}
                    </div>

                    <footer className="flex items-center justify-between gap-3 border-t bg-muted/20 px-6 py-3">
                        <div className="min-w-0 text-xs text-muted-foreground">{footer}</div>
                        <div className="flex shrink-0 gap-2">
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                            <Button type="submit">{submitLabel}</Button>
                        </div>
                    </footer>
                </form>
            </DialogContent>
        </Dialog>
    )
}

/** The heading for a side panel. */
export function AsideTitle({ children }: { children: ReactNode }) {
    return <p className="mb-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{children}</p>
}
