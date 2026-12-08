import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { encrypt } from "@/lib/encryption";
import { MetaApiError, getMetaApp, graph, graphList } from "@/features/meta/server/graph";
import { APP_COOKIE, RETURN_COOKIE, STATE_COOKIE, callbackUrl, requestOrigin, resultPage, safeReturnPath, type ConnectResult } from "@/features/meta/server/oauth";

type PageAccount = {
    id: string;
    name: string;
    access_token?: string;
    tasks?: string[];
    instagram_business_account?: { id: string; username?: string };
};

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Facebook Login returns here: swap the code for tokens and save the Pages the user shared. */
export async function GET(request: NextRequest) {
    const origin = requestOrigin(request);
    const params = request.nextUrl.searchParams;
    const returnTo = safeReturnPath(request.cookies.get(RETURN_COOKIE)?.value);
    const finish = (result: ConnectResult, status = 200) => {
        const response = resultPage(origin, result, returnTo, status);
        for (const name of [STATE_COOKIE, RETURN_COOKIE, APP_COOKIE]) {
            response.headers.append("Set-Cookie", `${name}=; Path=/api/meta; Max-Age=0; HttpOnly; SameSite=Lax`);
        }
        return response;
    };

    if (params.get("error")) {
        const cancelled = params.get("error_reason") === "user_denied";
        return finish({ ok: false, error: cancelled ? "You cancelled the Facebook connection." : params.get("error_description") || "Facebook did not finish the connection." });
    }

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return finish({ ok: false, error: "Sign in to Clock Work first, then connect Facebook again." }, 401);

    // The state must match the one set when this browser started the flow, for this same user.
    const expected = request.cookies.get(STATE_COOKIE)?.value ?? "";
    const state = params.get("state") ?? "";
    if (!state || !expected || !sameText(expected, `${state}.${session.user.id}`)) {
        return finish({ ok: false, error: "This connection link expired or was opened in another browser. Press Connect again." }, 400);
    }
    const code = params.get("code");
    if (!code) return finish({ ok: false, error: "Facebook did not send an authorization code. Press Connect again." }, 400);

    // The user's own Meta app that started the flow: its secret swaps the code for tokens.
    const credentialId = request.cookies.get(APP_COOKIE)?.value ?? "";
    const app = credentialId ? await getMetaApp(credentialId, session.user.id) : null;
    if (!app) return finish({ ok: false, error: "The Meta app this connection started with is no longer in your Credentials. Choose your Meta app and press Connect again." }, 400);
    const { appId, appSecret } = app;

    try {
        // 1. Code -> short-lived user token -> 60-day user token. Page tokens made from it never expire.
        const short = await graph<{ access_token: string }>("oauth/access_token", {
            params: { client_id: appId, client_secret: appSecret, redirect_uri: callbackUrl(origin), code },
        });
        const long = await graph<{ access_token: string }>("oauth/access_token", {
            params: { grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: short.access_token },
        });
        const token = long.access_token;

        // 2. Check that the permissions needed to post were granted.
        const permissions = await graph<{ data: { permission: string; status: string }[] }>("me/permissions", { token, appSecret });
        const granted = new Set(permissions.data.filter((item) => item.status === "granted").map((item) => item.permission));
        const missing = ["pages_show_list", "pages_manage_posts"].filter((permission) => !granted.has(permission));
        if (missing.length) {
            return finish({ ok: false, error: `Facebook did not grant ${missing.join(" and ")}. Press Connect again and leave every permission switched on.` });
        }

        // 3. The Pages this person can post to, with any linked Instagram professional account.
        const me = await graph<{ id: string; name: string }>("me", { token, appSecret, params: { fields: "id,name" } });
        const pages = (await graphList<PageAccount>("me/accounts", {
            token,
            appSecret,
            params: { fields: "id,name,access_token,tasks,instagram_business_account{id,username}", limit: 100 },
        })).filter((page) => page.access_token && (!page.tasks || page.tasks.includes("CREATE_CONTENT")));

        if (!pages.length) {
            return finish({ ok: false, error: "No Facebook Page was shared, or you cannot post on the ones you chose. Press Connect again and tick at least one Page you manage." });
        }

        // Reconnecting through this app replaces its list: Pages left out lost their access anyway.
        await prisma.$transaction([
            prisma.metaPage.deleteMany({ where: { userId: session.user.id, credentialId: app.credentialId, pageId: { notIn: pages.map((page) => page.id) } } }),
            ...pages.map((page) => {
                const data = {
                    name: page.name,
                    accessToken: encrypt(page.access_token!),
                    instagramId: page.instagram_business_account?.id ?? null,
                    instagramUsername: page.instagram_business_account?.username ?? null,
                    connectedBy: me.name,
                };
                return prisma.metaPage.upsert({
                    where: { credentialId_pageId: { credentialId: app.credentialId, pageId: page.id } },
                    create: { userId: session.user.id, credentialId: app.credentialId, pageId: page.id, ...data },
                    update: data,
                });
            }),
        ]);

        return finish({ ok: true, pages: pages.length, instagram: pages.filter((page) => page.instagram_business_account).length });
    } catch (error) {
        const message = error instanceof MetaApiError ? error.message : "Something went wrong while saving the connection.";
        if (!(error instanceof MetaApiError)) console.error("Meta connect failed", error);
        return finish({ ok: false, error: message }, 502);
    }
}
