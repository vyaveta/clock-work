"use client"

import "./globals.css"
import * as Sentry from "@sentry/nextjs"
import { useEffect } from "react"
import { ErrorState } from "@/components/error/error-state"

/**
 * The last resort: replaces the root layout when that fails, so it brings its own <html>, <body> and styles, and
 * nothing it shows may depend on a provider (ErrorState doesn't).
 */
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-background text-foreground antialiased">
        <ErrorState fill error={error} onRetry={unstable_retry} />
      </body>
    </html>
  )
}
