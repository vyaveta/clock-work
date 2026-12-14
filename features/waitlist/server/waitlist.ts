import "server-only";
import { TRPCError } from "@trpc/server";
import type z from "zod";
import { createAccountAsAdmin, createInvite } from "@/features/admin/server/accounts";
import { getSignupStatus } from "@/lib/account-policy";
import prisma from "@/lib/db";
import type { joinSchema } from "../schema";
import { appOrigin, assertGmailConnected, inviteLink, sendInviteEmail } from "./invites";

/** The join form is open to anyone, so the list has a size and a pace. */
export const MAX_ENTRIES = 500;
export const MAX_JOINS_PER_HOUR = 30;

const busy = (message: string) => new TRPCError({ code: "TOO_MANY_REQUESTS", message });

export async function joinWaitlist({ name, email, note, website }: z.output<typeof joinSchema>) {
    // A bot filled in the hidden field. It is told it worked, so it doesn't look for another way.
    if (website) return;
    if ((await getSignupStatus()).open) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Sign-ups are open again. Reload the page and create your account." });
    }

    // Checked before looking the address up: a full list refuses everyone alike.
    const [total, lastHour] = await Promise.all([
        prisma.waitlistEntry.count(),
        prisma.waitlistEntry.count({ where: { createdAt: { gte: new Date(Date.now() - 3_600_000) } } }),
    ]);
    if (total >= MAX_ENTRIES) throw busy("The waiting list is full right now. Please try again another day.");
    if (lastHour >= MAX_JOINS_PER_HOUR) throw busy("Lots of people are joining right now. Please try again in an hour.");

    // The answer is the same whether or not the address is known, so nobody learns who has an account.
    const [user, entry] = await Promise.all([
        prisma.user.findUnique({ where: { email }, select: { id: true } }),
        prisma.waitlistEntry.findUnique({ where: { email }, select: { id: true } }),
    ]);
    if (user || entry) return;

    // Nothing changes for an address already listed, so a stranger can't rewrite someone's entry.
    await prisma.waitlistEntry.upsert({ where: { email }, create: { email, name, note: note || null }, update: {} });
}

export type WaitlistStatus = "waiting" | "invited" | "joined" | "banned";

/** Everyone on the list, longest waiting first. Where each one stands comes from their account, if any. */
export async function listWaitlist() {
    const entries = await prisma.waitlistEntry.findMany({ orderBy: { createdAt: "asc" }, take: 1000 });
    const users = await prisma.user.findMany({
        where: { email: { in: entries.map((entry) => entry.email) } },
        select: { email: true, banned: true, _count: { select: { accounts: true } } },
    });
    const known = new Map(users.map((user) => [user.email, user]));
    return entries.map((entry) => {
        const user = known.get(entry.email);
        const status: WaitlistStatus = !user ? "waiting" : user.banned ? "banned" : user._count.accounts ? "joined" : "invited";
        return { ...entry, status };
    });
}

export async function countWaiting() {
    const entries = await prisma.waitlistEntry.findMany({ select: { email: true } });
    if (!entries.length) return 0;
    return entries.length - await prisma.user.count({ where: { email: { in: entries.map((entry) => entry.email) } } });
}

/**
 * Creates the account for someone on the list (or a new link, if it was made earlier and not used)
 * and, with `send`, emails the link from the admin's Gmail. The link is returned either way.
 */
export async function inviteFromWaitlist(adminId: string, entryId: string, send: boolean) {
    const entry = await prisma.waitlistEntry.findUnique({ where: { id: entryId } });
    if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "They're no longer on the list." });
    // Checked before anything is made, so a missing connection leaves no half-finished account.
    if (send) await assertGmailConnected(adminId);

    const user = await prisma.user.findUnique({
        where: { email: entry.email },
        select: { id: true, name: true, banned: true, _count: { select: { accounts: true } } },
    });
    if (user?.banned) throw new TRPCError({ code: "BAD_REQUEST", message: `Unban ${user.name} first.` });
    if (user?._count.accounts) throw new TRPCError({ code: "BAD_REQUEST", message: `${user.name} already has an account.` });

    const invite = user ? await createInvite(user.id) : (await createAccountAsAdmin({ name: entry.name, email: entry.email })).invite;
    const result = {
        name: user?.name ?? entry.name,
        email: entry.email,
        url: inviteLink(await appOrigin(), invite.token),
        token: invite.token,
        expiresAt: invite.expiresAt,
        created: !user,
    };
    if (!send) return { ...result, sent: false, problem: null };
    // The account exists by now: if the email fails, the admin still gets the link to send themselves.
    try {
        await sendInviteEmail(adminId, invite.token);
        return { ...result, sent: true, problem: null };
    } catch (error) {
        return { ...result, sent: false, problem: error instanceof Error ? error.message : "Gmail did not send it." };
    }
}
