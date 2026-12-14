import "server-only";
import { TRPCError } from "@trpc/server";
import { headers } from "next/headers";
import { findInvite } from "@/features/admin/server/accounts";
import { sendGmailMessage } from "@/features/executions/components/gmail-send/executor";
import { GMAIL_SEND_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { getGoogleAccessToken } from "@/features/google/access-token";
import prisma from "@/lib/db";

const refused = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });

/** Where emailed links point: the app's public address if one is set, else the one the admin is using. */
export async function appOrigin() {
    const set = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
    if (set) return set;
    const request = await headers();
    const host = request.get("x-forwarded-host") ?? request.get("host") ?? "localhost:3000";
    return `${request.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
}

export const inviteLink = (origin: string, token: string) => `${origin}/invite?token=${encodeURIComponent(token)}`;

export function inviteMessage({ name, url, expiresAt, from }: { name: string; url: string; expiresAt: Date; from: string }) {
    // Anyone can type anything into the public join form, so only a plain first name is greeted.
    const first = name.trim().split(/\s+/)[0] ?? "";
    const greeting = /^[\p{L}\p{M}'’-]{1,40}$/u.test(first) ? `Hi ${first},` : "Hi,";
    const until = expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    return {
        subject: "You're invited to Clock Work",
        body: [
            greeting,
            "",
            "Your Clock Work account is ready. Open this link to choose your password and sign in:",
            "",
            url,
            "",
            `The link works once, until ${until}. If you weren't expecting this, you can ignore it.`,
            "",
            from,
        ].join("\n"),
    };
}

export async function assertGmailConnected(adminId: string) {
    await getGoogleAccessToken(adminId, GMAIL_SEND_SCOPE, "Connect your Gmail first, at the top of the Waiting list page.")
        .catch((error: Error) => { throw refused(error.message); });
}

/**
 * Emails an invite link from the admin's own Gmail. The address comes from the invite itself,
 * so this can't be used to mail anyone else.
 */
export async function sendInviteEmail(adminId: string, token: string) {
    const invite = await findInvite(token);
    if (!invite) throw refused("That invite link no longer works. Make a new one.");
    const admin = await prisma.user.findUnique({ where: { id: adminId }, select: { name: true } });
    const { subject, body } = inviteMessage({ name: invite.name, url: inviteLink(await appOrigin(), token), expiresAt: invite.expiresAt, from: admin?.name ?? "Clock Work" });
    await sendGmailMessage(adminId, invite.email, subject, body).catch((error: Error) => { throw refused(error.message); });
    await prisma.waitlistEntry.updateMany({ where: { email: invite.email }, data: { invitedAt: new Date() } });
    return { email: invite.email };
}
