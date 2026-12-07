"use client"

import { useEffect } from "react"
import { GOOGLE_POPUP_MESSAGE } from "@/features/google/popup"

export function GoogleConnected({ error }: { error: string | null }) {
    useEffect(() => {
        if (!window.opener) return
        window.opener.postMessage({ source: GOOGLE_POPUP_MESSAGE, ok: !error, error }, window.location.origin)
        window.close()
    }, [error])

    return (
        <main className="flex min-h-dvh items-center justify-center p-6 text-center text-sm text-muted-foreground">
            {error
                ? <p>Google was not connected ({error.replaceAll("_", " ")}). You can close this window and try again.</p>
                : <p>Google is connected. You can close this window.</p>}
        </main>
    )
}
