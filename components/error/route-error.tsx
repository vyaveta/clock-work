"use client"

import { useContext, useEffect } from "react"
import { QueryClientContext } from "@tanstack/react-query"
import * as Sentry from "@sentry/nextjs"
import { ErrorState } from "./error-state"
import { retryFailedQueries } from "./retry-queries"

export type RouteErrorProps = {
    error: Error & { digest?: string }
    /** Next's own "try again": asks the server for the page again and renders it. */
    unstable_retry: () => void
}

/**
 * The page behind every `error.tsx`: what Next shows when a page (or the layout around it) throws. Without one, a
 * failing page ended in the bare "Application error" screen with the whole app gone. This keeps whatever surrounds
 * the error file (the sidebar, the header) and shows the shared error screen in the space of the page.
 */
export function RouteError({ error, unstable_retry }: RouteErrorProps) {
    const queryClient = useContext(QueryClientContext)

    // The same as global-error does for an error nothing else caught: a failure the browser ran into on its own isn't
    // sent to Sentry unless an error page does it (an error raised on the server is reported there as well).
    useEffect(() => {
        Sentry.captureException(error)
    }, [error])

    const retry = () => {
        // A page that failed on a query would meet the same error again, so those are asked again first.
        if (queryClient) retryFailedQueries(queryClient)
        unstable_retry()
    }

    return <ErrorState fill error={error} onRetry={retry} />
}
