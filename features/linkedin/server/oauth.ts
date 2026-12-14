import "server-only";
import { popupResultPage } from "@/lib/oauth-popup";

export { requestOrigin, safeReturnPath } from "@/lib/oauth-popup";

export const STATE_COOKIE = "linkedin_oauth_state";
export const RETURN_COOKIE = "linkedin_oauth_return";
/** The LinkedIn app credential the flow was started with. */
export const APP_COOKIE = "linkedin_oauth_app";
export const MESSAGE_SOURCE = "clock-work-linkedin";

export const callbackUrl = (origin: string) => `${origin}/api/linkedin/callback`;

export type ConnectResult = { ok: true; name: string } | { ok: false; error: string };

export function resultPage(origin: string, result: ConnectResult, returnTo: string, status = 200) {
    const title = result.ok ? "LinkedIn connected" : "LinkedIn was not connected";
    const message = result.ok ? `Signed in as ${result.name}. You can close this window.` : result.error;
    return popupResultPage({ origin, ok: result.ok, title, message, payload: { source: MESSAGE_SOURCE, ...result }, returnTo, param: "linkedin", status });
}
