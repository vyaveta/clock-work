import "server-only";
import { popupResultPage } from "@/lib/oauth-popup";

export { requestOrigin, safeReturnPath } from "@/lib/oauth-popup";

export const STATE_COOKIE = "meta_oauth_state";
export const RETURN_COOKIE = "meta_oauth_return";
/** The Meta app credential the flow was started with. */
export const APP_COOKIE = "meta_oauth_app";
export const MESSAGE_SOURCE = "clock-work-meta";

export const callbackUrl = (origin: string) => `${origin}/api/meta/callback`;

export type ConnectResult = { ok: true; pages: number; instagram: number } | { ok: false; error: string };

export function resultPage(origin: string, result: ConnectResult, returnTo: string, status = 200) {
    const title = result.ok ? "Facebook connected" : "Facebook was not connected";
    const message = result.ok
        ? `${result.pages} Page${result.pages === 1 ? "" : "s"} and ${result.instagram} Instagram account${result.instagram === 1 ? "" : "s"} connected. You can close this window.`
        : result.error;
    return popupResultPage({ origin, ok: result.ok, title, message, payload: { source: MESSAGE_SOURCE, ...result }, returnTo, param: "meta", status });
}
