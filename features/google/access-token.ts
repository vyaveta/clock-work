import "server-only";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";

/**
 * A Google access token for a user who granted `scope`, from the account they connected most recently, or from the one
 * with this Google `accountId`. `missing` is shown when none of their accounts has that permission.
 */
export async function getGoogleAccessToken(userId: string, scope: string, missing: string, { accountId }: { accountId?: string } = {}) {
    // `contains` also matches longer names (…/auth/drive is part of …/auth/drive.file), so the list is checked word by word.
    const accounts = await prisma.account.findMany({
        where: { userId, providerId: "google", scope: { contains: scope }, refreshToken: { not: null }, ...(accountId ? { accountId } : {}) },
        orderBy: { updatedAt: "desc" },
    });
    const account = accounts.find((item) => item.scope?.split(/[ ,]+/).includes(scope));
    if (!account?.refreshToken) throw new NonRetriableError(missing);

    // Refresh a minute early so the token cannot expire mid-run.
    if (account.accessToken && account.accessTokenExpiresAt && account.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
        return account.accessToken;
    }

    const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: process.env.GOOGLE_CLIENT_ID!,
            client_secret: process.env.GOOGLE_CLIENT_SECRET!,
            refresh_token: account.refreshToken,
            grant_type: "refresh_token",
        }),
    });
    const token = await response.json() as { access_token?: string; expires_in?: number; error_description?: string };
    if (!response.ok || !token.access_token) {
        throw new NonRetriableError(token.error_description
            ? `Google access expired (${token.error_description}). Connect Google again.`
            : "Could not refresh the Google access token. Connect Google again.");
    }
    await prisma.account.update({
        where: { id: account.id },
        data: { accessToken: token.access_token, accessTokenExpiresAt: new Date(Date.now() + (token.expires_in ?? 3600) * 1000) },
    });
    return token.access_token;
}
