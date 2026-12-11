import { authClient } from "@/lib/auth-client"
import { GOOGLE_WORKSPACE_SCOPES } from "@/features/executions/components/google-sheets/scope"

/** Marks the message the connect popup sends back. */
export const GOOGLE_POPUP_MESSAGE = "clock-work-google"

/**
 * Connects Google in a popup, so the editor and its unsaved changes stay put.
 * Resolves when the popup is done or closed. Falls back to a full-page redirect
 * when the browser blocks popups. `extra` adds the permissions only some features need.
 */
export async function connectGoogleInPopup(extra: readonly string[] = []): Promise<{ ok: boolean; error?: string }> {
    const scopes = [...new Set([...GOOGLE_WORKSPACE_SCOPES, ...extra])]
    // Open the window first, while the click still counts as a user action.
    const popup = window.open("about:blank", "clock-work-google", "popup,width=520,height=680")
    const { data, error } = await authClient.linkSocial({
        provider: "google",
        scopes,
        callbackURL: "/google-connected",
        errorCallbackURL: "/google-connected",
        disableRedirect: true,
    })
    if (error || !data?.url) {
        popup?.close()
        return { ok: false, error: error?.message ?? "Could not start connecting Google." }
    }
    if (!popup) {
        await authClient.linkSocial({ provider: "google", scopes, callbackURL: window.location.href })
        return { ok: false }
    }
    popup.location.href = data.url

    return new Promise((resolve) => {
        const finish = (result: { ok: boolean; error?: string }) => {
            window.removeEventListener("message", onMessage)
            window.clearInterval(watcher)
            resolve(result)
        }
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin || event.data?.source !== GOOGLE_POPUP_MESSAGE) return
            finish({ ok: !!event.data.ok, error: event.data.error ?? undefined })
        }
        window.addEventListener("message", onMessage)
        // Closed without finishing: report back so the caller can check again.
        const watcher = window.setInterval(() => {
            if (popup.closed) finish({ ok: false })
        }, 600)
    })
}
