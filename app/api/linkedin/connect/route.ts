import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { AUTHORIZE_URL, SCOPES, getLinkedInApp } from "@/features/linkedin/server/api";
import { APP_COOKIE, RETURN_COOKIE, STATE_COOKIE, callbackUrl, requestOrigin, resultPage, safeReturnPath } from "@/features/linkedin/server/oauth";

/** Starts the LinkedIn sign-in with the user's own LinkedIn app (?credentialId=). */
export async function GET(request: NextRequest) {
    const origin = requestOrigin(request);
    const returnTo = safeReturnPath(request.nextUrl.searchParams.get("returnTo"));
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return resultPage(origin, { ok: false, error: "Sign in to Clock Work first." }, returnTo, 401);

    const credentialId = request.nextUrl.searchParams.get("credentialId") ?? "";
    const app = credentialId ? await getLinkedInApp(credentialId, session.user.id) : null;
    if (!app) {
        const error = credentialId
            ? "That LinkedIn app is not in your Credentials any more. Choose another in the step, or add it again."
            : "Choose your LinkedIn app in the step first.";
        return resultPage(origin, { ok: false, error }, returnTo, 400);
    }

    const state = randomBytes(24).toString("base64url");
    const dialog = new URL(AUTHORIZE_URL);
    dialog.searchParams.set("response_type", "code");
    dialog.searchParams.set("client_id", app.clientId);
    dialog.searchParams.set("redirect_uri", callbackUrl(origin));
    dialog.searchParams.set("state", state);
    dialog.searchParams.set("scope", SCOPES.join(" "));

    // LinkedIn asks for the scopes space-delimited as %20, not "+".
    const response = NextResponse.redirect(dialog.toString().replace(/\+/g, "%20"));
    const cookie = { httpOnly: true, sameSite: "lax" as const, secure: origin.startsWith("https://"), path: "/api/linkedin", maxAge: 600 };
    response.cookies.set(STATE_COOKIE, `${state}.${session.user.id}`, cookie);
    response.cookies.set(RETURN_COOKIE, returnTo, cookie);
    response.cookies.set(APP_COOKIE, app.credentialId, cookie);
    return response;
}
