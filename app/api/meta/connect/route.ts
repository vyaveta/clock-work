import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { GRAPH_VERSION, META_SCOPES, getMetaApp } from "@/features/meta/server/graph";
import { APP_COOKIE, RETURN_COOKIE, STATE_COOKIE, callbackUrl, requestOrigin, resultPage, safeReturnPath } from "@/features/meta/server/oauth";

/**
 * Starts Facebook Login with the user's own Meta app (?credentialId=). The callback stores
 * the Pages (and linked Instagram accounts) the user picks.
 */
export async function GET(request: NextRequest) {
    const origin = requestOrigin(request);
    const returnTo = safeReturnPath(request.nextUrl.searchParams.get("returnTo"));
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return resultPage(origin, { ok: false, error: "Sign in to Clock Work first." }, returnTo, 401);

    const credentialId = request.nextUrl.searchParams.get("credentialId") ?? "";
    const app = credentialId ? await getMetaApp(credentialId, session.user.id) : null;
    if (!app) {
        const error = credentialId
            ? "That Meta app is not in your Credentials any more. Choose another in the step, or add it again."
            : "Choose your Meta app in the step first.";
        return resultPage(origin, { ok: false, error }, returnTo, 400);
    }

    const state = randomBytes(24).toString("base64url");
    const dialog = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
    dialog.searchParams.set("client_id", app.appId);
    dialog.searchParams.set("redirect_uri", callbackUrl(origin));
    dialog.searchParams.set("response_type", "code");
    dialog.searchParams.set("state", state);
    if (app.configId) dialog.searchParams.set("config_id", app.configId);
    else dialog.searchParams.set("scope", META_SCOPES.join(","));
    // Asks again for permissions the user declined last time.
    dialog.searchParams.set("auth_type", "rerequest");

    const response = NextResponse.redirect(dialog);
    const cookie = { httpOnly: true, sameSite: "lax" as const, secure: origin.startsWith("https://"), path: "/api/meta", maxAge: 600 };
    response.cookies.set(STATE_COOKIE, `${state}.${session.user.id}`, cookie);
    response.cookies.set(RETURN_COOKIE, returnTo, cookie);
    response.cookies.set(APP_COOKIE, app.credentialId, cookie);
    return response;
}
