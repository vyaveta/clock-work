import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { encrypt } from "@/lib/encryption";
import { LinkedInError, exchangeCode, getLinkedInApp, getProfile } from "@/features/linkedin/server/api";
import { APP_COOKIE, RETURN_COOKIE, STATE_COOKIE, callbackUrl, requestOrigin, resultPage, safeReturnPath, type ConnectResult } from "@/features/linkedin/server/oauth";

const SIXTY_DAYS = 60 * 24 * 60 * 60;

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** LinkedIn returns here: swap the code for a token and save the profile that signed in. */
export async function GET(request: NextRequest) {
    const origin = requestOrigin(request);
    const params = request.nextUrl.searchParams;
    const returnTo = safeReturnPath(request.cookies.get(RETURN_COOKIE)?.value);
    const finish = (result: ConnectResult, status = 200) => {
        const response = resultPage(origin, result, returnTo, status);
        for (const name of [STATE_COOKIE, RETURN_COOKIE, APP_COOKIE]) {
            response.headers.append("Set-Cookie", `${name}=; Path=/api/linkedin; Max-Age=0; HttpOnly; SameSite=Lax`);
        }
        return response;
    };

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return finish({ ok: false, error: "Sign in to Clock Work first, then connect LinkedIn again." }, 401);

    // The state must match the one set when this browser started the flow, for this same user.
    const expected = request.cookies.get(STATE_COOKIE)?.value ?? "";
    const state = params.get("state") ?? "";
    if (!state || !expected || !sameText(expected, `${state}.${session.user.id}`)) {
        return finish({ ok: false, error: "This connection link expired or was opened in another browser. Press Connect again." }, 400);
    }

    const failed = params.get("error");
    if (failed) {
        const error = failed.startsWith("user_cancelled") ? "You cancelled the LinkedIn connection."
            : failed === "unauthorized_scope_error" ? "Your LinkedIn app is missing a product. On its Products tab add \"Share on LinkedIn\" and \"Sign In with LinkedIn using OpenID Connect\", then press Connect again."
                : params.get("error_description") || "LinkedIn did not finish the connection.";
        return finish({ ok: false, error });
    }
    const code = params.get("code");
    if (!code) return finish({ ok: false, error: "LinkedIn did not send an authorization code. Press Connect again." }, 400);

    // The user's own LinkedIn app that started the flow: its secret swaps the code for a token.
    const credentialId = request.cookies.get(APP_COOKIE)?.value ?? "";
    const app = credentialId ? await getLinkedInApp(credentialId, session.user.id) : null;
    if (!app) return finish({ ok: false, error: "The LinkedIn app this connection started with is no longer in your Credentials. Choose your app and press Connect again." }, 400);

    try {
        const token = await exchangeCode(app, code, callbackUrl(origin));
        // LinkedIn lists what it granted, separated by commas or spaces.
        if (token.scope && !token.scope.split(/[\s,]+/).includes("w_member_social")) {
            return finish({ ok: false, error: "LinkedIn did not give permission to post. Add the \"Share on LinkedIn\" product to your app, then press Connect again." });
        }
        const profile = await getProfile(token.access_token);
        const name = profile.name || [profile.given_name, profile.family_name].filter(Boolean).join(" ") || "Your profile";
        const data = {
            name,
            accessToken: encrypt(token.access_token),
            expiresAt: new Date(Date.now() + (token.expires_in || SIXTY_DAYS) * 1000),
        };
        await prisma.linkedInAccount.upsert({
            where: { credentialId_memberId: { credentialId: app.credentialId, memberId: profile.sub } },
            create: { userId: session.user.id, credentialId: app.credentialId, memberId: profile.sub, ...data },
            update: data,
        });
        return finish({ ok: true, name });
    } catch (error) {
        const message = error instanceof LinkedInError ? error.message : "Something went wrong while saving the connection.";
        if (!(error instanceof LinkedInError)) console.error("LinkedIn connect failed", error);
        return finish({ ok: false, error: message }, 502);
    }
}
