"use client"

import { StarIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { useSetStar } from "../hooks/use-explore"

/**
 * Stars or unstars a public workflow. The new state and count show at once, while the change
 * is saved. Owners see the count, but can't star their own workflow.
 */
export function StarButton({ publicId, starred, count, isOwner, size = "sm", className }: {
    publicId: string
    starred: boolean
    count: number
    isOwner: boolean
    size?: "sm" | "default"
    className?: string
}) {
    const star = useSetStar()
    const pending = star.isPending && star.variables?.publicId === publicId
    const shownStarred = pending ? star.variables.starred : starred
    const shownCount = Math.max(0, count + (shownStarred === starred ? 0 : shownStarred ? 1 : -1))
    const label = `${shownCount.toLocaleString("en")} star${shownCount === 1 ? "" : "s"}`

    if (isOwner) {
        return (
            <Tooltip>
                <TooltipTrigger asChild>
                    <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground tabular-nums", className)}>
                        <StarIcon className="size-3.5" />{shownCount}
                        <span className="sr-only">{label} on your workflow</span>
                    </span>
                </TooltipTrigger>
                <TooltipContent>{label} on your workflow</TooltipContent>
            </Tooltip>
        )
    }

    return (
        <Button
            type="button"
            variant="outline"
            size={size}
            aria-pressed={shownStarred}
            disabled={pending}
            onClick={() => star.mutate({ publicId, starred: !shownStarred })}
            title={shownStarred ? "Remove your star" : "Star this workflow"}
            className={cn(
                "gap-1.5 tabular-nums disabled:opacity-100",
                shownStarred && "border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300",
                className,
            )}
        >
            <StarIcon className={cn("size-3.5", shownStarred && "fill-current")} />
            {size === "default" && (shownStarred ? "Starred" : "Star")}
            <span className={cn(size === "default" && "border-l border-current/20 pl-1.5")}>{shownCount}</span>
            <span className="sr-only">, {label}</span>
        </Button>
    )
}
