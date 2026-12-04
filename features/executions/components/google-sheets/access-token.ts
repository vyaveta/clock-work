import "server-only";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { SHEETS_SCOPE } from "./scope";

export async function getSheetsAccessToken(userId: string) {
    const account = await prisma.account.findFirst({
        where: { userId, providerId: "google", scope: { contains: SHEETS_SCOPE }, refreshToken: { not: null } },
        orderBy: { updatedAt: "desc" },
    });
    if (!account?.refreshToken) throw new NonRetriableError("Connect a Google account with Sheets access before running this node.");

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
        throw new NonRetriableError(token.error_description || "Could not refresh the Google access token. Reconnect Google Sheets.");
    }
    await prisma.account.update({
        where: { id: account.id },
        data: { accessToken: token.access_token, accessTokenExpiresAt: new Date(Date.now() + (token.expires_in ?? 3600) * 1000) },
    });
    return token.access_token;
}
