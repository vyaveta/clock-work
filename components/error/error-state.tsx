"use client"

import { useContext, type ReactNode } from "react"
import { QueryClientContext } from "@tanstack/react-query"
import { ErrorBoundaryContext } from "react-error-boundary"
import { AlertTriangleIcon, LogInIcon, RotateCcwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { describeError, ERROR_COPY } from "@/lib/error-info"
import { cn } from "@/lib/utils"
import { ReportProblem } from "./report-problem"
import { retryFailedQueries } from "./retry-queries"

export type ErrorStateProps = {
    /**
     * What went wrong. Left out, it is the error the surrounding error boundary caught, so a boundary's fallback is
     * just `<ErrorState title="…" />`.
     */
    error?: unknown
    /** What failed, like "Your workflows could not be loaded". Left out, the kind of error says it. */
    title?: string
    /** Left out, the kind of error says it (check your connection, sign in again, …). */
    description?: string
    /**
     * What "Try again" does. Left out, the surrounding error boundary is reset (failed queries asked again); with no
     * boundary either, the page reloads.
     */
    onRetry?: () => void
    /** Whether to offer "Try again". By default it is offered unless trying again can't help (gone, not allowed, signed out). */
    retry?: boolean
    /** Other buttons, shown before "Report this problem": a way back, a link to somewhere else. */
    actions?: ReactNode
    /** A smaller panel, for a section of a page. */
    compact?: boolean
    /** For a whole page: centred in the space there is, with a limit on its width. */
    fill?: boolean
    /** Whether to offer "Report this problem". On by default; never offered to someone who has been signed out. */
    report?: boolean
    className?: string
}

/**
 * The one way this app shows that something failed to load or render: what happened in plain words, a way to try
 * again, and a way to report it to the admins ("Report this problem"). Use it for error boundaries, failed queries
 * and the error pages. See documentation/ERROR_SCREENS.md.
 *
 * Works anywhere: inside an error boundary it finds the error by itself, and it needs no providers, so the page
 * that replaces the whole app (global-error) can use it too.
 */
export function ErrorState({ error, title, description, onRetry, retry, actions, compact, fill, report = true, className }: ErrorStateProps) {
    const boundary = useContext(ErrorBoundaryContext)
    const queryClient = useContext(QueryClientContext)

    const info = describeError(error === undefined ? boundary?.error : error)
    const copy = ERROR_COPY[info.kind]
    const heading = title ?? copy.title
    const signedOut = info.kind === "signed-out"
    const canRetry = retry ?? (info.kind === "server" || info.kind === "network" || info.kind === "busy" || info.kind === "app")

    const tryAgain = () => {
        if (onRetry) return onRetry()
        if (boundary) {
            // A query that failed keeps its error until it is asked again, so rendering the page again would only fail the same way.
            if (queryClient) retryFailedQueries(queryClient)
            return boundary.resetErrorBoundary()
        }
        window.location.reload()
    }

    const panel = (
        <div
            role="alert"
            className={cn(
                "flex w-full flex-col items-center rounded-xl border border-destructive/25 bg-destructive/5 text-center",
                compact ? "px-4 py-8" : "px-6 py-14",
                fill && "max-w-lg",
                className,
            )}
        >
            <AlertTriangleIcon className={cn("text-destructive", compact ? "size-5" : "size-7")} />
            <p className={cn("font-medium", compact ? "mt-2 text-sm" : "mt-3")}>{heading}</p>
            <p className={cn("mt-1 max-w-md text-muted-foreground", compact ? "text-xs" : "text-sm")}>{description ?? copy.description}</p>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
                {signedOut && <Button size="sm" asChild><a href="/signin"><LogInIcon />Sign in</a></Button>}
                {canRetry && <Button variant="outline" size="sm" onClick={tryAgain}><RotateCcwIcon />Try again</Button>}
                {actions}
                {report && !signedOut && <ReportProblem key={info.digest ?? info.message ?? info.kind} screen={heading} info={info} />}
            </div>

            {info.digest && <p className="mt-4 text-[11px] text-muted-foreground">Reference <span className="font-mono">{info.digest}</span></p>}
        </div>
    )

    return fill ? <div className="flex min-h-[60vh] flex-1 items-center justify-center p-4 md:p-10">{panel}</div> : panel
}
